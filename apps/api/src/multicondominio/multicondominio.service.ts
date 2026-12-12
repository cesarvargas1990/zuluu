import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AreaCodigo } from '@zulu/shared';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { membresiasDeUsuario } from '../auth/membresias-usuario';
import { evaluarPermiso } from '../autorizacion/evaluar-permiso';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import type { PerfilDto } from './multicondominio.reglas';

const PERFIL = {
  id: true,
  razonSocial: true,
  nit: true,
  estado: true,
  direccion: true,
  ciudad: true,
  representanteLegal: true,
  telefono: true,
  correoContacto: true,
  colorPrimario: true,
  logoData: true,
  membrete: true,
  inactivadoEn: true,
  inactivadoMotivo: true,
} satisfies Prisma.CondominioSelect;

export interface IndicadoresCopropiedad {
  unidades: number | null;
  pqrsAbiertas: number | null;
  tareasVencidas: number | null;
  ordenesAbiertas: number | null;
}

/** Cada indicador solo se calcula si el usuario puede leer su área en esa copropiedad (si no, `null`). */
const INDICADORES: ReadonlyArray<{ clave: keyof IndicadoresCopropiedad; area: AreaCodigo }> = [
  { clave: 'unidades', area: '01' },
  { clave: 'pqrsAbiertas', area: '08' },
  { clave: 'tareasVencidas', area: '01' },
  { clave: 'ordenesAbiertas', area: '05' },
];

