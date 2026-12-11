import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  REGLAS_ALERTA_POR_DEFECTO,
  VENTANA_MAXIMA_MINUTOS,
  type AlertaAuditoriaDto,
  type Criticidad,
  type EstadoAlertaAuditoria,
  type ReglaAlertaDto,
  type ResultadoProcesoAlertasDto,
  type TipoReglaAlerta,
} from '@zulu/shared';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { AuditoriaService } from './auditoria.service';

const FINANCIEROS = Prisma.sql`('RECAUDOS', 'CARTERA', 'CUENTAS_COBRO', 'GASTOS')`;
const MAX_EVENTOS_POR_ALERTA = 20;

/** Predicado SQL (sobre `a`) de los eventos que cuenta cada regla. Los del propio módulo de auditoría no cuentan. */
const PREDICADO: Record<TipoReglaAlerta, Prisma.Sql> = {
  ACCESOS_FALLIDOS_REITERADOS: Prisma.sql`a.tipo_operacion = 'ACCESO_FALLIDO'`,
  ACCESO_NO_AUTORIZADO: Prisma.sql`a.tipo_operacion = 'ACCESO_NO_AUTORIZADO'`,
  OPERACION_MASIVA: Prisma.sql`a.tipo_operacion IN ('CREACION', 'MODIFICACION', 'ELIMINACION', 'ANULACION', 'APROBACION') AND a.actor_id IS NOT NULL`,
  MODIFICACION_SENSIBLE: Prisma.sql`(a.tipo_operacion = 'SEGURIDAD' OR a.criticidad = 'CRITICO')`,
  MOVIMIENTO_INUSUAL: Prisma.sql`a.modulo IN ${FINANCIEROS} AND a.tipo_operacion = 'ANULACION'`,
};

const DESCRIPCION: Record<TipoReglaAlerta, (n: number, quien: string, ventana: string) => string> = {
  ACCESOS_FALLIDOS_REITERADOS: (n, q, v) => `${n} intentos de acceso fallidos de ${q} en ${v}`,
  ACCESO_NO_AUTORIZADO: (n, q, v) => `${n} intentos de acceso no autorizado de ${q} en ${v}`,
  OPERACION_MASIVA: (n, q, v) => `${n} operaciones de ${q} en ${v}`,
  MODIFICACION_SENSIBLE: (n, q, v) => `${n} cambios sensibles (permisos, seguridad o de criticidad crítica) hechos por ${q} en ${v}`,
  MOVIMIENTO_INUSUAL: (n, q, v) => `${n} anulaciones o reversos financieros de ${q} en ${v}`,
};

const textoVentana = (min: number) =>
  min % 1440 === 0 ? `${min / 1440} día(s)` : min % 60 === 0 ? `${min / 60} hora(s)` : `${min} minuto(s)`;

interface Grupo { actor_id: string | null; cubo: bigint; n: number; ids: bigint[] }

