import { CANALES_NOTIFICACION, ESTADOS_CASO, ESTADOS_COMPROMISO, GARANTIAS, ORGANOS, RESULTADOS_RECURSO, TIPOS_DECISION, TIPOS_NORMA, TIPOS_NOTIFICACION } from '@zulu/shared';
import { z } from 'zod';

const fecha = z.iso.date({ error: 'Fecha inválida' });
const texto = (min: number, max: number, msg = 'Dato obligatorio') => z.string({ error: msg }).trim().min(min, msg).max(max);

export const crearNormaDto = z.object({ tipo: z.enum(TIPOS_NORMA), titulo: texto(3, 240) }).strict();
export const crearArticuloDto = z.object({ numero: texto(1, 20), titulo: texto(1, 240).optional(), texto: texto(3, 8000) }).strict();
export const aprobarVersionDto = z.object({ actoAprobacion: texto(3, 240, 'Indique el acto de aprobación'), fechaAprobacion: fecha, vigenciaDesde: fecha }).strict();

export const radicarCasoDto = z.object({
  unidadId: z.uuid().optional(),
  propietarioId: z.uuid().optional(),
  involucrados: texto(3, 1000),
  hechos: texto(10, 4000),
  fechaHechos: fecha,
  articuloId: z.uuid({ error: 'Seleccione artículo y versión' }),
  responsableId: z.uuid().optional(),
  pqrsCasoId: z.uuid().optional(),
  expedienteJuridicoId: z.uuid().optional(),
  claveIdempotencia: z.string().trim().min(8).max(80).optional(),
}).strict();

export const actuacionDto = z.object({ tipo: z.enum(['NOTA', 'DESCARGOS', 'PRUEBA']), descripcion: texto(3, 4000), soporte: z.string().trim().min(3).max(240).optional() }).strict();
export const notificacionDto = z.object({
  tipo: z.enum(TIPOS_NOTIFICACION),
  canal: z.enum(CANALES_NOTIFICACION),
  constancia: z.string({ error: 'Registre constancia de notificación' }).trim().min(3, 'Registre constancia de notificación').max(1000),
  fechaNotificacion: fecha,
  terminoDias: z.number().int().min(0).max(365).optional(),
}).strict();
export const revisionDto = z.object({
  garantias: z.object(Object.fromEntries(GARANTIAS.map((g) => [g, z.boolean()])) as Record<(typeof GARANTIAS)[number], z.ZodBoolean>).strict(),
  observacion: z.string().trim().max(1000).optional(),
}).strict();
export const decisionDto = z.object({
  organo: z.enum(ORGANOS),
  tipo: z.enum(TIPOS_DECISION),
  acta: texto(3, 240, 'Indique el acta'),
  motivacion: texto(10, 4000, 'Indique la motivación'),
  resultado: texto(3, 1000, 'Indique el resultado'),
  reincidenciaDeId: z.uuid().optional(),
}).strict();
export const recursoDto = z.object({ fecha, descripcion: texto(3, 4000), soporte: z.string().trim().min(3).max(240).optional() }).strict();
export const resolverRecursoDto = z.object({ resultado: z.enum(RESULTADOS_RECURSO), motivacion: texto(10, 4000, 'Indique la motivación') }).strict();
export const compromisoDto = z.object({ descripcion: texto(3, 2000), responsable: texto(3, 180), plazo: fecha }).strict();
export const verificarCompromisoDto = z.object({ estado: z.enum(['CUMPLIDO', 'INCUMPLIDO']), evidencia: texto(3, 1000, 'Indique la evidencia') }).strict();
export const cerrarDto = z.object({ motivoCierre: z.string({ error: 'Indique motivo de cierre' }).trim().min(3, 'Indique motivo de cierre').max(1000) }).strict();
export const filtrosDto = z.object({ estado: z.enum(ESTADOS_CASO).optional(), unidadId: z.uuid().optional(), buscar: z.string().trim().max(80).optional() }).strict();
export const vigentesDto = z.object({ fechaHechos: fecha }).strict();
void ESTADOS_COMPROMISO;
export type RadicarCaso = z.infer<typeof radicarCasoDto>;
export type Filtros = z.infer<typeof filtrosDto>;
