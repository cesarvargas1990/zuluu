/** REQ-009 · PQRS: catálogos y reglas puras compartidas por API y web. */

export const TIPOS_PQRS = ['PETICION', 'QUEJA', 'RECLAMO', 'SUGERENCIA'] as const;
export type TipoPqrs = (typeof TIPOS_PQRS)[number];

export const CANALES_PQRS = ['WEB', 'CORREO', 'TELEFONO', 'PRESENCIAL', 'ESCRITO'] as const;
export type CanalPqrs = (typeof CANALES_PQRS)[number];

export const ESTADOS_PQRS = ['RADICADA', 'EN_GESTION', 'RESPONDIDA', 'CERRADA', 'ANULADA'] as const;
export type EstadoPqrs = (typeof ESTADOS_PQRS)[number];

export const PRIORIDADES_PQRS = ['BAJA', 'MEDIA', 'ALTA', 'URGENTE'] as const;
export type PrioridadPqrs = (typeof PRIORIDADES_PQRS)[number];

export const CANALES_RESPUESTA = ['CORREO', 'FISICO', 'PRESENCIAL'] as const;
export type CanalRespuesta = (typeof CANALES_RESPUESTA)[number];

export const ESTADOS_RESPUESTA = ['ENVIADA', 'FALLIDA', 'REGISTRADA'] as const;
export type EstadoRespuesta = (typeof ESTADOS_RESPUESTA)[number];

/** Consecutivo visible: PQRS-0001. */
export const codigoPqrs = (numero: number) => `PQRS-${String(numero).padStart(4, '0')}`;

const FLUJO: Record<EstadoPqrs, readonly EstadoPqrs[]> = {
  RADICADA: ['EN_GESTION', 'RESPONDIDA', 'ANULADA'],
  EN_GESTION: ['RESPONDIDA', 'ANULADA'],
  RESPONDIDA: ['EN_GESTION', 'CERRADA'],
  CERRADA: [],
  ANULADA: [],
};

export const evaluarTransicionPqrs = (desde: EstadoPqrs, hacia: EstadoPqrs) => FLUJO[desde].includes(hacia);

const aDias = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Date.UTC(a, m - 1, d) / 86_400_000;
};
const aIso = (dias: number) => new Date(dias * 86_400_000).toISOString().slice(0, 10);
const esHabil = (dias: number, festivos: ReadonlySet<string>) => {
  const dow = new Date(dias * 86_400_000).getUTCDay();
  return dow !== 0 && dow !== 6 && !festivos.has(aIso(dias));
};

/** Suma `n` días hábiles (lun–vie, sin festivos). Con n=0 devuelve la misma fecha. Fechas AAAA-MM-DD. */
export function sumarDiasHabiles(desde: string, n: number, festivos: readonly string[] = []): string {
  const f = new Set(festivos);
  let d = aDias(desde);
  let restantes = n;
  while (restantes > 0) {
    d += 1;
    if (esHabil(d, f)) restantes -= 1;
  }
  return aIso(d);
}

/** Suma `n` días calendario. */
export const sumarDiasCalendario = (desde: string, n: number) => aIso(aDias(desde) + n);

export type VencimientoPqrs = 'SIN_PLAZO' | 'VENCIDO' | 'PROXIMO' | 'EN_PLAZO';

/** `hoy` debe venir de la zona Bogotá. Los casos cerrados o anulados nunca vencen. PRÓXIMO: faltan ≤ 3 días hábiles. */
export function clasificarVencimientoPqrs(
  vencimiento: string | null | undefined,
  hoy: string,
  estado: EstadoPqrs,
  festivos: readonly string[] = [],
): VencimientoPqrs {
  if (estado === 'CERRADA' || estado === 'ANULADA') return 'EN_PLAZO';
  if (!vencimiento) return 'SIN_PLAZO';
  if (aDias(vencimiento) < aDias(hoy)) return 'VENCIDO';
  return aDias(vencimiento) <= aDias(sumarDiasHabiles(hoy, 3, festivos)) ? 'PROXIMO' : 'EN_PLAZO';
}
