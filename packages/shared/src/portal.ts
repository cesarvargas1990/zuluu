/** Portal de propietarios (REQ-021): perfiles, capacidades por perfil y reglas puras. */

export const PERFILES_PORTAL = ['PROPIETARIO', 'ARRENDATARIO', 'RESIDENTE'] as const;
export type PerfilPortal = (typeof PERFILES_PORTAL)[number];

export const NOMBRE_PERFIL_PORTAL: Readonly<Record<PerfilPortal, string>> = {
  PROPIETARIO: 'Propietario',
  ARRENDATARIO: 'Arrendatario',
  RESIDENTE: 'Residente',
};

export const CAPACIDADES_PORTAL = [
  'estado_cuenta',
  'reportar_pago',
  'pqrs',
  'reservas',
  'visitantes',
  'comunicados',
] as const;
export type CapacidadPortal = (typeof CAPACIDADES_PORTAL)[number];

/**
 * Qué puede hacer cada perfil sobre SU unidad (supuesto, validar con ZULU, P-POR-2):
 * el propietario hace todo; el arrendatario consulta la cuenta y reporta pagos; el residente solo convive
 * (PQRS, reservas, visitantes y comunicados), sin ver información financiera.
 */
export const CAPACIDADES_POR_PERFIL: Readonly<Record<PerfilPortal, readonly CapacidadPortal[]>> = {
  PROPIETARIO: ['estado_cuenta', 'reportar_pago', 'pqrs', 'reservas', 'visitantes', 'comunicados'],
  ARRENDATARIO: ['estado_cuenta', 'reportar_pago', 'pqrs', 'reservas', 'visitantes', 'comunicados'],
  RESIDENTE: ['pqrs', 'reservas', 'visitantes', 'comunicados'],
};

export const puedeEnPortal = (perfil: PerfilPortal, capacidad: CapacidadPortal): boolean =>
  CAPACIDADES_POR_PERFIL[perfil].includes(capacidad);

export const TIPOS_COMUNICADO = ['CIRCULAR', 'COMUNICADO', 'CONVOCATORIA'] as const;
export type TipoComunicado = (typeof TIPOS_COMUNICADO)[number];

/**
 * Meses para los que se puede subir comprobante: de enero del año en curso al mes actual, más los meses
 * anteriores que todavía tengan cuota con saldo. Nunca meses futuros. Del más reciente al más antiguo.
 */
export function mesesDelPortal(hoy: string, conDeuda: readonly string[] = []): string[] {
  const actual = hoy.slice(0, 7);
  const anio = hoy.slice(0, 4);
  const delAnio = Array.from({ length: Number(hoy.slice(5, 7)) }, (_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`);
  return [...new Set([...delAnio, ...conDeuda.filter((p) => p <= actual)])].sort().reverse();
}
