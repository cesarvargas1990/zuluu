import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';

/** Error de regla de negocio de tesorería (el servicio lo convierte en 409/400). */
export class ErrorTesoreria extends Error {}

const MS_DIA = 86_400_000;
const utc = (a: number, m: number, d: number) => {
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? f : null;
};

/** Fecha (solo día, UTC) desde ISO, dd/mm/aaaa, Date o serial de Excel. */
export function parsearFecha(entrada: unknown): Date | null {
  if (entrada instanceof Date) return Number.isNaN(entrada.getTime()) ? null : utc(entrada.getUTCFullYear(), entrada.getUTCMonth() + 1, entrada.getUTCDate());
  if (typeof entrada === 'number') {
    if (!Number.isFinite(entrada) || entrada < 20_000 || entrada > 80_000) return null;
    const f = new Date(Math.round((Math.floor(entrada) - 25_569) * MS_DIA));
    return utc(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate());
  }
  if (typeof entrada !== 'string') return null;
  const t = entrada.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return utc(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t);
  return m ? utc(Number(m[3]), Number(m[2]), Number(m[1])) : null;
}

/** Dinero con signo en formato colombiano ("-1.250.000,50", "(300.000)"). Null si no es un valor. */
export function parsearValorConSigno(entrada: unknown): Prisma.Decimal | null {
  if (typeof entrada === 'number') {
    if (!Number.isFinite(entrada)) return null;
    const txt = String(Math.abs(entrada));
    if (!/^\d+(\.\d{1,2})?$/.test(txt)) return null;
    const v = new Prisma.Decimal(txt);
    return entrada < 0 ? v.neg() : v;
  }
  if (typeof entrada !== 'string') return null;
  let t = entrada.replace(/[$\s]|COP/gi, '');
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (t.startsWith('-')) { neg = !neg; t = t.slice(1); }
  let n: string;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) n = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d+,\d{1,2}$/.test(t)) n = t.replace(',', '.');
  else if (/^\d+(\.\d{1,2})?$/.test(t)) n = t;
  else return null;
  const v = new Prisma.Decimal(n);
  return neg ? v.neg() : v;
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIAS = {
  fecha: ['fecha', 'fechamovimiento', 'fechatransaccion'],
  descripcion: ['descripcion', 'detalle', 'concepto', 'movimiento'],
  referencia: ['referencia', 'documento', 'numerodocumento', 'nrodocumento'],
  debito: ['debito', 'debitos', 'retiro', 'retiros', 'egreso', 'egresos'],
  credito: ['credito', 'creditos', 'deposito', 'depositos', 'abono', 'abonos', 'ingreso', 'ingresos'],
  valor: ['valor', 'monto', 'importe'],
} as const;

export type FilaExtracto = { fila: number; fecha: Date; descripcion: string; referencia: string | null; valor: Prisma.Decimal };

/** Convierte las filas leídas del Excel/CSV en movimientos con signo (+ crédito, − débito). Nunca rellena valores faltantes. */
export function parsearFilasExtracto(filas: Record<string, unknown>[]): { filas: FilaExtracto[]; errores: { fila: number; motivo: string }[] } {
  if (filas.length === 0) throw new ErrorTesoreria('El archivo no tiene filas.');
  const llaves = Object.keys(filas[0] ?? {});
  const col = (alias: readonly string[]) => llaves.find((k) => alias.includes(norm(k)));
  const cFecha = col(ALIAS.fecha), cDesc = col(ALIAS.descripcion), cRef = col(ALIAS.referencia);
  const cDeb = col(ALIAS.debito), cCre = col(ALIAS.credito), cVal = col(ALIAS.valor);
  if (!cFecha || !cDesc || !(cVal || cDeb || cCre)) {
    throw new ErrorTesoreria('El archivo debe tener las columnas Fecha, Descripción y Valor (o Débito y Crédito).');
  }
  const vacio = (v: unknown) => v === undefined || v === null || String(v).trim() === '';
  const salida: FilaExtracto[] = [];
  const errores: { fila: number; motivo: string }[] = [];
  filas.forEach((f, i) => {
    const fila = i + 2; // la fila 1 es el encabezado
    const fecha = parsearFecha(f[cFecha]);
    if (!fecha) return void errores.push({ fila, motivo: 'Fecha no válida' });
    const descripcion = String(f[cDesc] ?? '').trim().slice(0, 300);
    if (!descripcion) return void errores.push({ fila, motivo: 'Falta la descripción' });
    let valor: Prisma.Decimal | null;
    if (cVal && !vacio(f[cVal])) valor = parsearValorConSigno(f[cVal]);
    else {
      const deb = cDeb && !vacio(f[cDeb]) ? parsearValorConSigno(f[cDeb]) : null;
      const cre = cCre && !vacio(f[cCre]) ? parsearValorConSigno(f[cCre]) : null;
      if (deb && cre) return void errores.push({ fila, motivo: 'Tiene débito y crédito a la vez' });
      valor = deb ? deb.abs().neg() : cre ? cre.abs() : null;
    }
    if (!valor || valor.isZero()) return void errores.push({ fila, motivo: 'Valor no válido' });
    const ref = cRef && !vacio(f[cRef]) ? String(f[cRef]).trim().slice(0, 80) : null;
    salida.push({ fila, fecha, descripcion, referencia: ref, valor });
  });
  return { filas: salida, errores };
}

