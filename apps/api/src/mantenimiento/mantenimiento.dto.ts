import { CATEGORIAS_ACTIVO, ESTADOS_ORDEN, FASES_EVIDENCIA, FRECUENCIAS_SERIE, PRIORIDADES_TAREA, TIPOS_COSTO, TIPOS_ORDEN } from '@zulu/shared';
import { z } from 'zod';

const fecha = z.iso.date({ error: 'Fecha inválida' });
const motivo = z.string({ error: 'Indique el motivo' }).trim().min(3, 'Indique el motivo').max(1000);
const texto = (max: number) => z.string().trim().max(max).optional();
const checklist = z.array(z.object({ item: z.string().trim().min(1).max(240), hecho: z.boolean().default(false) }).strict()).max(60);

export const crearActivoDto = z.object({
  codigo: z.string().trim().min(2).max(40),
  nombre: z.string().trim().min(3).max(180),
  categoria: z.enum(CATEGORIAS_ACTIVO),
  ubicacion: texto(240),
}).strict();

export const crearPlanDto = z.object({
  activoId: z.uuid(),
  nombre: z.string().trim().min(3).max(180),
  actividades: texto(2000),
  frecuencia: z.enum(FRECUENCIAS_SERIE),
  checklist: z.array(z.string().trim().min(1).max(240)).max(60).default([]),
  prioridad: z.enum(PRIORIDADES_TAREA),
  inicio: fecha,
  fin: fecha.optional(),
  responsableId: z.uuid(),
  supervisorId: z.uuid().optional(),
  proveedorId: z.uuid().optional(),
}).strict().refine((x) => !x.fin || x.fin >= x.inicio, { path: ['fin'], message: 'Fecha inválida' });

export const generarPlanDto = z.object({ hasta: fecha.optional() }).strict();

export const crearOrdenDto = z.object({
  activoId: z.uuid({ error: 'Seleccione el activo' }),
  tipo: z.enum(TIPOS_ORDEN),
  prioridad: z.enum(PRIORIDADES_TAREA),
  titulo: z.string().trim().min(3).max(240),
  alcance: texto(4000),
  responsableId: z.uuid({ error: 'Seleccione el responsable' }),
  supervisorId: z.uuid().optional(),
  proveedorId: z.uuid().optional(),
  contratoId: z.uuid().optional(),
  inicio: fecha.optional(),
  plazo: fecha,
  costoEstimado: z.union([z.string(), z.number()]).optional(),
  checklist: z.array(z.string().trim().min(1).max(240)).max(60).default([]),
}).strict().superRefine((x, c) => {
  if (x.inicio && x.inicio > x.plazo) c.addIssue({ code: 'custom', path: ['plazo'], message: 'Fecha inválida' });
});

export const reprogramarDto = z.object({ plazo: fecha, motivo }).strict();
export const reasignarDto = z.object({ responsableId: z.uuid(), motivo }).strict();
export const motivoDto = z.object({ motivo }).strict();
export const avanceDto = z.object({
  avance: z.number().int().min(0).max(100).optional(),
  diagnostico: texto(4000),
  trabajoRealizado: texto(4000),
  checklist: checklist.optional(),
  comentario: texto(1000),
}).strict();
export const costoDto = z.object({ tipo: z.enum(TIPOS_COSTO), descripcion: z.string().trim().min(3).max(240), importe: z.union([z.string(), z.number()]) }).strict();
export const vincularGastoDto = z.object({ gastoSolicitudId: z.uuid() }).strict();
export const revisionDto = z.object({ decision: z.enum(['APROBADA', 'DEVUELTA']), observacion: texto(1000), excepcion: texto(1000) }).strict();

export const filtrosDto = z.object({
  activoId: z.uuid().optional(),
  responsableId: z.uuid().optional(),
  tipo: z.enum(TIPOS_ORDEN).optional(),
  estado: z.enum(ESTADOS_ORDEN).optional(),
  desde: fecha.optional(),
  hasta: fecha.optional(),
  buscar: z.string().trim().max(120).optional(),
}).strict();
export const calendarioDto = z.object({ desde: fecha, hasta: fecha }).strict();
export const faseDto = z.object({ fase: z.enum(FASES_EVIDENCIA) }).strict();

export type CrearActivo = z.infer<typeof crearActivoDto>;
export type CrearPlan = z.infer<typeof crearPlanDto>;
export type CrearOrden = z.infer<typeof crearOrdenDto>;
export type Filtros = z.infer<typeof filtrosDto>;
