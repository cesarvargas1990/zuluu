import {
  CRITICIDADES,
  ESTADOS_ALERTA_AUDITORIA,
  MESES_MAXIMO_RETENCION_AUDITORIA,
  MESES_MINIMO_RETENCION_AUDITORIA,
  MODULOS_AUDITORIA,
  TIPOS_OPERACION_AUDITORIA,
  TIPOS_REGLA_ALERTA,
  UMBRAL_MAXIMO_REGLA,
  VENTANA_MAXIMA_MINUTOS,
} from '@zulu/shared';
import { z } from 'zod';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida (AAAA-MM-DD)').refine((f) => !Number.isNaN(Date.parse(f)), 'Fecha no válida');
const vacioAUndefined = (v: unknown) => (v === '' ? undefined : v);
const opcional = <T extends z.ZodTypeAny>(t: T) => z.preprocess(vacioAUndefined, t.optional());

export const filtrosEventosDto = z.object({
  usuarioId: opcional(z.string().uuid('Usuario no válido')),
  modulo: opcional(z.enum(MODULOS_AUDITORIA)),
  tipoOperacion: opcional(z.enum(TIPOS_OPERACION_AUDITORIA)),
  criticidad: opcional(z.enum(CRITICIDADES)),
  desde: opcional(fecha),
  hasta: opcional(fecha),
  objetoTipo: opcional(z.string().max(80)),
  objetoId: opcional(z.string().max(200)),
  buscar: opcional(z.string().trim().max(120)),
  limite: opcional(z.coerce.number().int().min(1).max(200)),
  cursor: opcional(z.string().regex(/^\d{1,18}$/, 'Cursor no válido')),
});
export type FiltrosEventos = z.infer<typeof filtrosEventosDto>;

export const exportarDto = filtrosEventosDto.omit({ limite: true, cursor: true }).extend({
  formato: z.enum(['xlsx', 'pdf'], { message: 'Formato no soportado (xlsx o pdf)' }),
});

export const resumenDto = z.object({ desde: opcional(fecha), hasta: opcional(fecha) });

export const estadoAlertaDto = z.object({ estado: opcional(z.enum(ESTADOS_ALERTA_AUDITORIA)) });

export const atenderAlertaDto = z.object({
  estado: z.enum(['ATENDIDA', 'DESCARTADA'], { message: 'Estado no válido' }),
  nota: z.string().trim().min(1, 'La nota es obligatoria').max(1000),
});

export const reglasDto = z
  .array(
    z.object({
      regla: z.enum(TIPOS_REGLA_ALERTA),
      activa: z.boolean(),
      criticidad: z.enum(CRITICIDADES),
      umbral: z.number().int().min(1, 'El umbral mínimo es 1').max(UMBRAL_MAXIMO_REGLA, `El umbral máximo es ${UMBRAL_MAXIMO_REGLA}`),
      ventanaMinutos: z.number().int().min(1, 'La ventana mínima es 1 minuto').max(VENTANA_MAXIMA_MINUTOS, 'La ventana máxima es de 7 días'),
    }),
  )
  .min(1)
  .refine((l) => new Set(l.map((r) => r.regla)).size === l.length, 'Hay reglas repetidas');

export const retencionDto = z.object({
  meses: z
    .number()
    .int('Indique meses enteros')
    .min(MESES_MINIMO_RETENCION_AUDITORIA, `No puede ser menor que el mínimo de conservación (${MESES_MINIMO_RETENCION_AUDITORIA} meses)`)
    .max(MESES_MAXIMO_RETENCION_AUDITORIA, `No puede superar ${MESES_MAXIMO_RETENCION_AUDITORIA} meses`),
});
