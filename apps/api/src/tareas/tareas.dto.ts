import { CATEGORIAS_TAREA, ESTADOS_TAREA, FRECUENCIAS_SERIE, ORIGENES_TAREA, PRIORIDADES_TAREA } from '@zulu/shared';
import { z } from 'zod';

const fecha = z.iso.date({ error: 'Fecha límite inválida' });
const motivo = z.string({ error: 'Indique motivo del cambio' }).trim().min(3, 'Indique motivo del cambio').max(1000);
const texto = (max: number) => z.string().trim().max(max).optional();

export const crearTareaDto = z.object({
  titulo: z.string().trim().min(3).max(240),
  descripcion: texto(4000),
  categoria: z.enum(CATEGORIAS_TAREA),
  origen: z.enum(ORIGENES_TAREA).optional(),
  referencia: z.string().trim().min(1).max(120).optional(),
  prioridad: z.enum(PRIORIDADES_TAREA),
  responsableId: z.uuid(),
  supervisorId: z.uuid().optional(),
  inicio: fecha.optional(),
  vencimiento: fecha,
  requiereEvidencia: z.boolean().optional(),
  requiereValidacion: z.boolean().optional(),
}).strict().superRefine((x, ctx) => {
  if (x.origen && x.origen !== 'MANUAL' && !x.referencia) ctx.addIssue({ code: 'custom', path: ['referencia'], message: 'Indique la referencia del registro de origen' });
  if (x.inicio && x.inicio > x.vencimiento) ctx.addIssue({ code: 'custom', path: ['vencimiento'], message: 'Fecha límite inválida' });
});

export const reasignarDto = z.object({ responsableId: z.uuid(), motivo }).strict();
export const reprogramarDto = z.object({ vencimiento: fecha, motivo }).strict();
export const motivoDto = z.object({ motivo }).strict();
export const avanceDto = z.object({ avance: z.number().int().min(0).max(100), comentario: texto(1000) }).strict();
export const comentarioDto = z.object({ texto: z.string().trim().min(1).max(2000) }).strict();
export const estadoDto = z.object({ estado: z.enum(['EN_CURSO', 'BLOQUEADA', 'PENDIENTE']), motivo: motivo.optional() }).strict();

export const crearSerieDto = z.object({
  titulo: z.string().trim().min(3).max(240),
  descripcion: texto(4000),
  categoria: z.enum(CATEGORIAS_TAREA),
  prioridad: z.enum(PRIORIDADES_TAREA),
  frecuencia: z.enum(FRECUENCIAS_SERIE),
  inicio: fecha,
  fin: fecha.optional(),
  responsableId: z.uuid(),
  supervisorId: z.uuid().optional(),
}).strict().refine((x) => !x.fin || x.fin >= x.inicio, { path: ['fin'], message: 'La vigencia final debe ser posterior al inicio' });
export const generarSerieDto = z.object({ hasta: fecha.optional() }).strict();

export const configDto = z.object({
  umbralSemaforo: z.number().int().min(0).max(30).optional(),
  diasEscalamiento: z.number().int().min(1).max(30).optional(),
  requiereValidacion: z.boolean().optional(),
  requiereEvidencia: z.boolean().optional(),
}).strict().refine((x) => Object.keys(x).length > 0, 'Indique los cambios.');

export const filtrosDto = z.object({
  responsableId: z.uuid().optional(),
  origen: z.enum(ORIGENES_TAREA).optional(),
  estado: z.enum(ESTADOS_TAREA).optional(),
  desde: fecha.optional(),
  hasta: fecha.optional(),
  buscar: z.string().trim().max(120).optional(),
}).strict();

export const calendarioDto = z.object({ desde: fecha, hasta: fecha }).strict();

export type CrearTarea = z.infer<typeof crearTareaDto>;
export type CrearSerie = z.infer<typeof crearSerieDto>;
export type Filtros = z.infer<typeof filtrosDto>;
