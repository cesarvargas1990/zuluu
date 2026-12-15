export const TIPOS_SOLICITUD = [
  'CONSULTA',
  'ACTUALIZACION',
  'RECTIFICACION',
  'SUPRESION',
  'REVOCATORIA',
] as const;
export type TipoSolicitud = (typeof TIPOS_SOLICITUD)[number];
export const ESTADOS_SOLICITUD = ['RECIBIDA', 'EN_TRAMITE', 'ATENDIDA', 'RECHAZADA'] as const;
export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number];

/** Días hábiles contados desde el día siguiente. No descuenta festivos (queda del lado seguro). */
export function sumarDiasHabiles(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  for (let faltan = dias; faltan > 0;) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) faltan--;
  }
  return d.toISOString().slice(0, 10);
}

/** Ley 1581: consulta (art. 14) 10 + 5 días hábiles; reclamo (art. 15) 15 + 8. */
export function fechaLimite(tipo: TipoSolicitud, recibida: string, prorrogada: boolean): string {
  const [base, prorroga] = tipo === 'CONSULTA' ? [10, 5] : [15, 8];
  return sumarDiasHabiles(recibida, base + (prorrogada ? prorroga : 0));
}

const SIGUIENTES: Record<EstadoSolicitud, readonly EstadoSolicitud[]> = {
  RECIBIDA: ['EN_TRAMITE', 'ATENDIDA', 'RECHAZADA'],
  EN_TRAMITE: ['EN_TRAMITE', 'ATENDIDA', 'RECHAZADA'],
  ATENDIDA: [],
  RECHAZADA: [],
};

export const puedeCambiarEstado = (de: EstadoSolicitud, a: EstadoSolicitud) =>
  SIGUIENTES[de].includes(a);
