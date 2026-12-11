import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CRITICIDADES,
  ETIQUETA_CRITICIDAD,
  ETIQUETA_MODULO_AUDITORIA,
  ETIQUETA_OPERACION_AUDITORIA,
  clasificarEvento,
  resumenEvento,
  type Criticidad,
  type EventoAuditoriaDto,
  type ModuloAuditoria,
  type PaginaEventosDto,
  type ResultadoIntegridadDto,
  type ResumenAuditoriaDto,
  type TipoOperacionAuditoria,
} from '@zulu/shared';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { reporteAExcel, reporteAPdf, type Reporte } from '../cartera/cartera.reportes';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import { AuditoriaService } from './auditoria.service';
import type { FiltrosEventos } from './auditoria.dto';
import { sanitizar } from './sanitizar';

const LIMITE_POR_DEFECTO = 50;
const TOPE_TOTAL = 10_001;
const TOPE_EXPORTACION = 20_000;
const TOPE_HISTORIAL = 1_000;
const ZONA = 'America/Bogota';

interface FilaEvento {
  id: bigint;
  created_at: Date;
  actor_id: string | null;
  actor_nombre: string | null;
  condominio_id: string | null;
  modulo: string | null;
  tipo_operacion: string | null;
  criticidad: string | null;
  accion: string;
  objeto_tipo: string;
  objeto_id: string | null;
  ip: string | null;
  antes: unknown;
  despues: unknown;
  hash: string | null;
}

export const aDto = (f: FilaEvento): EventoAuditoriaDto => {
  // Filas sin clasificar (no deberían existir tras la migración): se clasifican al leer.
  const c = clasificarEvento(f.accion, f.objeto_tipo);
  return {
    id: String(f.id),
    fecha: f.created_at.toISOString(),
    actor: f.actor_id ? { id: f.actor_id, nombre: f.actor_nombre ?? 'Usuario' } : null,
    condominioId: f.condominio_id,
    modulo: (f.modulo as ModuloAuditoria | null) ?? c.modulo,
    tipoOperacion: (f.tipo_operacion as TipoOperacionAuditoria | null) ?? c.tipoOperacion,
    criticidad: (f.criticidad as Criticidad | null) ?? c.criticidad,
    accion: f.accion,
    resumen: resumenEvento(f.accion, f.objeto_tipo),
    objetoTipo: f.objeto_tipo,
    objetoId: f.objeto_id,
    ip: f.ip,
    // Defensa en profundidad: aunque se sanean al escribir, nunca se devuelven credenciales.
    antes: sanitizar(f.antes ?? null),
    despues: sanitizar(f.despues ?? null),
    hash: f.hash ?? '',
  };
};

const COLUMNAS = Prisma.sql`a.id, a.created_at, a.actor_id, u.nombre AS actor_nombre, a.condominio_id, a.modulo,
  a.tipo_operacion, a.criticidad, a.accion, a.objeto_tipo, a.objeto_id, a.ip, a.antes, a.despues, a.hash`;

