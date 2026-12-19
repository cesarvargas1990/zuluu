import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { RecuperacionService } from '../auth/recuperacion.service';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { ESTADOS_VISITANTE, type ComunicadoDto, type CrearAccesoDto, type resolverVisitanteDto } from './portal.reglas';
import type { z } from 'zod';

const ctx = () => {
  const c = contexto.actual();
  return { condominioId: c.condominioId!, usuarioId: c.usuarioId! };
};

export interface MedioPago {
  nombre: string;
  instrucciones: string;
}

/** Administración del portal: quién entra, qué ve y qué se le comunica (área 01). */
@Injectable()
export class PortalAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly recuperacion: RecuperacionService,
  ) {}

  async listarAccesos() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const accesos = await tx.portalAcceso.findMany({
        where: { condominioId },
        include: { unidad: { select: { codigo: true } } },
        orderBy: [{ createdAt: 'desc' }],
        take: 500,
      });
      const usuarios = await this.prisma.usuario.findMany({
        where: { id: { in: [...new Set(accesos.map((a) => a.usuarioId))] } },
        select: { id: true, email: true, nombre: true, passwordHash: true, activo: true },
      });
      const porId = new Map(usuarios.map((u) => [u.id, u]));
      return accesos.map((a) => {
        const u = porId.get(a.usuarioId);
        return {
          id: a.id,
          usuarioId: a.usuarioId,
          nombre: u?.nombre ?? '',
          email: u?.email ?? '',
          perfil: a.perfil,
          unidadId: a.unidadId,
          unidad: a.unidad.codigo,
          propietarioId: a.propietarioId,
          activo: a.activo && (u?.activo ?? false),
          invitacionPendiente: !u?.passwordHash,
          creadoEn: a.createdAt,
        };
      });
    });
  }

  /** Solicitudes de visitantes de los propietarios, con quién las registró y cómo se resolvieron. */
  async listarVisitantes(f: { unidadId?: string; desde?: string; hasta?: string; estado?: string }) {
    const { condominioId } = ctx();
    if (f.estado && !(ESTADOS_VISITANTE as readonly string[]).includes(f.estado)) throw new BadRequestException('Estado no válido.');
    const fecha = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00.000Z`) : undefined);
    const desde = fecha(f.desde);
    const hasta = fecha(f.hasta);
    if ((f.desde && !desde) || (f.hasta && !hasta)) throw new BadRequestException('Fecha no válida.');
    const filas = await this.prisma.withTenant(condominioId, (tx) =>
      tx.portalVisitante.findMany({
        where: {
          condominioId,
          ...(f.unidadId ? { unidadId: f.unidadId } : {}),
          ...(f.estado ? { estado: f.estado } : {}),
          ...(desde || hasta ? { fechaVisita: { ...(desde ? { gte: desde } : {}), ...(hasta ? { lte: hasta } : {}) } } : {}),
        },
        include: { unidad: { select: { codigo: true } } },
        orderBy: [{ fechaVisita: 'desc' }, { createdAt: 'desc' }],
        take: 500,
      }),
    );
    const usuarios = await this.prisma.usuario.findMany({
      where: { id: { in: [...new Set(filas.map((v) => v.solicitanteId))] } },
      select: { id: true, nombre: true, email: true },
    });
    const porId = new Map(usuarios.map((u) => [u.id, u]));
    return filas.map((v) => ({
      id: v.id,
      unidad: v.unidad.codigo,
      nombre: v.nombre,
      documento: v.documento,
      placa: v.placa,
      fechaVisita: v.fechaVisita.toISOString().slice(0, 10),
      motivo: v.motivo,
      estado: v.estado,
      motivoDecision: v.motivoDecision,
      registradoPor: porId.get(v.solicitanteId)?.nombre ?? '',
      registradoPorEmail: porId.get(v.solicitanteId)?.email ?? '',
      registradoEn: v.createdAt,
    }));
  }

  /** La Administración autoriza o rechaza una solicitud pendiente; queda auditado quién y por qué. */
  async resolverVisitante(id: string, d: z.infer<typeof resolverVisitanteDto>) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await tx.portalVisitante.findFirst({ where: { id, condominioId }, include: { unidad: { select: { codigo: true } } } });
      if (!v) throw new NotFoundException('Solicitud no encontrada.');
      if (v.estado !== 'SOLICITADA') {
        throw new ConflictException(`La solicitud ya está ${v.estado === 'AUTORIZADA' ? 'autorizada' : v.estado === 'RECHAZADA' ? 'rechazada' : 'cancelada'}.`);
      }
      const estado = d.decision === 'AUTORIZAR' ? 'AUTORIZADA' : 'RECHAZADA';
      await tx.portalVisitante.update({
        where: { id },
        data: { estado, resueltoPor: usuarioId, resueltoEn: new Date(), motivoDecision: d.motivo ?? null },
      });
      await this.auditoria.registrar(tx, {
        accion: estado === 'AUTORIZADA' ? 'portal.visitante_autorizado' : 'portal.visitante_rechazado',
        objetoTipo: 'portal_visitante',
        objetoId: id,
        condominioId,
        despues: { unidad: v.unidad.codigo, estado, motivo: d.motivo ?? null },
      });
      return { id, estado };
    });
  }

  async crearAcceso(d: CrearAccesoDto) {
    const { condominioId, usuarioId: actor } = ctx();
    const email = d.email.trim().toLowerCase();
    const previo = await this.prisma.usuario.findUnique({ where: { email } });
    if (previo?.esSuperadmin) throw new ConflictException('Ese correo pertenece a un usuario de ZULU.');

    const resultado = await this.prisma.withTenant(condominioId, async (tx) => {
      const unidad = await tx.unidadPrivada.findFirst({
        where: { id: d.unidadId, condominioId, activa: true },
        select: { id: true, codigo: true },
      });
      if (!unidad) throw new NotFoundException('La unidad no está activa en esta copropiedad.');
      let propietarioId: string | null = null;
      if (d.perfil === 'PROPIETARIO') {
        if (!d.propietarioId) throw new BadRequestException('Seleccione el propietario de la unidad.');
        const titular = await tx.titularidad.findFirst({
          where: {
            condominioId,
            unidadId: d.unidadId,
            propietarioId: d.propietarioId,
            estado: 'VALIDADO',
            hasta: null,
          },
        });
        if (!titular) {
          throw new ConflictException('Esa persona no es titular validado de la unidad.');
        }
        propietarioId = d.propietarioId;
      } else if (d.propietarioId) {
        throw new BadRequestException('Solo el perfil propietario se vincula a un propietario.');
      }
      return { unidad, propietarioId };
    });

    // El usuario es global (sin RLS): se crea o reutiliza fuera del contexto de la copropiedad.
    const usuario =
      previo ??
      (await this.prisma.$transaction(async (tx) => {
        const u = await tx.usuario.create({ data: { email, nombre: d.nombre.trim() } });
        await this.auditoria.registrar(tx, {
          accion: 'usuario.creado',
          objetoTipo: 'usuario',
          objetoId: u.id,
          despues: { email, nombre: u.nombre, origen: 'portal' },
        });
        return u;
      }));
    if (!usuario.activo) throw new ConflictException('El usuario está desactivado.');

    const acceso = await this.prisma.withTenant(condominioId, async (tx) => {
      await tx.membresia.upsert({
        where: { condominioId_usuarioId_rol: { condominioId, usuarioId: usuario.id, rol: 'PROPIETARIO' } },
        create: { condominioId, usuarioId: usuario.id, rol: 'PROPIETARIO' },
        update: { activo: true },
      });
      const a = await tx.portalAcceso.upsert({
        where: {
          condominioId_usuarioId_unidadId: { condominioId, usuarioId: usuario.id, unidadId: d.unidadId },
        },
        create: {
          condominioId,
          usuarioId: usuario.id,
          unidadId: d.unidadId,
          propietarioId: resultado.propietarioId,
          perfil: d.perfil,
          creadoPor: actor,
        },
        update: { perfil: d.perfil, propietarioId: resultado.propietarioId, activo: true },
      });
      await this.auditoria.registrar(tx, {
        accion: 'portal.acceso_otorgado',
        objetoTipo: 'portal_acceso',
        objetoId: a.id,
        condominioId,
        despues: { usuarioId: usuario.id, unidad: resultado.unidad.codigo, perfil: d.perfil },
      });
      return a;
    });

    const correoEnviado = usuario.passwordHash ? false : await this.recuperacion.solicitar(email, 'bienvenida');
    return {
      id: acceso.id,
      usuarioId: usuario.id,
      perfil: acceso.perfil,
      unidad: resultado.unidad.codigo,
      correoEnviado,
    };
  }

  async cambiarEstadoAcceso(id: string, activo: boolean) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const a = await tx.portalAcceso.findFirst({ where: { id, condominioId } });
      if (!a) throw new NotFoundException('Acceso no encontrado.');
      await tx.portalAcceso.update({ where: { id }, data: { activo } });
      if (!activo) {
        const quedan = await tx.portalAcceso.count({
          where: { condominioId, usuarioId: a.usuarioId, activo: true },
        });
        if (quedan === 0) {
          await tx.membresia.updateMany({
            where: { condominioId, usuarioId: a.usuarioId, rol: 'PROPIETARIO' },
            data: { activo: false },
          });
        }
      } else {
        await tx.membresia.updateMany({
          where: { condominioId, usuarioId: a.usuarioId, rol: 'PROPIETARIO' },
          data: { activo: true },
        });
      }
      await this.auditoria.registrar(tx, {
        accion: activo ? 'portal.acceso_reactivado' : 'portal.acceso_revocado',
        objetoTipo: 'portal_acceso',
        objetoId: id,
        condominioId,
        antes: { activo: a.activo },
        despues: { activo },
      });
      return { id, activo };
    });
  }

  // ── Comunicados ──
  async listarComunicados() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, (tx) =>
      tx.portalComunicado.findMany({
        where: { condominioId },
        orderBy: { publicadoEn: 'desc' },
        take: 200,
      }),
    );
  }

  async publicarComunicado(d: ComunicadoDto) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.portalComunicado.create({
        data: { condominioId, tipo: d.tipo, titulo: d.titulo, cuerpo: d.cuerpo, creadoPor: usuarioId },
      });
      await this.auditoria.registrar(tx, {
        accion: 'portal.comunicado_publicado',
        objetoTipo: 'portal_comunicado',
        objetoId: c.id,
        condominioId,
        despues: { tipo: c.tipo, titulo: c.titulo },
      });
      return c;
    });
  }

  async anularComunicado(id: string, motivo: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.portalComunicado.findFirst({ where: { id, condominioId } });
      if (!c) throw new NotFoundException('Comunicado no encontrado.');
      if (c.anuladoEn) throw new ConflictException('El comunicado ya está anulado.');
      const r = await tx.portalComunicado.update({
        where: { id },
        data: { anuladoEn: new Date(), anuladoMotivo: motivo },
      });
      await this.auditoria.registrar(tx, {
        accion: 'portal.comunicado_anulado',
        objetoTipo: 'portal_comunicado',
        objetoId: id,
        condominioId,
        despues: { motivo },
      });
      return r;
    });
  }

  // ── Medios de pago autorizados (informativos; no hay pasarela, P-POR-3) ──
  async mediosPago(): Promise<MedioPago[]> {
    const { condominioId } = ctx();
    const c = await this.prisma.withTenant(condominioId, (tx) =>
      tx.condominio.findUniqueOrThrow({ where: { id: condominioId }, select: { config: true } }),
    );
    return leerMedios(c.config);
  }

  async enlacePago(): Promise<{ url: string | null }> {
    const { condominioId } = ctx();
    const c = await this.prisma.withTenant(condominioId, (tx) =>
      tx.condominio.findUniqueOrThrow({ where: { id: condominioId }, select: { config: true } }),
    );
    return { url: leerEnlacePago(c.config) };
  }

  async guardarEnlacePago(url: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.condominio.findUniqueOrThrow({ where: { id: condominioId }, select: { config: true } });
      const base = typeof c.config === 'object' && c.config && !Array.isArray(c.config) ? c.config : {};
      const config: Prisma.JsonObject = { ...(base as Prisma.JsonObject) };
      if (url) config.enlacePago = url;
      else delete config.enlacePago;
      await tx.condominio.update({ where: { id: condominioId }, data: { config } });
      await this.auditoria.registrar(tx, {
        accion: 'portal.enlace_pago_actualizado',
        objetoTipo: 'condominio',
        objetoId: condominioId,
        condominioId,
        despues: { dominio: url ? new URL(url).host : null },
      });
      return { url: url || null };
    });
  }

  async guardarMediosPago(medios: MedioPago[]) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.condominio.findUniqueOrThrow({ where: { id: condominioId }, select: { config: true } });
      const base = typeof c.config === 'object' && c.config && !Array.isArray(c.config) ? c.config : {};
      const config = { ...base, mediosPago: medios.map((m) => ({ ...m })) };
      await tx.condominio.update({ where: { id: condominioId }, data: { config } });
      await this.auditoria.registrar(tx, {
        accion: 'portal.medios_pago_actualizados',
        objetoTipo: 'condominio',
        objetoId: condominioId,
        condominioId,
        despues: { cantidad: medios.length },
      });
      return medios;
    });
  }
}

export const leerMedios = (config: unknown): MedioPago[] => {
  const m = (config as { mediosPago?: unknown } | null)?.mediosPago;
  return Array.isArray(m)
    ? m.filter((x): x is MedioPago => typeof x?.nombre === 'string' && typeof x?.instrucciones === 'string')
    : [];
};

export const leerEnlacePago = (config: unknown): string | null => {
  const u = (config as { enlacePago?: unknown } | null)?.enlacePago;
  return typeof u === 'string' && u.startsWith('https://') ? u : null;
};
