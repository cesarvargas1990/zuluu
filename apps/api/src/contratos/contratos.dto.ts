import { ESTADOS_CONTRATO, FRECUENCIAS_OBLIGACION, PARTES_OBLIGACION, TIPOS_GARANTIA } from '@zulu/shared';
import { z } from 'zod';
import { parsearValor } from '../recaudos/recaudos.reglas';

const texto = (max: number) => z.string().trim().max(max).nullable().optional();
const fecha = z.iso.date();
const valor = z.union([z.number(), z.string()]).refine((v) => parsearValor(v) !== null, 'El valor debe ser mayor que cero, con máximo dos decimales');

export const crearProveedorDto = z.object({
  nombre: z.string().trim().min(2).max(180),
  nit: z.string().trim().min(5).max(40),
  correo: z.email().max(180).optional(),
  telefono: texto(40),
}).strict();

export const actualizarProveedorDto = z.object({
  nombre: z.string().trim().min(2).max(180).optional(),
  correo: z.email().max(180).nullable().optional(),
  telefono: texto(40),
  activo: z.boolean().optional(),
}).strict().refine((x) => Object.keys(x).length > 0, 'Indique los cambios.');

const MENSAJE_FECHAS = 'La fecha final debe ser posterior a la inicial';
const anticipaciones = z.array(z.number().int().min(1).max(365)).min(1).max(8);

const baseContrato = {
  numero: z.string().trim().min(2).max(40),
  proveedorId: z.uuid(),
  objeto: z.string().trim().min(3).max(1000),
  valor,
  fechaInicio: fecha,
  fechaFin: fecha,
  fechaPreaviso: fecha.optional(),
  supervisorId: z.uuid().optional(),
  condicionesPago: texto(1000),
  anticipaciones: anticipaciones.optional(),
  expedienteJuridicoId: z.uuid().optional(),
};

export const crearContratoDto = z.object(baseContrato).strict().superRefine((x, ctx) => {
  if (x.fechaFin <= x.fechaInicio) ctx.addIssue({ code: 'custom', path: ['fechaFin'], message: MENSAJE_FECHAS });
  if (x.fechaPreaviso && (x.fechaPreaviso < x.fechaInicio || x.fechaPreaviso > x.fechaFin)) ctx.addIssue({ code: 'custom', path: ['fechaPreaviso'], message: 'El preaviso debe estar entre el inicio y el fin' });
});

export const actualizarContratoDto = z.object({
  proveedorId: baseContrato.proveedorId.optional(),
  objeto: baseContrato.objeto.optional(),
  valor: valor.optional(),
  fechaInicio: fecha.optional(),
  fechaFin: fecha.optional(),
  fechaPreaviso: fecha.nullable().optional(),
  supervisorId: z.uuid().nullable().optional(),
  condicionesPago: texto(1000),
  anticipaciones: anticipaciones.optional(),
  expedienteJuridicoId: z.uuid().nullable().optional(),
}).strict().refine((x) => Object.keys(x).length > 0, 'Indique los cambios.');

export const estadoDto = z.object({ estado: z.enum(ESTADOS_CONTRATO), motivo: z.string().trim().min(3).max(1000) }).strict();
export const archivarDto = z.object({ motivo: z.string().trim().min(3).max(1000) }).strict();
export const terminarDto = z.object({
  acta: z.string().trim().min(3).max(2000),
  excepcion: z.string().trim().min(5).max(1000).optional(),
}).strict();

export const crearObligacionDto = z.object({
  parte: z.enum(PARTES_OBLIGACION),
  descripcion: z.string().trim().min(3).max(1000),
  frecuencia: z.enum(FRECUENCIAS_OBLIGACION),
  responsableId: z.uuid().optional(),
  fechaInicio: fecha,
  fechaFin: fecha.optional(),
}).strict();

export const evidenciaDto = z.object({ evidencia: z.string().trim().min(5).max(2000) }).strict();

export const crearGarantiaDto = z.object({
  tipo: z.enum(TIPOS_GARANTIA),
  numero: z.string().trim().min(2).max(80),
  entidad: texto(180),
  fechaInicio: fecha,
  fechaFin: fecha,
}).strict().refine((x) => x.fechaFin > x.fechaInicio, { path: ['fechaFin'], message: MENSAJE_FECHAS });

/** Solo se registran a mano estos tipos; suspensión, reanudación, terminación y archivo los crea el sistema. */
export const TIPOS_NOVEDAD_MANUAL = ['NOVEDAD', 'INCUMPLIMIENTO', 'OTROSI'] as const;
export const crearNovedadDto = z.object({
  tipo: z.enum(TIPOS_NOVEDAD_MANUAL),
  fecha: fecha.optional(),
  motivo: z.string().trim().min(3).max(2000),
  cambios: z.object({
    valor: valor.optional(),
    fechaFin: fecha.optional(),
    fechaPreaviso: fecha.nullable().optional(),
    condicionesPago: z.string().trim().max(1000).optional(),
  }).strict().optional(),
}).strict().superRefine((x, ctx) => {
  if (x.tipo === 'OTROSI' && (!x.cambios || Object.keys(x.cambios).length === 0)) ctx.addIssue({ code: 'custom', path: ['cambios'], message: 'Indique los cambios del otrosí' });
  if (x.tipo !== 'OTROSI' && x.cambios) ctx.addIssue({ code: 'custom', path: ['cambios'], message: 'Solo el otrosí lleva cambios' });
});
export const rechazarDto = z.object({ motivo: z.string().trim().min(3).max(1000) }).strict();

export const filtrosDto = z.object({
  buscar: z.string().trim().max(120).optional(),
  estado: z.enum(ESTADOS_CONTRATO).optional(),
  proveedorId: z.uuid().optional(),
});

export type CrearContrato = z.infer<typeof crearContratoDto>;
export type ActualizarContrato = z.infer<typeof actualizarContratoDto>;
export type CrearObligacion = z.infer<typeof crearObligacionDto>;
export type CrearGarantia = z.infer<typeof crearGarantiaDto>;
export type CrearNovedad = z.infer<typeof crearNovedadDto>;
export type Filtros = z.infer<typeof filtrosDto>;
