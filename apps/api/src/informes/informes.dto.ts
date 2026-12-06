import { FRECUENCIAS_INFORME, TIPOS_INFORME } from '@zulu/shared';
import { z } from 'zod';

const fecha = z.iso.date({ error: 'Período inválido' });
const texto = (max: number) => z.string().trim().max(max).optional();
const motivo = z.string({ error: 'Indique el motivo' }).trim().min(3, 'Indique el motivo').max(1000);
const filtros = z.object({ activoId: z.uuid().optional(), responsableId: z.uuid().optional() }).strict();

export const generarDto = z.object({
  tipo: z.enum(TIPOS_INFORME),
  titulo: z.string().trim().min(3).max(240),
  inicio: fecha,
  fin: fecha,
  corte: fecha.optional(),
  secciones: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  filtros: filtros.optional(),
  observaciones: texto(4000),
}).strict();

export const previaDto = generarDto.omit({ titulo: true, observaciones: true });

export const editarDto = z.object({
  corte: fecha.optional(),
  secciones: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  filtros: filtros.optional(),
  observaciones: texto(4000),
}).strict();

export const motivoDto = z.object({ motivo }).strict();
export const publicarDto = z.object({ destinatarios: z.array(z.uuid()).max(100).default([]) }).strict();
export const filtrosListaDto = z.object({ tipo: z.enum(TIPOS_INFORME).optional(), estado: z.enum(['BORRADOR', 'EN_REVISION', 'APROBADO', 'PUBLICADO', 'ARCHIVADO']).optional(), buscar: z.string().trim().max(120).optional() }).strict();
export const exportarDto = z.object({ formato: z.enum(['pdf', 'xlsx']) }).strict();

export const crearProgramacionDto = z.object({
  titulo: z.string().trim().min(3).max(240),
  tipo: z.enum(TIPOS_INFORME),
  secciones: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  frecuencia: z.enum(FRECUENCIAS_INFORME),
  proxima: fecha,
  destinatarios: z.array(z.uuid()).max(100).default([]),
}).strict();

export type Generar = z.infer<typeof generarDto>;
export type Editar = z.infer<typeof editarDto>;
export type CrearProgramacion = z.infer<typeof crearProgramacionDto>;
