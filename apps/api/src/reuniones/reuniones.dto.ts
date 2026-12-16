import { CALIDADES_PARTICIPANTE, ESTADOS_REUNION, FINALIDADES_IA, TIPOS_DECISION_REUNION, TIPOS_REUNION } from '@zulu/shared';
import { z } from 'zod';

const texto = (max: number) => z.string().trim().max(max);
const motivo = z.string({ error: 'Indique el motivo' }).trim().min(3, 'Indique el motivo').max(1000);
const fecha = z.iso.date({ error: 'Fecha inválida' });
const entero = z.number().int().min(0).max(100000);

export const crearReunionDto = z.object({
  tipo: z.enum(TIPOS_REUNION),
  titulo: texto(240).min(3),
  fechaHora: z.iso.datetime({ offset: true, error: 'Fecha y hora inválidas' }),
  lugar: texto(240).optional(),
  ordenDelDia: texto(8000).optional(),
  claveIdempotencia: z.string().trim().min(8).max(80),
}).strict();

export const actualizarReunionDto = z.object({
  tipo: z.enum(TIPOS_REUNION).optional(),
  titulo: texto(240).min(3).optional(),
  fechaHora: z.iso.datetime({ offset: true }).optional(),
  lugar: texto(240).nullable().optional(),
  ordenDelDia: texto(8000).nullable().optional(),
  autorizaGrabacion: z.boolean().optional(),
  notaAutorizacion: texto(1000).nullable().optional(),
}).strict();

export const filtrosDto = z.object({
  tipo: z.enum(TIPOS_REUNION).optional(),
  estado: z.enum(ESTADOS_REUNION).optional(),
  buscar: texto(120).optional(),
}).strict();

export const motivoDto = z.object({ motivo }).strict();

export const participanteDto = z.object({
  nombre: texto(180).min(2),
  calidad: z.enum(CALIDADES_PARTICIPANTE),
  unidadId: z.uuid().optional(),
  coeficiente: z.number().min(0).max(100).nullable().optional(),
  presente: z.boolean().optional(),
  autorizaGrabacion: z.boolean().nullable().optional(),
}).strict();
export const actualizarParticipanteDto = participanteDto.partial().strict();

export const grabacionDto = z.object({ origen: z.enum(['CARGA', 'GRABADA']).default('CARGA') });
export const transcripcionDto = z.object({ grabacionId: z.uuid().optional() }).strict();
export const transcripcionManualDto = z.object({ texto: texto(500_000).min(3, 'Pegue el texto de la transcripción') }).strict();
export const segmentoDto = z.object({ texto: texto(6000).min(1), interlocutor: texto(120).nullable().optional() }).strict();
export const sugerenciasDto = z.object({ fuente: z.enum(['REGLAS', 'IA']) }).strict();

export const decisionDto = z.object({
  tipo: z.enum(TIPOS_DECISION_REUNION),
  texto: texto(2000).min(3),
  votosFavor: entero.nullable().optional(),
  votosContra: entero.nullable().optional(),
  votosAbstencion: entero.nullable().optional(),
  segmentoId: z.uuid().optional(),
}).strict();
export const actualizarDecisionDto = z.object({
  estado: z.enum(['VALIDADA', 'DESCARTADA']).optional(),
  texto: texto(2000).min(3).optional(),
  votosFavor: entero.nullable().optional(),
  votosContra: entero.nullable().optional(),
  votosAbstencion: entero.nullable().optional(),
}).strict();

export const compromisoDto = z.object({
  texto: texto(2000).min(3),
  responsableId: z.uuid().optional(),
  responsableNombre: texto(180).optional(),
  fechaLimite: fecha.optional(),
  segmentoId: z.uuid().optional(),
}).strict();
export const validarCompromisoDto = z.object({
  texto: texto(2000).min(3).optional(),
  responsableId: z.uuid({ error: 'Seleccione el responsable' }),
  fechaLimite: fecha,
  crearTarea: z.boolean().default(true),
}).strict();
export const descartarDto = z.object({}).strict();

export const generarActaDto = z.object({ modo: z.enum(['PLANTILLA', 'IA']) }).strict();
export const editarActaDto = z.object({ contenido: texto(200_000).min(10) }).strict();
export const enviarActaDto = z.object({
  firmantes: z.array(z.object({ usuarioId: z.uuid(), cargo: texto(120).min(2) }).strict()).min(1, 'Defina al menos un firmante').max(12),
}).strict();

const proveedorBase = z.object({
  proveedor: z.string().trim().min(2).max(30),
  endpoint: texto(300).nullable().optional(),
  modelo: texto(120).nullable().optional(),
  clave: z.string().trim().min(8).max(400).optional(),
  confirmaTratamiento: z.boolean().optional(),
  activo: z.boolean().optional(),
}).strict();
export const proveedorDto = proveedorBase;
export const finalidadDto = z.enum(FINALIDADES_IA);

export type CrearReunion = z.infer<typeof crearReunionDto>;
export type ActualizarReunion = z.infer<typeof actualizarReunionDto>;
export type Filtros = z.infer<typeof filtrosDto>;
export type ParticipanteDto = z.infer<typeof participanteDto>;
export type DecisionDto = z.infer<typeof decisionDto>;
export type ActualizarDecision = z.infer<typeof actualizarDecisionDto>;
export type CompromisoDto = z.infer<typeof compromisoDto>;
export type ValidarCompromiso = z.infer<typeof validarCompromisoDto>;
export type EnviarActa = z.infer<typeof enviarActaDto>;
export type ProveedorDto = z.infer<typeof proveedorDto>;