@Injectable()
export class AuditoriaAlertasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private cond() {
    return contexto.actual().condominioId!;
  }

  private async nombres(tx: Prisma.TransactionClient, ids: (string | null | undefined)[]) {
    const unicos = [...new Set(ids.filter((i): i is string => !!i))];
    const us = unicos.length ? await tx.usuario.findMany({ where: { id: { in: unicos } }, select: { id: true, nombre: true } }) : [];
    return new Map(us.map((u) => [u.id, u]));
  }

  private reglasEfectivas(guardadas: { regla: string; activa: boolean; criticidad: string; umbral: number; ventanaMinutos: number }[]): ReglaAlertaDto[] {
    return REGLAS_ALERTA_POR_DEFECTO.map((d) => {
      const g = guardadas.find((x) => x.regla === d.regla);
      return g ? { regla: d.regla, activa: g.activa, criticidad: g.criticidad as Criticidad, umbral: g.umbral, ventanaMinutos: g.ventanaMinutos } : { ...d };
    });
  }

  async obtenerReglas(): Promise<ReglaAlertaDto[]> {
    const g = await this.prisma.withTenant(this.cond(), (tx) => tx.auditoriaRegla.findMany());
    return this.reglasEfectivas(g);
  }

  async actualizarReglas(nuevas: ReglaAlertaDto[]): Promise<ReglaAlertaDto[]> {
    const condominioId = this.cond();
    const usuarioId = contexto.actual().usuarioId ?? null;
    return this.prisma.withTenant(condominioId, async (tx) => {
      const antes = this.reglasEfectivas(await tx.auditoriaRegla.findMany());
      for (const r of nuevas) {
        await tx.auditoriaRegla.upsert({
          where: { condominioId_regla: { condominioId, regla: r.regla } },
          create: { condominioId, regla: r.regla, activa: r.activa, criticidad: r.criticidad, umbral: r.umbral, ventanaMinutos: r.ventanaMinutos, actualizadoPor: usuarioId },
          update: { activa: r.activa, criticidad: r.criticidad, umbral: r.umbral, ventanaMinutos: r.ventanaMinutos, actualizadoPor: usuarioId },
        });
      }
      const despues = this.reglasEfectivas(await tx.auditoriaRegla.findMany());
      await this.auditoria.registrar(tx, { accion: 'auditoria.reglas_actualizadas', objetoTipo: 'auditoria_regla', condominioId, antes, despues });
      return despues;
    });
  }

  async listar(estado?: EstadoAlertaAuditoria): Promise<AlertaAuditoriaDto[]> {
    return this.prisma.withTenant(this.cond(), async (tx) => {
      const filas = await tx.auditoriaAlerta.findMany({ where: estado ? { estado } : {}, orderBy: { createdAt: 'desc' }, take: 200 });
      const u = await this.nombres(tx, filas.flatMap((f) => [f.atendidaPor]));
      return filas.map((f) => this.aDto(f, u));
    });
  }

  private aDto(
    f: { id: string; createdAt: Date; regla: string; criticidad: string; estado: string; descripcion: string; actorId: string | null; eventoIds: Prisma.JsonValue; atendidaPor: string | null; atendidaEn: Date | null; nota: string | null },
    u: Map<string, { id: string; nombre: string }>,
  ): AlertaAuditoriaDto {
    return {
      id: f.id,
      fecha: f.createdAt.toISOString(),
      regla: f.regla as TipoReglaAlerta,
      criticidad: f.criticidad as Criticidad,
      estado: f.estado as EstadoAlertaAuditoria,
      descripcion: f.descripcion,
      actorId: f.actorId,
      eventoIds: Array.isArray(f.eventoIds) ? f.eventoIds.map(String) : [],
      atendidaPor: f.atendidaPor ? u.get(f.atendidaPor) ?? { id: f.atendidaPor, nombre: 'Usuario' } : null,
      atendidaEn: f.atendidaEn?.toISOString() ?? null,
      nota: f.nota,
    };
  }

  async atender(id: string, estado: 'ATENDIDA' | 'DESCARTADA', nota: string): Promise<AlertaAuditoriaDto> {
    const condominioId = this.cond();
    const usuarioId = contexto.actual().usuarioId!;
    return this.prisma.withTenant(condominioId, async (tx) => {
      const bloqueada = await tx.$queryRaw<{ estado: string }[]>`SELECT estado FROM auditoria_alerta WHERE id = ${id}::uuid FOR UPDATE`;
      if (!bloqueada[0]) throw new NotFoundException('Alerta no encontrada.');
      if (bloqueada[0].estado !== 'ABIERTA') throw new ConflictException('La alerta ya fue atendida.');
      const f = await tx.auditoriaAlerta.update({ where: { id }, data: { estado, nota, atendidaPor: usuarioId, atendidaEn: new Date() } });
      await this.auditoria.registrar(tx, {
        accion: 'auditoria.alerta_atendida', objetoTipo: 'auditoria_alerta', objetoId: id, condominioId,
        antes: { estado: 'ABIERTA' }, despues: { estado, nota, regla: f.regla },
      });
      return this.aDto(f, await this.nombres(tx, [usuarioId]));
    });
  }

  /**
   * Detección bajo demanda e idempotente: evalúa los últimos 7 días agrupando los eventos de cada regla por usuario y
   * ventana fija de tiempo; la clave (regla, usuario, ventana) impide duplicar la alerta al reprocesar.
   */
  async procesar(): Promise<ResultadoProcesoAlertasDto> {
    const condominioId = this.cond();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const reglas = this.reglasEfectivas(await tx.auditoriaRegla.findMany());
      let nuevas = 0;
      for (const r of reglas.filter((x) => x.activa)) {
        const segundos = r.ventanaMinutos * 60;
        const grupos = await tx.$queryRaw<Grupo[]>`
          SELECT a.actor_id, floor(extract(epoch FROM a.created_at) / ${segundos})::bigint AS cubo,
                 count(*)::int AS n, array_agg(a.id ORDER BY a.id) AS ids
          FROM auditoria a
          WHERE a.created_at >= now() - ${VENTANA_MAXIMA_MINUTOS} * interval '1 minute'
            AND a.modulo <> 'AUDITORIA' AND ${PREDICADO[r.regla]}
          GROUP BY a.actor_id, cubo
          HAVING count(*) >= ${r.umbral}
          ORDER BY cubo`;
        const u = await this.nombres(tx, grupos.map((g) => g.actor_id));
        for (const g of grupos) {
          const clave = `${r.regla}:${g.actor_id ?? 'sistema'}:${g.cubo}`;
          const quien = g.actor_id ? `«${u.get(g.actor_id)?.nombre ?? 'usuario'}»` : 'un usuario no identificado';
          const descripcion = DESCRIPCION[r.regla](g.n, quien, `una ventana de ${textoVentana(r.ventanaMinutos)}`).slice(0, 500);
          const ids = g.ids.slice(0, MAX_EVENTOS_POR_ALERTA).map(String);
          const creada = await tx.$queryRaw<{ id: string }[]>`
            INSERT INTO auditoria_alerta (id, condominio_id, clave, regla, criticidad, estado, descripcion, actor_id, evento_ids)
            VALUES (gen_random_uuid(), ${condominioId}::uuid, ${clave}, ${r.regla}, ${r.criticidad}, 'ABIERTA', ${descripcion},
                    ${g.actor_id}::uuid, ${JSON.stringify(ids)}::jsonb)
            ON CONFLICT (condominio_id, clave) DO NOTHING RETURNING id`;
          if (creada[0]) {
            nuevas += 1;
            await this.auditoria.registrar(tx, {
              accion: 'auditoria.alerta_generada', objetoTipo: 'auditoria_alerta', objetoId: creada[0].id, condominioId,
              criticidad: r.criticidad, despues: { regla: r.regla, descripcion, eventos: g.n },
            });
          }
        }
      }
      const abiertas = await tx.auditoriaAlerta.count({ where: { estado: 'ABIERTA' } });
      return { nuevas, abiertas };
    });
  }
}
