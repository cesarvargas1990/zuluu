import { ESTADOS_DOCUMENTO, TIPOS_DOCUMENTO } from '@zulu/shared';
import { z } from 'zod';

const motivo = z.string({ error: 'Indique el motivo' }).trim().min(3, 'Indique el motivo').max(1000);
const tipo = z.enum(TIPOS_DOCUMENTO, { error: 'Tipo de documento inválido' });

export const crearPlantillaDto = z.object({
  codigo: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/, 'Use letras, números, guion o guion bajo').optional(),
  nombre: z.string().trim().min(3).max(160),
  tipo,
  descripcion: z.string().trim().max(500).optional(),
  asunto: z.string().trim().min(1, 'Indique el asunto').max(300),
  contenido: z.string().trim().min(1, 'Escriba el contenido').max(20000),
}).strict();
export const actualizarBorradorDto = z.object({
  nombre: z.string().trim().min(3).max(160).optional(),
  descripcion: z.string().trim().max(500).optional(),
  asunto: z.string().trim().min(1).max(300),
  contenido: z.string().trim().min(1).max(20000),
}).strict();
export const activarDto = z.object({ activa: z.boolean() }).strict();

export const firmaDto = z.object({
  usuarioId: z.uuid({ error: 'Seleccione la persona' }),
  nombre: z.string().trim().min(3).max(160),
  cargo: z.string().trim().min(2).max(120),
  imagen: z.string({ error: 'Cargue la imagen de la firma' }),
}).strict();

export const crearDocumentoDto = z.object({
  plantillaId: z.uuid({ error: 'Seleccione la plantilla' }),
  titulo: z.string().trim().min(3).max(240).optional(),
  unidadId: z.uuid().optional(),
  propietarioId: z.uuid().optional(),
  pqrsCasoId: z.uuid().optional(),
  expedienteJuridicoId: z.uuid().optional(),
  proveedorId: z.uuid().optional(),
  contratoId: z.uuid().optional(),
  manuales: z.record(z.string().regex(/^[a-z0-9_]+$/), z.string().max(4000)).default({}),
  claveIdempotencia: z.string().trim().min(8).max(80).optional(),
}).strict();
export const editarDocumentoDto = z.object({
  titulo: z.string().trim().min(3).max(240).optional(),
  asunto: z.string().trim().min(1).max(300),
  contenido: z.string().trim().min(1).max(40000),
}).strict();
export const motivoDto = z.object({ motivo }).strict();
export const aprobarDto = z.object({ firmar: z.boolean().default(true) }).strict();
export const enviarDto = z.object({
  propietarioIds: z.array(z.uuid()).max(500).default([]),
  correos: z.array(z.email()).max(50).default([]),
  todosPropietarios: z.boolean().default(false),
  mensaje: z.string().trim().max(1000).optional(),
}).strict();
export const filtrosDocumentosDto = z.object({
  tipo: tipo.optional(),
  estado: z.enum(ESTADOS_DOCUMENTO).optional(),
  buscar: z.string().trim().max(80).optional(),
  unidadId: z.uuid().optional(),
});
export const filtrosPlantillasDto = z.object({ tipo: tipo.optional() });

export type CrearPlantilla = z.infer<typeof crearPlantillaDto>;
export type ActualizarBorrador = z.infer<typeof actualizarBorradorDto>;
export type FirmaDto = z.infer<typeof firmaDto>;
export type CrearDocumento = z.infer<typeof crearDocumentoDto>;
export type EditarDocumento = z.infer<typeof editarDocumentoDto>;
export type EnviarDto = z.infer<typeof enviarDto>;
export type FiltrosDocumentos = z.infer<typeof filtrosDocumentosDto>;
