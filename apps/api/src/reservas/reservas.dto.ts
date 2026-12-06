import { CONCEPTOS_PAGO_RESERVA, ESTADOS_RESERVA, ORIGENES_BLOQUEO, TIPOS_NOVEDAD_RESERVA } from '@zulu/shared';
import { z } from 'zod';

const fecha = z.iso.date({ error: 'Fecha inválida' });
const hora = z.string({ error: 'Franja inválida' }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Franja inválida');
const motivo = z.string({ error: 'Indique el motivo' }).trim().min(3, 'Indique el motivo').max(1000);
const texto = (max: number) => z.string().trim().max(max).optional();
const dinero = z.union([z.string(), z.number()]);

const zonaBase = z.object({
  nombre: z.string().trim().min(3).max(120),
  descripcion: texto(1000),
  capacidad: z.number().int(),
  horaApertura: hora,
  horaCierre: hora,
  duracionMinMin: z.number().int(),
  duracionMaxMin: z.number().int(),
  anticipacionMinDias: z.number().int(),
  anticipacionMaxDias: z.number().int(),
  tarifa: dinero.default(0),
  deposito: dinero.default(0),
  reglas: texto(4000),
}).strict();
export const crearZonaDto = zonaBase;
export const actualizarZonaDto = zonaBase.partial().extend({ activa: z.boolean().optional() }).strict();

export const radicarDto = z.object({
  zonaId: z.uuid({ error: 'Seleccione la zona' }),
  unidadId: z.uuid().optional(),
  propietarioId: z.uuid().optional(),
  solicitante: z.string().trim().min(3).max(180),
  solicitanteCorreo: z.email().max(254).optional(),
  fecha,
  horaInicio: hora,
  horaFin: hora,
  asistentes: z.number().int(),
  aceptoCondiciones: z.boolean(),
  claveIdempotencia: z.string().trim().min(8).max(80).optional(),
}).strict().refine((x) => x.aceptoCondiciones, { path: ['aceptoCondiciones'], message: 'Debe aceptar las condiciones de uso' });

export const motivoDto = z.object({ motivo }).strict();
export const reprogramarDto = z.object({ fecha, horaInicio: hora, horaFin: hora, motivo }).strict();
export const pagoDto = z.object({ concepto: z.enum(CONCEPTOS_PAGO_RESERVA), referencia: z.string().trim().min(3).max(120), soporte: z.string().trim().min(3).max(240).optional() }).strict();
export const decisionPagoDto = z.object({ concepto: z.enum(CONCEPTOS_PAGO_RESERVA), decision: z.enum(['VALIDADO', 'RECHAZADO', 'DEVUELTO']), soporte: z.string().trim().min(3).max(240).optional(), motivo: z.string().trim().max(1000).optional() }).strict();
export const bloqueoDto = z.object({ zonaId: z.uuid(), fecha, horaInicio: hora, horaFin: hora, motivo, origen: z.enum(ORIGENES_BLOQUEO), ordenId: z.uuid().optional() }).strict();
export const novedadDto = z.object({ tipo: z.enum(TIPOS_NOVEDAD_RESERVA), descripcion: z.string().trim().min(3).max(2000) }).strict();

export const filtrosDto = z.object({
  zonaId: z.uuid().optional(),
  estado: z.enum(ESTADOS_RESERVA).optional(),
  desde: fecha.optional(),
  hasta: fecha.optional(),
  buscar: z.string().trim().max(120).optional(),
}).strict();
export const disponibilidadDto = z.object({ zonaId: z.uuid(), fecha }).strict();
export const rangoDto = z.object({ desde: fecha, hasta: fecha }).strict();

export type CrearZona = z.infer<typeof crearZonaDto>;
export type ActualizarZona = z.infer<typeof actualizarZonaDto>;
export type Radicar = z.infer<typeof radicarDto>;
export type Filtros = z.infer<typeof filtrosDto>;