/** Condiciones SQL de los filtros. Las fechas son AAAA-MM-DD en hora de Bogotá, inclusivas. */
export function condiciones(f: Omit<FiltrosEventos, 'limite' | 'cursor'>): Prisma.Sql[] {
  const c: Prisma.Sql[] = [];
  if (f.usuarioId) c.push(Prisma.sql`a.actor_id = ${f.usuarioId}::uuid`);
  if (f.modulo) c.push(Prisma.sql`a.modulo = ${f.modulo}`);
  if (f.tipoOperacion) c.push(Prisma.sql`a.tipo_operacion = ${f.tipoOperacion}`);
  if (f.criticidad) c.push(Prisma.sql`a.criticidad = ${f.criticidad}`);
  if (f.desde) c.push(Prisma.sql`a.created_at >= (${f.desde}::date)::timestamp AT TIME ZONE ${ZONA}`);
  if (f.hasta) c.push(Prisma.sql`a.created_at < ((${f.hasta}::date + 1)::timestamp AT TIME ZONE ${ZONA})`);
  if (f.objetoTipo) c.push(Prisma.sql`a.objeto_tipo = ${f.objetoTipo}`);
  if (f.objetoId) c.push(Prisma.sql`a.objeto_id = ${f.objetoId}`);
  if (f.buscar) {
    const patron = `%${f.buscar.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    c.push(Prisma.sql`(a.accion ILIKE ${patron} OR a.objeto_tipo ILIKE ${patron} OR a.objeto_id ILIKE ${patron} OR u.nombre ILIKE ${patron})`);
  }
  return c;
}

const dondeDe = (c: Prisma.Sql[]) => (c.length ? Prisma.sql`WHERE ${Prisma.join(c, ' AND ')}` : Prisma.empty);

const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const fechaHora = (d: Date) =>
  d.toLocaleString('es-CO', { timeZone: ZONA, dateStyle: 'short', timeStyle: 'medium' });

@Injectable()
export class AuditoriaConsultaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private cond() {
    return contexto.actual().condominioId!;
  }

  async listar(f: FiltrosEventos): Promise<PaginaEventosDto> {
    const condominioId = this.cond();
    const limite = f.limite ?? LIMITE_POR_DEFECTO;
    const base = condiciones(f);
    const paginaCond = f.cursor ? [...base, Prisma.sql`a.id < ${BigInt(f.cursor)}`] : base;
    const { filas, total } = await this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.$queryRaw<FilaEvento[]>`
        SELECT ${COLUMNAS} FROM auditoria a LEFT JOIN usuario u ON u.id = a.actor_id
        ${dondeDe(paginaCond)} ORDER BY a.id DESC LIMIT ${limite + 1}`;
      // Total acotado: contar sin tope degradaría el rendimiento en bitácoras grandes.
      const [{ n } = { n: 0 }] = await tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM (
          SELECT 1 FROM auditoria a LEFT JOIN usuario u ON u.id = a.actor_id
          ${dondeDe(base)} LIMIT ${TOPE_TOTAL}) t`;
      return { filas, total: n };
    });
    const hayMas = filas.length > limite;
    const items = filas.slice(0, limite).map(aDto);
    if (!f.cursor) await this.registrarConsulta({ filtros: f });
    return { items, siguienteCursor: hayMas ? items[items.length - 1]!.id : null, total };
  }

  async historial(objetoTipo: string, objetoId: string): Promise<EventoAuditoriaDto[]> {
    const filas = await this.prisma.withTenant(this.cond(), (tx) =>
      tx.$queryRaw<FilaEvento[]>`
        SELECT ${COLUMNAS} FROM auditoria a LEFT JOIN usuario u ON u.id = a.actor_id
        WHERE a.objeto_tipo = ${objetoTipo} AND a.objeto_id = ${objetoId}
        ORDER BY a.created_at ASC, a.id ASC LIMIT ${TOPE_HISTORIAL}`,
    );
    await this.registrarConsulta({ objetoTipo, objetoId });
    return filas.map(aDto);
  }

  async resumen(desdeEntrada?: string, hastaEntrada?: string): Promise<ResumenAuditoriaDto> {
    const hasta = hastaEntrada ?? hoyEnBogota();
    const desde = desdeEntrada ?? sumarDias(hasta, -29);
    const rango = condiciones({ desde, hasta });
    const r = await this.prisma.withTenant(this.cond(), async (tx) => {
      const porCriticidad = await tx.$queryRaw<{ criticidad: string; n: number }[]>`
        SELECT a.criticidad, count(*)::int AS n FROM auditoria a ${dondeDe(rango)} GROUP BY a.criticidad`;
      const porModulo = await tx.$queryRaw<{ modulo: string; n: number }[]>`
        SELECT a.modulo, count(*)::int AS n FROM auditoria a ${dondeDe(rango)} GROUP BY a.modulo ORDER BY n DESC`;
      const [{ n: fallidos } = { n: 0 }] = await tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM auditoria a ${dondeDe([...rango, Prisma.sql`a.tipo_operacion = 'ACCESO_FALLIDO'`])}`;
      const abiertas = await tx.auditoriaAlerta.count({ where: { estado: 'ABIERTA' } });
      const ultima = await tx.auditoriaVerificacion.findFirst({ orderBy: { createdAt: 'desc' } });
      const verificador = ultima?.verificadoPor
        ? await tx.usuario.findUnique({ where: { id: ultima.verificadoPor }, select: { id: true, nombre: true } })
        : null;
      return { porCriticidad, porModulo, fallidos, abiertas, ultima, verificador };
    });
    const porCriticidad = Object.fromEntries(CRITICIDADES.map((c) => [c, 0])) as Record<Criticidad, number>;
    for (const f of r.porCriticidad) if (f.criticidad in porCriticidad) porCriticidad[f.criticidad as Criticidad] = f.n;
    const integridad: ResultadoIntegridadDto | null = r.ultima
      ? {
          ok: r.ultima.ok,
          verificados: r.ultima.verificados,
          primerRotoId: r.ultima.primerRotoId === null ? null : String(r.ultima.primerRotoId),
          verificadoEn: r.ultima.createdAt.toISOString(),
          verificadoPor: r.verificador,
          detalle: r.ultima.detalle,
        }
      : null;
    return {
      desde,
      hasta,
      totalEventos: Object.values(porCriticidad).reduce((a, b) => a + b, 0),
      porCriticidad,
      porModulo: r.porModulo
        .filter((m) => m.modulo)
        .map((m) => ({ modulo: m.modulo as ModuloAuditoria, total: m.n })),
      accesosFallidos: r.fallidos,
      alertasAbiertas: r.abiertas,
      integridad,
    };
  }

  /** Genera el informe y deja constancia de la exportación (con filtros y cantidad) en la misma transacción. */
  async exportar(f: Omit<FiltrosEventos, 'limite' | 'cursor'>, formato: 'xlsx' | 'pdf') {
    const condominioId = this.cond();
    const { filas, entidad } = await this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.$queryRaw<FilaEvento[]>`
        SELECT ${COLUMNAS} FROM auditoria a LEFT JOIN usuario u ON u.id = a.actor_id
        ${dondeDe(condiciones(f))} ORDER BY a.id DESC LIMIT ${TOPE_EXPORTACION + 1}`;
      const c = await tx.condominio.findUnique({ where: { id: condominioId }, select: { razonSocial: true } });
      return { filas, entidad: c?.razonSocial ?? 'Copropiedad' };
    });
    const truncado = filas.length > TOPE_EXPORTACION;
    const eventos = filas.slice(0, TOPE_EXPORTACION).map(aDto);
    const filtros = Object.entries(f).filter(([, v]) => v !== undefined && v !== '');
    const reporte: Reporte = {
      titulo: 'Bitácora de auditoría',
      subtitulo: [
        filtros.length ? `Filtros: ${filtros.map(([k, v]) => `${k}=${String(v)}`).join(', ')}` : 'Sin filtros',
        truncado ? `Se incluyen los ${TOPE_EXPORTACION} registros más recientes; acote los filtros para ver el resto.` : '',
      ].filter(Boolean).join(' · '),
      archivo: 'auditoria',
      entidad,
      corte: hoyEnBogota(),
      columnas: [
        { titulo: 'Fecha y hora', ancho: 17 },
        { titulo: 'Usuario', ancho: 18 },
        { titulo: 'Módulo', ancho: 16 },
        { titulo: 'Operación', ancho: 16 },
        { titulo: 'Criticidad', ancho: 10 },
        { titulo: 'Acción', ancho: 28 },
        { titulo: 'Objeto', ancho: 24 },
        { titulo: 'IP', ancho: 13 },
        { titulo: 'Huella', ancho: 14 },
      ],
      filas: eventos.map((e) => [
        fechaHora(new Date(e.fecha)),
        e.actor?.nombre ?? 'Sistema',
        ETIQUETA_MODULO_AUDITORIA[e.modulo],
        ETIQUETA_OPERACION_AUDITORIA[e.tipoOperacion],
        ETIQUETA_CRITICIDAD[e.criticidad],
        e.accion,
        `${e.objetoTipo}${e.objetoId ? ` ${e.objetoId}` : ''}`,
        e.ip ?? '',
        e.hash.slice(0, 12),
      ]),
    };
    await this.prisma.withTenant(condominioId, (tx) =>
      this.auditoria.registrar(tx, {
        accion: 'auditoria.exportada',
        objetoTipo: 'auditoria',
        condominioId,
        despues: { formato, registros: eventos.length, truncado, filtros: Object.fromEntries(filtros) },
      }),
    );
    return formato === 'xlsx'
      ? { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nombre: 'auditoria.xlsx', datos: reporteAExcel(reporte) }
      : { tipo: 'application/pdf', nombre: 'auditoria.pdf', datos: await reporteAPdf(reporte) };
  }

  /** Las consultas a la bitácora también quedan registradas (REQ-023 §1). */
  private async registrarConsulta(despues: object) {
    const condominioId = this.cond();
    await this.prisma.withTenant(condominioId, (tx) =>
      this.auditoria.registrar(tx, { accion: 'auditoria.consultada', objetoTipo: 'auditoria', condominioId, despues }),
    );
  }
}