/** Huella para detectar duplicados; el ordinal distingue filas idénticas legítimas dentro de un mismo archivo. */
export function huellaMovimiento(m: { cuentaId: string; fecha: string; valor: Prisma.Decimal; descripcion: string; referencia: string | null }, ordinal: number): string {
  const base = [m.cuentaId, m.fecha, m.valor.toFixed(2), m.descripcion.trim().replace(/\s+/g, ' ').toLowerCase(), (m.referencia ?? '').trim().toLowerCase(), ordinal].join('|');
  return createHash('sha256').update(base).digest('hex');
}

/** El extracto cuadra si saldo inicial + Σ movimientos = saldo final. */
export function cuadreExtracto(saldoInicial: Prisma.Decimal, saldoFinal: Prisma.Decimal, valores: Prisma.Decimal[]) {
  const calculado = valores.reduce((a, v) => a.plus(v), saldoInicial);
  const diferencia = saldoFinal.minus(calculado);
  return { cuadra: diferencia.isZero(), diferencia, calculado };
}

export type Candidato = { id: string; valor: Prisma.Decimal; fecha: Date; referencia: string | null };
export const VENTANA_DIAS = 5;

/** Cruce automático solo cuando hay un único candidato razonable (mismo valor, fecha cercana); la referencia igual desempata. */
export function sugerirCruce(mov: { valor: Prisma.Decimal; fecha: Date; referencia: string | null }, candidatos: Candidato[]): { id: string } | null {
  const objetivo = mov.valor.abs();
  const cerca = candidatos.filter((c) => c.valor.abs().eq(objetivo) && Math.abs(c.fecha.getTime() - mov.fecha.getTime()) <= VENTANA_DIAS * MS_DIA);
  if (cerca.length === 1 && cerca[0]) return { id: cerca[0].id };
  if (cerca.length > 1 && mov.referencia) {
    const ref = mov.referencia.trim().toLowerCase();
    const iguales = cerca.filter((c) => (c.referencia ?? '').trim().toLowerCase() === ref);
    if (iguales.length === 1 && iguales[0]) return { id: iguales[0].id };
  }
  return null;
}

export type EstadoConciliacion = 'BORRADOR' | 'EN_REVISION' | 'APROBADA' | 'CERRADA';
export type AccionConciliacion = 'enviar' | 'aprobar' | 'devolver' | 'cerrar' | 'reabrir';
const TRANSICIONES: Record<AccionConciliacion, [EstadoConciliacion, EstadoConciliacion]> = {
  enviar: ['BORRADOR', 'EN_REVISION'], aprobar: ['EN_REVISION', 'APROBADA'], devolver: ['EN_REVISION', 'BORRADOR'], cerrar: ['APROBADA', 'CERRADA'], reabrir: ['CERRADA', 'BORRADOR'],
};
export function transicionConciliacion(estado: EstadoConciliacion, accion: AccionConciliacion): EstadoConciliacion {
  const [desde, hasta] = TRANSICIONES[accion];
  if (estado !== desde) throw new ErrorTesoreria(`No se puede ${accion} una conciliación en estado ${estado}.`);
  return hasta;
}

export const periodoDe = (f: Date) => f.toISOString().slice(0, 7);
export function rangoPeriodo(periodo: string) {
  const [a = 0, m = 1] = periodo.split('-').map(Number);
  return { desde: new Date(Date.UTC(a, m - 1, 1)), hasta: new Date(Date.UTC(a, m, 0)) };
}