@Injectable()
export class MulticondominioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Perfil de la copropiedad activa (la de `X-Condominio-Id`). */
  async perfil() {
    const id = contexto.actual().condominioId!;
    const c = await this.prisma.withTenant(id, (tx) =>
      tx.condominio.findUnique({ where: { id }, select: PERFIL }),
    );
    if (!c) throw new NotFoundException('Recurso no encontrado.');
    return c;
  }

  async actualizarPerfil(datos: PerfilDto) {
    const id = contexto.actual().condominioId!;
    return this.prisma.withTenant(id, async (tx) => {
      const antes = await tx.condominio.findUniqueOrThrow({ where: { id }, select: PERFIL });
      if (antes.estado === 'INACTIVO') {
        throw new ConflictException('La copropiedad está inactiva.');
      }
      const c = await tx.condominio.update({ where: { id }, data: datos, select: PERFIL });
      await this.auditoria.registrar(tx, {
        accion: 'condominio.perfil_actualizado',
        objetoTipo: 'condominio',
        objetoId: id,
        condominioId: id,
        // El logo es binario en base64: solo se deja constancia de que cambió.
        antes: sinLogo(antes),
        despues: sinLogo(c),
      });
      return c;
    });
  }

  /**
   * Panel consolidado: solo las copropiedades activas donde el usuario tiene membresía.
   * Cada una se consulta dentro de su propio contexto de aislamiento (RLS) y respeta sus permisos.
   */
  async panel(usuarioId: string) {
    const membresias = await membresiasDeUsuario(this.prisma, usuarioId);
    const porCopropiedad = new Map<string, typeof membresias>();
    for (const m of membresias) {
      porCopropiedad.set(m.condominio_id, [...(porCopropiedad.get(m.condominio_id) ?? []), m]);
    }
    const hoy = hoyEnBogota();
    const filas = await Promise.all(
      [...porCopropiedad.entries()].map(async ([condominioId, ms]) => {
        const base = ms[0]!;
        const comun = {
          condominioId,
          razonSocial: base.razon_social,
          grupoNombre: base.grupo_nombre,
          estado: base.estado,
          roles: ms.map((m) => m.rol),
          logoData: base.logo_data,
          colorPrimario: base.color_primario,
        };
        if (base.estado !== 'ACTIVO') {
          return { ...comun, indicadores: null as IndicadoresCopropiedad | null };
        }
        const indicadores = await this.prisma.withTenant(condominioId, async (tx) => {
          const permisos = await tx.permiso.findMany({
            where: { membresiaId: { in: ms.map((m) => m.membresia_id) }, revocadoEn: null },
            select: { area: true, accion: true, efecto: true, expedienteId: true },
          });
          const puede = (area: AreaCodigo) =>
            evaluarPermiso({ roles: ms.map((m) => m.rol), permisos, area, accion: 'leer' }).permitido;
          const r: IndicadoresCopropiedad = {
            unidades: null,
            pqrsAbiertas: null,
            tareasVencidas: null,
            ordenesAbiertas: null,
          };
          for (const { clave, area } of INDICADORES) {
            if (!puede(area)) continue;
            if (clave === 'unidades') r.unidades = await tx.unidadPrivada.count();
            if (clave === 'pqrsAbiertas') {
              r.pqrsAbiertas = await tx.pqrsCaso.count({
                where: { estado: { in: ['RADICADA', 'EN_GESTION'] } },
              });
            }
            if (clave === 'tareasVencidas') {
              r.tareasVencidas = await tx.tarea.count({
                where: {
                  vencimiento: { lt: new Date(`${hoy}T00:00:00.000Z`) },
                  estado: { notIn: ['FINALIZADA', 'CANCELADA'] },
                },
              });
            }
            if (clave === 'ordenesAbiertas') {
              r.ordenesAbiertas = await tx.mantOrden.count({
                where: { estado: { in: ['PROGRAMADA', 'EN_EJECUCION', 'EN_REVISION'] } },
              });
            }
          }
          return r;
        });
        return { ...comun, indicadores };
      }),
    );
    filas.sort((a, b) => a.razonSocial.localeCompare(b.razonSocial, 'es'));
    return {
      generadoEn: new Date().toISOString(),
      copropiedades: filas,
      consolidado: consolidar(filas.map((f) => f.indicadores)),
    };
  }

  /** Solo el superadmin: perfil de cualquier copropiedad. */
  async actualizarPerfilComoSuperadmin(id: string, datos: PerfilDto) {
    return this.prisma.withTenant(id, async (tx) => {
      const antes = await tx.condominio.findUnique({ where: { id }, select: PERFIL });
      if (!antes) throw new NotFoundException('Recurso no encontrado.');
      const c = await tx.condominio.update({ where: { id }, data: datos, select: PERFIL });
      await this.auditoria.registrar(tx, {
        accion: 'condominio.perfil_actualizado',
        objetoTipo: 'condominio',
        objetoId: id,
        condominioId: id,
        antes: sinLogo(antes),
        despues: sinLogo(c),
      });
      return c;
    });
  }

  async cambiarEstado(id: string, activo: boolean, motivo?: string) {
    return this.prisma.withTenant(id, async (tx) => {
      const antes = await tx.condominio.findUnique({ where: { id }, select: PERFIL });
      if (!antes) throw new NotFoundException('Recurso no encontrado.');
      const nuevo = activo ? 'ACTIVO' : 'INACTIVO';
      if (antes.estado === nuevo) {
        throw new ConflictException(activo ? 'La copropiedad ya está activa.' : 'La copropiedad ya está inactiva.');
      }
      const c = await tx.condominio.update({
        where: { id },
        data: activo
          ? { estado: nuevo, inactivadoEn: null, inactivadoMotivo: null }
          : { estado: nuevo, inactivadoEn: new Date(), inactivadoMotivo: motivo ?? null },
        select: PERFIL,
      });
      await this.auditoria.registrar(tx, {
        accion: activo ? 'condominio.reactivado' : 'condominio.inactivado',
        objetoTipo: 'condominio',
        objetoId: id,
        condominioId: id,
        antes: { estado: antes.estado },
        despues: { estado: c.estado, motivo: c.inactivadoMotivo },
      });
      return sinLogo(c);
    });
  }
}

const sinLogo = <T extends { logoData: string | null }>(c: T) => {
  const { logoData, ...resto } = c;
  return { ...resto, tieneLogo: logoData !== null };
};

/** Suma solo lo calculado; si ninguna copropiedad aporta un indicador, queda `null` (nunca cero inventado). */
export function consolidar(lista: Array<IndicadoresCopropiedad | null>): IndicadoresCopropiedad {
  const suma = (clave: keyof IndicadoresCopropiedad) => {
    const valores = lista.map((i) => i?.[clave]).filter((v): v is number => typeof v === 'number');
    return valores.length ? valores.reduce((a, b) => a + b, 0) : null;
  };
  return {
    unidades: suma('unidades'),
    pqrsAbiertas: suma('pqrsAbiertas'),
    tareasVencidas: suma('tareasVencidas'),
    ordenesAbiertas: suma('ordenesAbiertas'),
  };
}
