import { Injectable } from '@nestjs/common';
import {
  MESES_MINIMO_RETENCION_AUDITORIA,
  MESES_RETENCION_AUDITORIA_POR_DEFECTO,
  type PoliticaRetencionDto,
  type ResultadoIntegridadDto,
} from '@zulu/shared';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { AuditoriaService } from './auditoria.service';

interface Resumen {
  total: number;
  primer_roto: bigint | null;
  ultimo_seq: bigint | null;
  ultimo_hash: string | null;
}

@Injectable()
export class AuditoriaIntegridadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private cond() {
    return contexto.actual().condominioId!;
  }

  private async usuario(tx: { usuario: PrismaService['usuario'] }, id: string | null) {
    return id ? tx.usuario.findUnique({ where: { id }, select: { id: true, nombre: true } }) : null;
  }

  /**
   * Recorre la cadena de la copropiedad recalculando cada huella con la misma función SQL que el trigger.
   * Detecta contenido alterado, registros eliminados en medio de la cadena y cola truncada (respecto de la
   * última verificación correcta, que ancla número y huella del último registro).
   */
  async verificar(): Promise<ResultadoIntegridadDto> {
    const condominioId = this.cond();
    const usuarioId = contexto.actual().usuarioId ?? null;
    return this.prisma.withTenant(condominioId, async (tx) => {
      const [r] = await tx.$queryRaw<Resumen[]>`
        WITH c AS (
          SELECT id, seq, hash, hash_previo,
                 auditoria_calcular_hash(hash_previo, seq, condominio_id, actor_id, accion, objeto_tipo, objeto_id, ip,
                   created_at, antes, despues, modulo, tipo_operacion, criticidad) AS calculado,
                 lag(hash) OVER (ORDER BY seq) AS hash_anterior,
                 row_number() OVER (ORDER BY seq) AS posicion
          FROM auditoria WHERE condominio_id = ${condominioId}::uuid
        )
        SELECT (SELECT count(*)::int FROM c) AS total,
               (SELECT id FROM c WHERE hash IS DISTINCT FROM calculado
                  OR hash_previo IS DISTINCT FROM coalesce(hash_anterior, repeat('0', 64))
                  OR seq <> posicion ORDER BY seq LIMIT 1) AS primer_roto,
               (SELECT seq FROM c ORDER BY seq DESC LIMIT 1) AS ultimo_seq,
               (SELECT hash FROM c ORDER BY seq DESC LIMIT 1) AS ultimo_hash`;
      let ok = r!.primer_roto === null;
      let detalle: string | null = ok ? null : 'La huella de un registro no coincide con su contenido o con la cadena.';
      if (ok) {
        const ancla = await tx.auditoriaVerificacion.findFirst({
          where: { ok: true, ultimoSeq: { not: null } },
          orderBy: { createdAt: 'desc' },
        });
        if (ancla?.ultimoSeq != null) {
          const [esperado] = await tx.$queryRaw<{ hash: string }[]>`
            SELECT hash FROM auditoria WHERE condominio_id = ${condominioId}::uuid AND seq = ${ancla.ultimoSeq}`;
          if (!esperado || esperado.hash !== ancla.ultimoHash) {
            ok = false;
            detalle = 'Faltan registros respecto de la verificación anterior.';
          }
        }
      }
      const v = await tx.auditoriaVerificacion.create({
        data: {
          condominioId, ok, verificados: r!.total, primerRotoId: r!.primer_roto, detalle,
          ultimoSeq: r!.ultimo_seq, ultimoHash: r!.ultimo_hash, verificadoPor: usuarioId,
        },
      });
      await this.auditoria.registrar(tx, {
        accion: 'auditoria.integridad_verificada', objetoTipo: 'auditoria', condominioId,
        criticidad: ok ? 'INFORMATIVO' : 'CRITICO',
        despues: { ok, verificados: r!.total, primerRotoId: r!.primer_roto === null ? null : String(r!.primer_roto), detalle },
      });
      return {
        ok, verificados: r!.total, primerRotoId: r!.primer_roto === null ? null : String(r!.primer_roto),
        verificadoEn: v.createdAt.toISOString(), verificadoPor: await this.usuario(tx, usuarioId), detalle,
      };
    });
  }

  async ultima(): Promise<ResultadoIntegridadDto | null> {
    return this.prisma.withTenant(this.cond(), async (tx) => {
      const v = await tx.auditoriaVerificacion.findFirst({ orderBy: { createdAt: 'desc' } });
      if (!v) return null;
      return {
        ok: v.ok, verificados: v.verificados, primerRotoId: v.primerRotoId === null ? null : String(v.primerRotoId),
        verificadoEn: v.createdAt.toISOString(), verificadoPor: await this.usuario(tx, v.verificadoPor), detalle: v.detalle,
      };
    });
  }

  private async dtoRetencion(tx: Parameters<Parameters<PrismaService['withTenant']>[1]>[0]): Promise<PoliticaRetencionDto> {
    const p = await tx.auditoriaRetencion.findFirst();
    return {
      meses: p?.meses ?? MESES_RETENCION_AUDITORIA_POR_DEFECTO,
      mesesMinimoLegal: MESES_MINIMO_RETENCION_AUDITORIA,
      actualizadaEn: p?.updatedAt.toISOString() ?? null,
      actualizadaPor: await this.usuario(tx, p?.actualizadoPor ?? null),
    };
  }

  obtenerRetencion(): Promise<PoliticaRetencionDto> {
    return this.prisma.withTenant(this.cond(), (tx) => this.dtoRetencion(tx));
  }

  /** Solo configura y deja constancia: la aplicación nunca depura registros de la bitácora. */
  async actualizarRetencion(meses: number): Promise<PoliticaRetencionDto> {
    const condominioId = this.cond();
    const usuarioId = contexto.actual().usuarioId ?? null;
    return this.prisma.withTenant(condominioId, async (tx) => {
      const antes = await this.dtoRetencion(tx);
      await tx.auditoriaRetencion.upsert({
        where: { condominioId },
        create: { condominioId, meses, actualizadoPor: usuarioId },
        update: { meses, actualizadoPor: usuarioId },
      });
      await this.auditoria.registrar(tx, {
        accion: 'auditoria.retencion_actualizada', objetoTipo: 'auditoria_retencion', condominioId,
        criticidad: 'ALTO', antes: { meses: antes.meses }, despues: { meses },
      });
      return this.dtoRetencion(tx);
    });
  }
}
