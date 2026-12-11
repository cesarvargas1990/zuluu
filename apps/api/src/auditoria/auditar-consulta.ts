import { CallHandler, ExecutionContext, Injectable, NestInterceptor, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Observable } from 'rxjs';
import { mergeMap } from 'rxjs';
import { contexto } from '../contexto/contexto-solicitud';
import { AuditoriaService } from './auditoria.service';

export const AUDITAR_CONSULTA = 'zulu:auditar-consulta';

export interface MetaConsulta {
  accion: string;
  objetoTipo: string;
  /** Parámetro de ruta que identifica el registro consultado. */
  parametro: string;
}

/**
 * REQ-023 · Deja constancia de que alguien consultó el detalle de un registro sensible (financiero, p. ej.).
 * Se registra solo si la consulta tuvo éxito; los listados no se auditan para no inundar la bitácora.
 */
export const AuditarConsulta = (accion: string, objetoTipo: string, parametro = 'id') =>
  SetMetadata(AUDITAR_CONSULTA, { accion, objetoTipo, parametro } satisfies MetaConsulta);

@Injectable()
export class AuditarConsultaInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditoria: AuditoriaService,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.get<MetaConsulta | undefined>(AUDITAR_CONSULTA, ctx.getHandler());
    if (!meta) return next.handle();
    const req = ctx.switchToHttp().getRequest<{ params: Record<string, string> }>();
    return next.handle().pipe(
      mergeMap(async (respuesta) => {
        const condominioId = contexto.actual().condominioId;
        if (condominioId) {
          await this.auditoria.registrarSuelto({
            accion: meta.accion,
            objetoTipo: meta.objetoTipo,
            objetoId: req.params[meta.parametro] ?? null,
            condominioId,
          });
        }
        return respuesta;
      }),
    );
  }
}
