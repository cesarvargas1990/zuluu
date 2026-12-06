import { ESTADOS_SOLICITUD_GASTO, ROLES, TIPOS_MODIFICACION, TRATAMIENTOS_CIERRE } from '@zulu/shared';
import { z } from 'zod';
import { parsearValor } from '../recaudos/recaudos.reglas';

const importe = z.union([z.number(), z.string()]).refine((v) => parsearValor(v) !== null, 'El importe debe ser mayor que cero, con máximo dos decimales');
const importeInicial = z.union([z.number(), z.string()]).refine((v) => v === 0 || v === '0' || parsearValor(v) !== null, 'El valor debe ser cero o mayor, con máximo dos decimales');
const motivo = z.string().trim().min(3).max(1000);
const clave = z.string().trim().min(8).max(80);

export const crearPresupuestoDto = z.object({
  vigencia: z.number().int().min(2000).max(2100),
  nombre: z.string().trim().min(3).max(160),
}).strict();

export const crearRubroDto = z.object({
  codigo: z.string().trim().min(1).max(30).regex(/^[A-Za-z0-9._-]+$/, 'Use letras, números, punto, guion o guion bajo'),
  nombre: z.string().trim().min(2).max(160),
  padreId: z.uuid().optional(),
  inicial: importeInicial.optional(),
}).strict();

export const actualizarRubroDto = z.object({
  nombre: z.string().trim().min(2).max(160).optional(),
  inicial: importeInicial.optional(),
}).strict().refine((x) => Object.keys(x).length > 0, 'Indique los cambios.');

export const cerrarPresupuestoDto = z.object({
  conciliado: z.literal(true, { error: 'Confirme que revisó la conciliación' }),
  tratamientoCompromisos: z.enum(TRATAMIENTOS_CIERRE).optional(),
}).strict();

export const crearSolicitudDto = z.object({
  presupuestoId: z.uuid(),
  rubroId: z.uuid(),
  concepto: z.string().trim().min(3).max(500),
  monto: importe,
  responsableId: z.uuid(),
  proveedorId: z.uuid().optional(),
  contratoId: z.uuid().optional(),
  claveIdempotencia: clave.optional(),
}).strict();

export const decisionDto = z.object({
  decision: z.enum(['APROBADO', 'RECHAZADO']),
  motivo: motivo.optional(),
}).strict().superRefine((x, ctx) => {
  if (x.decision === 'RECHAZADO' && !x.motivo) ctx.addIssue({ code: 'custom', path: ['motivo'], message: 'Indique el motivo del rechazo' });
});

export const ejecutarDto = z.object({
  importe,
  referencia: z.string().trim().min(1).max(120).optional(),
  claveIdempotencia: clave.optional(),
}).strict();

export const motivoDto = z.object({ motivo }).strict();

export const crearModificacionDto = z.object({
  tipo: z.enum(TIPOS_MODIFICACION),
  rubroOrigenId: z.uuid().optional(),
  rubroDestinoId: z.uuid().optional(),
  importe,
  motivo,
}).strict().superRefine((x, ctx) => {
  if (x.tipo === 'ADICION' && !x.rubroDestinoId) ctx.addIssue({ code: 'custom', path: ['rubroDestinoId'], message: 'Indique el rubro que recibe' });
  if (x.tipo === 'REDUCCION' && !x.rubroOrigenId) ctx.addIssue({ code: 'custom', path: ['rubroOrigenId'], message: 'Indique el rubro que se reduce' });
  if (x.tipo === 'TRASLADO') {
    if (!x.rubroOrigenId || !x.rubroDestinoId) ctx.addIssue({ code: 'custom', path: ['rubroDestinoId'], message: 'Indique rubro de origen y de destino' });
    else if (x.rubroOrigenId === x.rubroDestinoId) ctx.addIssue({ code: 'custom', path: ['rubroDestinoId'], message: 'El origen y el destino deben ser distintos' });
  }
});

export const crearNivelDto = z.object({
  orden: z.number().int().min(1).max(20),
  montoDesde: importeInicial,
  rubroId: z.uuid().optional(),
  rol: z.enum(ROLES),
}).strict();

export const filtrosSolicitudDto = z.object({
  presupuestoId: z.uuid().optional(),
  rubroId: z.uuid().optional(),
  estado: z.enum(ESTADOS_SOLICITUD_GASTO).optional(),
}).strict();

export type CrearRubro = z.infer<typeof crearRubroDto>;
export type CrearSolicitud = z.infer<typeof crearSolicitudDto>;
export type CrearModificacion = z.infer<typeof crearModificacionDto>;
export type CrearNivel = z.infer<typeof crearNivelDto>;
export type FiltrosSolicitud = z.infer<typeof filtrosSolicitudDto>;
