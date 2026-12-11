import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { clasificarEvento, type Criticidad } from '@zulu/shared';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { sanitizar } from './sanitizar';

export interface EventoAuditoria {
  accion: string;
  objetoTipo: string;
  objetoId?: string | null;
  condominioId?: string | null;
  actorId?: string | null;
  antes?: unknown;
  despues?: unknown;
  /** Solo si el evento merece una criticidad distinta de la que le da `clasificarEvento`. */
  criticidad?: Criticidad;
}

const json = (v: unknown) =>
  v === undefined ? undefined : (sanitizar(v) as Prisma.InputJsonValue);

/**
 * Bitácora append-only. Usar `registrar(tx, …)` dentro de la misma transacción del cambio.
 * La clasificación (módulo, tipo de operación, criticidad) se calcula aquí; la numeración y la huella
 * encadenada SHA-256 las asigna el trigger `auditoria_encadenar` en la base de datos (REQ-023).
 */
@Injectable()
export class AuditoriaService {
  constructor(private readonly prisma: PrismaService) {}

  private fila(e: EventoAuditoria, ctx: ReturnType<typeof contexto.actual>) {
    const c = clasificarEvento(e.accion, e.objetoTipo);
    return {
      accion: e.accion,
      objetoTipo: e.objetoTipo,
      objetoId: e.objetoId ?? null,
      condominioId: e.condominioId ?? null,
      actorId: Object.hasOwn(e, 'actorId') ? e.actorId ?? null : ctx.usuarioId ?? null,
      antes: json(e.antes),
      despues: json(e.despues),
      ip: ctx.ip ?? null,
      modulo: c.modulo,
      tipoOperacion: c.tipoOperacion,
      criticidad: e.criticidad ?? c.criticidad,
    };
  }

  async registrar(tx: Prisma.TransactionClient, e: EventoAuditoria): Promise<void> {
    // createMany no usa RETURNING: la fila puede no ser legible en el contexto actual (RLS de SELECT).
    await tx.auditoria.createMany({ data: this.fila(e, contexto.actual()) });
  }

  /** Varios eventos en una sola inserción (operaciones masivas, p. ej. importaciones). */
  async registrarVarios(tx: Prisma.TransactionClient, eventos: EventoAuditoria[]): Promise<void> {
    if (eventos.length === 0) return;
    const ctx = contexto.actual();
    await tx.auditoria.createMany({ data: eventos.map((e) => this.fila(e, ctx)) });
  }

  /** Evento sin transacción de negocio (login, 403). Con condominio usa su contexto RLS. */
  async registrarSuelto(e: EventoAuditoria): Promise<void> {
    if (e.condominioId) {
      await this.prisma.withTenant(e.condominioId, (tx) => this.registrar(tx, e));
    } else {
      await this.registrar(this.prisma, e);
    }
  }
}
