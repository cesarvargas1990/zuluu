import {
  ESTADOS_EXPEDIENTE_JURIDICO,
  ESTADOS_OBLIGACION_JURIDICA,
  PRIORIDADES_JURIDICAS,
  TIPOS_ACTUACION_MANUAL,
  TIPOS_EXPEDIENTE_JURIDICO,
} from '@zulu/shared';
import { z } from 'zod';

const texto = (max: number) => z.string().trim().max(max).nullable().optional();
const fecha = z.iso.date();
const prioridad = z.enum(PRIORIDADES_JURIDICAS);

export const crearExpedienteDto = z.object({
  tipo: z.enum(TIPOS_EXPEDIENTE_JURIDICO),
  asunto: z.string().trim().min(3).max(240),
  descripcion: texto(4000),
  prioridad: prioridad.default('MEDIA'),
  fechaApertura: fecha.optional(),
  unidadId: z.uuid().optional(),
  propietarioId: z.uuid().optional(),
  partes: texto(2000),
  origen: texto(300),
  autoridad: texto(160),
  radicado: texto(120),
  responsableId: z.uuid().optional(),
  obligacionCarteraId: z.uuid().optional(),
  abogadoId: z.uuid().optional(),
}).strict();

export const actualizarExpedienteDto = z.object({
  tipo: z.enum(TIPOS_EXPEDIENTE_JURIDICO).optional(),
  asunto: z.string().trim().min(3).max(240).optional(),
  descripcion: texto(4000),
  prioridad: prioridad.optional(),
  unidadId: z.uuid().nullable().optional(),
  propietarioId: z.uuid().nullable().optional(),
  partes: texto(2000),
  origen: texto(300),
  autoridad: texto(160),
  radicado: texto(120),
  responsableId: z.uuid().nullable().optional(),
  obligacionCarteraId: z.uuid().nullable().optional(),
}).strict().refine((x) => Object.keys(x).length > 0, 'Indique los cambios.');

export const cambiarEstadoDto = z.object({
  estado: z.enum(ESTADOS_EXPEDIENTE_JURIDICO),
  motivo: z.string().trim().min(3).max(1000),
  resultado: z.string().trim().min(3).max(2000).optional(),
  fechaCierre: fecha.optional(),
  tratamientoPendientes: z.string().trim().min(3).max(1000).optional(),
}).strict();

export const asignarDto = z.object({ abogadoId: z.uuid(), motivo: z.string().trim().min(3).max(500) }).strict();

export const crearActuacionDto = z.object({
  tipo: z.enum(TIPOS_ACTUACION_MANUAL as [string, ...string[]]),
  fecha,
  descripcion: z.string().trim().min(2).max(4000),
  radicado: texto(120),
}).strict();

export const crearObligacionDto = z.object({
  titulo: z.string().trim().min(2).max(240),
  descripcion: texto(2000),
  responsableId: z.uuid().optional(),
  fechaLimite: fecha.optional(),
  confirmada: z.boolean().default(false),
  prioridad: prioridad.default('MEDIA'),
}).strict();

export const actualizarObligacionDto = z.object({
  titulo: z.string().trim().min(2).max(240).optional(),
  descripcion: texto(2000),
  responsableId: z.uuid().nullable().optional(),
  fechaLimite: fecha.nullable().optional(),
  confirmada: z.boolean().optional(),
  prioridad: prioridad.optional(),
  estado: z.enum(ESTADOS_OBLIGACION_JURIDICA).optional(),
  evidenciaCumplimiento: z.string().trim().max(2000).optional(),
}).strict().refine((x) => Object.keys(x).length > 0, 'Indique los cambios.');

export const crearAbogadoDto = z.object({
  nombre: z.string().trim().min(3).max(180),
  identificacion: z.string().trim().min(3).max(40),
  tarjetaProfesional: texto(40),
  tipo: z.enum(['INTERNO', 'EXTERNO']),
  correo: z.email().max(180).nullable().optional(),
  telefono: texto(40),
  usuarioId: z.uuid().optional(),
}).strict();

export const actualizarAbogadoDto = z.object({
  nombre: z.string().trim().min(3).max(180).optional(),
  tarjetaProfesional: texto(40),
  correo: z.email().max(180).nullable().optional(),
  telefono: texto(40),
  activo: z.boolean().optional(),
  usuarioId: z.uuid().nullable().optional(),
}).strict().refine((x) => Object.keys(x).length > 0, 'Indique los cambios.');

export const filtrosDto = z.object({
  buscar: z.string().trim().max(120).optional(),
  estado: z.enum(ESTADOS_EXPEDIENTE_JURIDICO).optional(),
  tipo: z.enum(TIPOS_EXPEDIENTE_JURIDICO).optional(),
  prioridad: prioridad.optional(),
  abogadoId: z.uuid().optional(),
});

export const ventanaDto = z.object({ dias: z.coerce.number().int().min(0).max(365).default(7) });

export type CrearExpediente = z.infer<typeof crearExpedienteDto>;
export type ActualizarExpediente = z.infer<typeof actualizarExpedienteDto>;
export type CambiarEstado = z.infer<typeof cambiarEstadoDto>;
export type CrearActuacion = z.infer<typeof crearActuacionDto>;
export type CrearObligacion = z.infer<typeof crearObligacionDto>;
export type ActualizarObligacion = z.infer<typeof actualizarObligacionDto>;
export type CrearAbogado = z.infer<typeof crearAbogadoDto>;
export type ActualizarAbogado = z.infer<typeof actualizarAbogadoDto>;
export type Filtros = z.infer<typeof filtrosDto>;
