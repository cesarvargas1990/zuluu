import { z } from 'zod';

/** Logo como data URL (PNG/JPEG/WebP/SVG) de hasta ~150 KB; se guarda en la copropiedad, sin almacenamiento externo. */
export const LOGO_MAX_CARACTERES = 200_000;
const LOGO = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

const texto = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable();

/** Campos de perfil que edita el administrador de la copropiedad o el superadmin. */
export const perfilDto = z
  .object({
    direccion: texto(200),
    ciudad: texto(100),
    representanteLegal: texto(160),
    telefono: texto(40),
    correoContacto: z
      .union([z.literal(''), z.email('Correo de contacto inválido').max(254)])
      .transform((v) => (v === '' ? null : v))
      .nullable(),
    colorPrimario: z
      .union([z.literal(''), z.string().regex(COLOR, 'Use un color como #0b2e1a')])
      .transform((v) => (v === '' ? null : v))
      .nullable(),
    logoData: z
      .union([
        z.literal(''),
        z
          .string()
          .max(LOGO_MAX_CARACTERES, 'El logo supera los 150 KB')
          .regex(LOGO, 'El logo debe ser PNG, JPG, WebP o SVG'),
      ])
      .transform((v) => (v === '' ? null : v))
      .nullable(),
    membrete: texto(500),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Indique al menos un dato');
export type PerfilDto = z.infer<typeof perfilDto>;

/** Datos de identidad que el superadmin también puede corregir. */
export const identidadDto = z
  .object({
    razonSocial: z.string().trim().min(3, 'Escriba la razón social').max(200),
    nit: z.string().trim().min(5, 'NIT inválido').max(30),
  })
  .partial()
  .strict();

export const estadoCopropiedadDto = z
  .object({
    activo: z.boolean('Indique si queda activa'),
    motivo: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((v) => v.activo || (v.motivo?.length ?? 0) >= 5, {
    message: 'Escriba el motivo de la inactivación',
    path: ['motivo'],
  });

export const ESTADOS_COPROPIEDAD = ['ACTIVO', 'INACTIVO'] as const;
