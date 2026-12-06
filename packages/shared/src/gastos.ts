/** REQ-011 · Gastos y presupuestos: catálogos y reglas puras compartidas por API y web (sin dinero: el importe se calcula en el API con Decimal). */

export const ESTADOS_PRESUPUESTO = ['BORRADOR', 'APROBADO', 'CERRADO'] as const;
export type EstadoPresupuesto = (typeof ESTADOS_PRESUPUESTO)[number];

export const ESTADOS_SOLICITUD_GASTO = ['BORRADOR', 'PENDIENTE', 'APROBADO', 'RECHAZADO', 'PARCIALMENTE_EJECUTADO', 'EJECUTADO', 'CANCELADO'] as const;
export type EstadoSolicitudGasto = (typeof ESTADOS_SOLICITUD_GASTO)[number];

export const TIPOS_MODIFICACION = ['ADICION', 'REDUCCION', 'TRASLADO'] as const;
export type TipoModificacion = (typeof TIPOS_MODIFICACION)[number];

export const ESTADOS_MODIFICACION = ['PENDIENTE', 'APROBADA', 'RECHAZADA'] as const;
export type EstadoModificacion = (typeof ESTADOS_MODIFICACION)[number];

export const TIPOS_MOVIMIENTO_GASTO = ['COMPROMISO', 'EJECUCION', 'REVERSO_EJECUCION', 'LIBERACION'] as const;
export type TipoMovimientoGasto = (typeof TIPOS_MOVIMIENTO_GASTO)[number];

export const TRATAMIENTOS_CIERRE = ['LIBERAR'] as const;
export type TratamientoCierre = (typeof TRATAMIENTOS_CIERRE)[number];

/** Propuesta de la especificación (§12); cada copropiedad debe validarla. */
export const UMBRALES_ALERTA_PRESUPUESTAL = { alerta: 80, critico: 95 } as const;

const FLUJO: Record<EstadoSolicitudGasto, readonly EstadoSolicitudGasto[]> = {
  BORRADOR: ['PENDIENTE', 'CANCELADO'],
  PENDIENTE: ['APROBADO', 'RECHAZADO', 'CANCELADO'],
  APROBADO: ['PARCIALMENTE_EJECUTADO', 'EJECUTADO', 'CANCELADO'],
  PARCIALMENTE_EJECUTADO: ['PARCIALMENTE_EJECUTADO', 'EJECUTADO', 'CANCELADO'],
  RECHAZADO: [],
  EJECUTADO: [],
  CANCELADO: [],
};

export function evaluarTransicionSolicitudGasto(desde: EstadoSolicitudGasto, hacia: EstadoSolicitudGasto): { ok: boolean; mensaje?: string } {
  if (FLUJO[desde].includes(hacia)) return { ok: true };
  return { ok: false, mensaje: `No se puede pasar de ${desde} a ${hacia}.` };
}

/** Estado tras registrar una ejecución o un reverso, según lo que quede pendiente y lo ejecutado neto. */
export function estadoTrasEjecucion(x: { hayPendiente: boolean; hayEjecutado: boolean }): EstadoSolicitudGasto {
  if (!x.hayEjecutado) return 'APROBADO';
  return x.hayPendiente ? 'PARCIALMENTE_EJECUTADO' : 'EJECUTADO';
}

export type NivelAutorizacionGasto = { id: string; orden: number; montoDesde: number; rubroId: string | null; rol: string };

/** Niveles que deben aprobar: los generales y los del rubro cuyo monto mínimo se alcanza, por orden. */
export function nivelesRequeridos<T extends NivelAutorizacionGasto>(niveles: readonly T[], monto: number, rubroId: string): T[] {
  return niveles
    .filter((n) => (n.rubroId === null || n.rubroId === rubroId) && n.montoDesde <= monto)
    .sort((a, b) => a.orden - b.orden);
}

export type NivelAlertaPresupuestal = 'NORMAL' | 'ALERTA' | 'CRITICO' | 'AGOTADO';

export function nivelAlertaPresupuestal(porcentajeUsado: number): NivelAlertaPresupuestal {
  if (porcentajeUsado >= 100) return 'AGOTADO';
  if (porcentajeUsado >= UMBRALES_ALERTA_PRESUPUESTAL.critico) return 'CRITICO';
  if (porcentajeUsado >= UMBRALES_ALERTA_PRESUPUESTAL.alerta) return 'ALERTA';
  return 'NORMAL';
}
