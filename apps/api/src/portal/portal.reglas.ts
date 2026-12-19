import { PERFILES_PORTAL, TIPOS_COMUNICADO } from '@zulu/shared';
import { z } from 'zod';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';

const texto = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? undefined : v))
    .optional();
const fecha = z.iso.date('Fecha no válida');
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora no válida (HH:MM)');

// ── Administración (acceso de propietarios, comunicados, medios de pago) ──
export const crearAccesoDto = z
  .object({
    nombre: z.string().trim().min(2, 'Escriba el nombre completo').max(120),
    email: z.email('Correo inválido').max(254),
    perfil: z.enum(PERFILES_PORTAL, 'Perfil no válido'),
    unidadId: z.uuid('Seleccione la unidad'),
    propietarioId: z.uuid().optional(),
  })
  .strict();
export const estadoAccesoDto = z.object({ activo: z.boolean() }).strict();
export const comunicadoDto = z
  .object({
    tipo: z.enum(TIPOS_COMUNICADO, 'Tipo no válido'),
    titulo: z.string().trim().min(3, 'Escriba el título').max(200),
    cuerpo: z.string().trim().min(3, 'Escriba el contenido').max(8000),
  })
  .strict();
export const anularComunicadoDto = z
  .object({ motivo: z.string().trim().min(3, 'Escriba el motivo').max(500) })
  .strict();
/** Enlace de pago en línea de la copropiedad (pasarela externa); vacío lo quita. Solo https. */
export const enlacePagoDto = z
  .object({
    url: z
      .string()
      .trim()
      .max(500)
      .refine((v) => {
        if (v === '') return true;
        try {
          return new URL(v).protocol === 'https:';
        } catch {
          return false;
        }
      }, 'Escriba una dirección https válida'),
  })
  .strict();
export const mediosPagoDto = z
  .object({
    medios: z
      .array(
        z
          .object({
            nombre: z.string().trim().min(2).max(80),
            instrucciones: z.string().trim().min(2).max(500),
          })
          .strict(),
      )
      .max(10),
  })
  .strict();

// ── Portal del propietario ──
export const reportarPagoDto = z
  .object({
    unidadId: z.uuid('Seleccione la unidad'),
    periodo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Seleccione el mes que está pagando'),
    fechaPago: fecha.refine((v) => v <= hoyEnBogota(), 'La fecha del pago no puede ser futura'),
    valor: z.union([z.number(), z.string()]),
    medio: z.enum(['TRANSFERENCIA', 'CONSIGNACION', 'EFECTIVO', 'OTRO'], 'Medio no válido'),
    referencia: texto(80),
    banco: texto(120),
    observacion: texto(1000),
  })
  .strict();
export const radicarPqrsDto = z
  .object({
    unidadId: z.uuid('Seleccione la unidad'),
    tipo: z.enum(['PETICION', 'QUEJA', 'RECLAMO', 'SUGERENCIA'], 'Tipo no válido'),
    asunto: z.string().trim().min(3, 'Escriba el asunto').max(240),
    descripcion: z.string().trim().min(3, 'Describa su solicitud').max(4000),
    claveIdempotencia: z.string().trim().min(8).max(80),
  })
  .strict();
export const solicitarReservaDto = z
  .object({
    unidadId: z.uuid('Seleccione la unidad'),
    zonaId: z.uuid('Seleccione la zona'),
    fecha,
    horaInicio: hora,
    horaFin: hora,
    asistentes: z.number().int().min(1),
    aceptoCondiciones: z.boolean(),
    claveIdempotencia: z.string().trim().min(8).max(80).optional(),
  })
  .strict()
  .refine((x) => x.aceptoCondiciones, {
    path: ['aceptoCondiciones'],
    message: 'Debe aceptar las condiciones de uso',
  });
export const cancelarReservaDto = z
  .object({ motivo: z.string().trim().min(3, 'Escriba el motivo').max(500) })
  .strict();
export const visitanteDto = z
  .object({
    unidadId: z.uuid('Seleccione la unidad'),
    nombre: z.string().trim().min(3, 'Escriba el nombre del visitante').max(180),
    documento: texto(40),
    placa: texto(12),
    fechaVisita: fecha,
    motivo: texto(300),
  })
  .strict();
export const ESTADOS_VISITANTE = ['SOLICITADA', 'AUTORIZADA', 'RECHAZADA', 'CANCELADA'] as const;
export const resolverVisitanteDto = z
  .object({ decision: z.enum(['AUTORIZAR', 'RECHAZAR'], 'Decisión no válida'), motivo: texto(300) })
  .strict()
  .refine((d) => d.decision === 'AUTORIZAR' || (d.motivo?.length ?? 0) >= 3, {
    message: 'Escriba el motivo del rechazo',
    path: ['motivo'],
  });
export const consultaFechaDto = z.object({ fecha }).strict();
export const consultaUnidadDto = z.object({ unidadId: z.uuid().optional() }).strict();

export type CrearAccesoDto = z.infer<typeof crearAccesoDto>;
export type ComunicadoDto = z.infer<typeof comunicadoDto>;
