/** REQ-010 · Contratos de proveedores: catálogos y reglas puras compartidas por API y web. */

export const ESTADOS_CONTRATO = ['BORRADOR', 'VIGENTE', 'SUSPENDIDO', 'TERMINADO', 'ARCHIVADO'] as const;
export type EstadoContrato = (typeof ESTADOS_CONTRATO)[number];
/** El estado «vencido» no se guarda: se deriva de la fecha final. */
export type EstadoContratoEfectivo = EstadoContrato | 'VENCIDO';

export const PARTES_OBLIGACION = ['PROVEEDOR', 'COPROPIEDAD'] as const;
export type ParteObligacion = (typeof PARTES_OBLIGACION)[number];

export const FRECUENCIAS_OBLIGACION = ['UNICA', 'MENSUAL', 'TRIMESTRAL', 'ANUAL'] as const;
export type FrecuenciaObligacion = (typeof FRECUENCIAS_OBLIGACION)[number];

export const ESTADOS_OCURRENCIA = ['PENDIENTE', 'EVIDENCIADA', 'CUMPLIDA'] as const;
export type EstadoOcurrencia = (typeof ESTADOS_OCURRENCIA)[number];

export const TIPOS_NOVEDAD_CONTRATO = ['NOVEDAD', 'INCUMPLIMIENTO', 'OTROSI', 'SUSPENSION', 'REANUDACION', 'TERMINACION', 'ARCHIVO'] as const;
export type TipoNovedadContrato = (typeof TIPOS_NOVEDAD_CONTRATO)[number];

export const TIPOS_GARANTIA = ['POLIZA', 'GARANTIA'] as const;
export type TipoGarantia = (typeof TIPOS_GARANTIA)[number];

export const CATEGORIAS_DOCUMENTO_CONTRATO = ['Contrato firmado', 'Póliza', 'Garantía', 'Acta', 'Factura', 'Evidencia', 'Otro'] as const;
/** Categoría que exige la activación (RN-02). */
export const CATEGORIA_CONTRATO_FIRMADO = 'Contrato firmado';

/** Propuesta de la especificación (RN-03); cada copropiedad debe validarla. */
export const ANTICIPACIONES_PROPUESTAS: readonly number[] = [60, 30, 15, 7];

const FLUJO: Record<EstadoContrato, readonly EstadoContrato[]> = {
  BORRADOR: ['VIGENTE', 'ARCHIVADO'],
  VIGENTE: ['SUSPENDIDO', 'TERMINADO'],
  SUSPENDIDO: ['VIGENTE', 'TERMINADO'],
  TERMINADO: ['ARCHIVADO'],
  ARCHIVADO: [],
};
export const evaluarTransicionContrato = (desde: EstadoContrato, hacia: EstadoContrato) => FLUJO[desde].includes(hacia);

const aDias = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Date.UTC(a, m - 1, d) / 86_400_000;
};
const aIso = (dias: number) => new Date(dias * 86_400_000).toISOString().slice(0, 10);

/** Suma meses conservando el día; si no existe en el mes destino, usa el último día. */
export function sumarMeses(fecha: string, n: number): string {
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number];
  const total = a * 12 + (m - 1) + n;
  const anio = Math.floor(total / 12);
  const mes = total % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return aIso(Date.UTC(anio, mes, Math.min(d, ultimo)) / 86_400_000);
}

const MESES: Record<FrecuenciaObligacion, number> = { UNICA: 0, MENSUAL: 1, TRIMESTRAL: 3, ANUAL: 12 };

/** Fechas límite de cada ocurrencia (desde `inicio` hasta `fin`, ambas inclusive), con tope de seguridad. */
export function generarFechasOcurrencia(frecuencia: FrecuenciaObligacion, inicio: string, fin: string, tope = 120): string[] {
  if (aDias(inicio) > aDias(fin)) return [];
  if (frecuencia === 'UNICA') return [inicio];
  const salida: string[] = [];
  for (let i = 0; salida.length < tope; i++) {
    const f = sumarMeses(inicio, i * MESES[frecuencia]);
    if (aDias(f) > aDias(fin)) break;
    salida.push(f);
  }
  return salida;
}

export type VencimientoContrato = 'SIN_FECHA' | 'VENCIDO' | 'PROXIMO' | 'EN_PLAZO';

/** `hoy` de la zona Bogotá. PRÓXIMO: faltan `ventanaDias` o menos (por defecto 30). */
export function clasificarVencimientoContrato(fecha: string | null | undefined, hoy: string, ventanaDias = 30): VencimientoContrato {
  if (!fecha) return 'SIN_FECHA';
  const restantes = aDias(fecha) - aDias(hoy);
  if (restantes < 0) return 'VENCIDO';
  return restantes <= ventanaDias ? 'PROXIMO' : 'EN_PLAZO';
}

export const estadoEfectivoContrato = (estado: EstadoContrato, fechaFin: string, hoy: string): EstadoContratoEfectivo =>
  estado === 'VIGENTE' && aDias(fechaFin) < aDias(hoy) ? 'VENCIDO' : estado;

/** Fechas en que debe avisarse, de la más lejana a la más cercana, sin repetir anticipaciones. */
export function fechasAlerta(fechaObjetivo: string, anticipaciones: readonly number[]) {
  return [...new Set(anticipaciones)].sort((x, y) => y - x).map((diasAntes) => ({ diasAntes, fecha: aIso(aDias(fechaObjetivo) - diasAntes) }));
}
