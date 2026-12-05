import { CANALES_PQRS, CANALES_RESPUESTA, ESTADOS_PQRS, PRIORIDADES_PQRS, TIPOS_PQRS } from '@zulu/shared';
import { z } from 'zod';

const texto = (max: number) => z.string().trim().max(max).nullable().optional();

export const radicarDto = z.object({
  tipo: z.enum(TIPOS_PQRS),
  canal: z.enum(CANALES_PQRS).default('WEB'),
  asunto: z.string().trim().min(3).max(240),
  descripcion: z.string().trim().min(3).max(4000),
  solicitanteNombre: z.string().trim().min(2).max(180),
  solicitanteCorreo: z.email().max(180).optional(),
  solicitanteTelefono: texto(40),
  unidadId: z.uuid().optional(),
  propietarioId: z.uuid().optional(),
  prioridad: z.enum(PRIORIDADES_PQRS).default('MEDIA'),
  claveIdempotencia: z.string().trim().min(8).max(80),
}).strict();

export const asignarDto = z.object({ responsableId: z.uuid(), motivo: z.string().trim().min(3).max(500) }).strict();
export const actuacionDto = z.object({ descripcion: z.string().trim().min(2).max(4000) }).strict();

export const respuestaDto = z.object({
  canal: z.enum(CANALES_RESPUESTA),
  contenido: z.string().trim().min(5).max(6000),
  evidencia: z.string().trim().min(3).max(2000).optional(),
}).strict();

export const cerrarDto = z.object({ evidencia: z.string().trim().min(3, 'Registre la evidencia de comunicación antes de cerrar').max(2000) }).strict();
export const anularDto = z.object({ motivo: z.string().trim().min(3).max(500) }).strict();

export const plazoDto = z.object({ tipo: z.enum(TIPOS_PQRS), dias: z.number().int().min(1).max(365), diasHabiles: z.boolean().default(true) }).strict();
export const festivoDto = z.object({ fecha: z.iso.date(), nombre: z.string().trim().min(2).max(120) }).strict();

export const filtrosDto = z.object({
  buscar: z.string().trim().max(120).optional(),
  estado: z.enum(ESTADOS_PQRS).optional(),
  tipo: z.enum(TIPOS_PQRS).optional(),
  responsableId: z.uuid().optional(),
});

export const consultaPublicaDto = z.object({ codigo: z.string().trim().min(6).max(20) });

export type Radicar = z.infer<typeof radicarDto>;
export type Asignar = z.infer<typeof asignarDto>;
export type Respuesta = z.infer<typeof respuestaDto>;
export type Filtros = z.infer<typeof filtrosDto>;
