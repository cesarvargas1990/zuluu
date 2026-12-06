/** REQ-015 · Reglas puras de informes: período, indicadores, comparativos y estados. */

export const TIPOS_INFORME = ['ADMINISTRATIVO', 'FINANCIERO', 'OPERATIVO'] as const;
export type TipoInforme = (typeof TIPOS_INFORME)[number];

export const ESTADOS_INFORME = ['BORRADOR', 'EN_REVISION', 'APROBADO', 'PUBLICADO', 'ARCHIVADO'] as const;
export type EstadoInforme = (typeof ESTADOS_INFORME)[number];

/** Secciones disponibles por tipo: cada una consulta un módulo de origen. */
export const SECCIONES_INFORME: Record<TipoInforme, readonly string[]> = {
  ADMINISTRATIVO: ['pqrs', 'contratos', 'juridico', 'tareas', 'documentos'],
  FINANCIERO: ['ingresos', 'cartera', 'gastos', 'presupuesto'],
  OPERATIVO: ['mantenimiento', 'tareas'],
};

export const FRECUENCIAS_INFORME = ['SEMANAL', 'MENSUAL', 'TRIMESTRAL', 'ANUAL'] as const;
export type FrecuenciaInforme = (typeof FRECUENCIAS_INFORME)[number];

export type EstadoFuente = 'DISPONIBLE' | 'SIN_DATOS' | 'NO_DISPONIBLE';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const aUtc = (f: string) => Date.parse(`${f}T00:00:00Z`);
const aFecha = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const valida = (f: string) => FECHA.test(f) && !Number.isNaN(aUtc(f)) && aFecha(aUtc(f)) === f;
const DIA = 86_400_000;

/** RN-01: inicio no posterior al fin y corte no anterior al fin. */
export function validarPeriodo(x: { inicio: string; fin: string; corte: string }): { ok: boolean; mensaje?: string } {
  if (![x.inicio, x.fin, x.corte].every(valida)) return { ok: false, mensaje: 'Período inválido' };
  if (x.inicio > x.fin) return { ok: false, mensaje: 'Período inválido' };
  if (x.corte < x.fin) return { ok: false, mensaje: 'Período inválido' };
  return { ok: true };
}

const num = (v: string | number) => Number(v);

/** RN-03: ejecución = ejecutado / presupuesto vigente × 100. Denominador cero o negativo: no aplica (null). */
export function ejecucionPorcentaje(ejecutado: string | number, vigente: string | number): number | null {
  const d = num(vigente);
  if (!(d > 0)) return null;
  return Math.round((num(ejecutado) / d) * 1000) / 10;
}

/** RN-03: cumplimiento = actividades completadas dentro del plazo / actividades con vencimiento en el período × 100. */
export function cumplimientoPorcentaje(aTiempo: number, conVencimiento: number): number | null {
  if (!(conVencimiento > 0)) return null;
  return Math.round((aTiempo / conVencimiento) * 1000) / 10;
}

/** RN-05: variación porcentual frente al período equivalente; sin dato o base cero no se inventa. */
export function variacion(actual: number | null, anterior: number | null): number | null {
  if (actual === null || anterior === null || anterior === 0) return null;
  return Math.round(((actual - anterior) / Math.abs(anterior)) * 1000) / 10;
}

const ultimoDia = (anio: number, mes: number) => new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();

/** Período equivalente: meses calendario completos retroceden el mismo número de meses; otro rango, el mismo largo inmediatamente anterior. */
export function periodoEquivalente(inicio: string, fin: string): { inicio: string; fin: string } {
  const [a, m, d] = inicio.split('-').map(Number) as [number, number, number];
  const [fa, fm, fd] = fin.split('-').map(Number) as [number, number, number];
  const meses = (fa - a) * 12 + (fm - m) + 1;
  if (d === 1 && fd === ultimoDia(fa, fm - 1) && meses >= 1) {
    const idx = a * 12 + (m - 1) - meses;
    const na = Math.floor(idx / 12);
    const nm = idx % 12;
    return { inicio: aFecha(Date.UTC(na, nm, 1)), fin: aFecha(Date.UTC(na, nm + meses, 0)) };
  }
  const largo = Math.round((aUtc(fin) - aUtc(inicio)) / DIA) + 1;
  return { inicio: aFecha(aUtc(inicio) - largo * DIA), fin: aFecha(aUtc(inicio) - DIA) };
}

const TRANSICIONES: Record<EstadoInforme, readonly EstadoInforme[]> = {
  BORRADOR: ['EN_REVISION'],
  EN_REVISION: ['BORRADOR', 'APROBADO'],
  APROBADO: ['PUBLICADO', 'BORRADOR'],
  PUBLICADO: ['ARCHIVADO'],
  ARCHIVADO: [],
};

/** RN-04: no se publica sin aprobación; una versión publicada es inmutable (solo se archiva). */
export function evaluarTransicionInforme(desde: EstadoInforme, hacia: EstadoInforme): { ok: boolean; mensaje?: string } {
  if (hacia === 'PUBLICADO' && desde !== 'APROBADO') return { ok: false, mensaje: 'Aprobación requerida' };
  if (TRANSICIONES[desde].includes(hacia)) return { ok: true };
  return { ok: false, mensaje: `No se puede pasar de ${desde} a ${hacia}.` };
}
