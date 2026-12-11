import type { TipoReglaAlerta } from '@zulu/shared';
import { ErrorApi } from '@/api/cliente';

export const ETIQUETA_REGLA: Record<TipoReglaAlerta, string> = {
  ACCESOS_FALLIDOS_REITERADOS: 'Accesos fallidos reiterados',
  OPERACION_MASIVA: 'Operación masiva',
  MODIFICACION_SENSIBLE: 'Modificación sensible',
  ACCESO_NO_AUTORIZADO: 'Acceso no autorizado',
  MOVIMIENTO_INUSUAL: 'Movimiento inusual',
};

const ZONA = 'America/Bogota';
const fechaHora = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: ZONA,
});

export const formatearFechaHora = (iso: string | null | undefined) =>
  iso ? fechaHora.format(new Date(iso)) : '—';

export const formatearNumero = (n: number) => new Intl.NumberFormat('es-CO').format(n);

/** AAAA-MM-DD en hora de Bogotá (nunca `toISOString`: de noche UTC ya es el día siguiente). */
export const diaEnBogota = (fecha: Date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(fecha);

/** Últimos 30 días hasta hoy, para el resumen. */
export function rangoPorDefecto(ahora: Date = new Date()) {
  return {
    desde: diaEnBogota(new Date(ahora.getTime() - 29 * 86_400_000)),
    hasta: diaEnBogota(ahora),
  };
}

export function textoError(e: unknown) {
  if (e instanceof ErrorApi && e.status === 403)
    return 'No tiene permiso para esta acción de auditoría. Pida acceso a la administración.';
  return e instanceof Error ? e.message : 'No fue posible completar la operación.';
}

export function formatearValor(v: unknown): string {
  if (v === undefined) return '—';
  if (v === null) return 'Vacío';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'string') return v === '' ? 'Vacío' : v;
  if (typeof v === 'number') return new Intl.NumberFormat('es-CO').format(v);
  return JSON.stringify(v);
}

export function guardarArchivo(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}
