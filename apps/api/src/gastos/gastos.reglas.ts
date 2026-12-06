import { Prisma } from '@prisma/client';

/** REQ-011 · Reglas de dinero. Todo con Decimal; los saldos nunca se guardan, se calculan. */
const D = (v: Prisma.Decimal.Value = 0) => new Prisma.Decimal(v);
export const CERO = D(0);

export type Sumas = {
  inicial: Prisma.Decimal;
  adiciones: Prisma.Decimal;
  reducciones: Prisma.Decimal;
  trasladosEntrada: Prisma.Decimal;
  trasladosSalida: Prisma.Decimal;
  compromiso: Prisma.Decimal;
  ejecucion: Prisma.Decimal;
  reversoEjecucion: Prisma.Decimal;
  liberacion: Prisma.Decimal;
};

export type Saldos = {
  inicial: Prisma.Decimal;
  vigente: Prisma.Decimal;
  /** Compromiso aún no ejecutado ni liberado. */
  pendiente: Prisma.Decimal;
  /** Ejecución neta de reversos. */
  ejecutado: Prisma.Decimal;
  disponible: Prisma.Decimal;
};

export const sumasVacias = (): Sumas => ({
  inicial: CERO, adiciones: CERO, reducciones: CERO, trasladosEntrada: CERO, trasladosSalida: CERO,
  compromiso: CERO, ejecucion: CERO, reversoEjecucion: CERO, liberacion: CERO,
});

/** RN-02 y RN-03: vigente = inicial + adiciones − reducciones + traslados netos; disponible = vigente − pendiente − ejecutado. */
export function calcularSaldos(s: Sumas): Saldos {
  const vigente = s.inicial.plus(s.adiciones).minus(s.reducciones).plus(s.trasladosEntrada).minus(s.trasladosSalida);
  const pendiente = s.compromiso.minus(s.ejecucion).plus(s.reversoEjecucion).minus(s.liberacion);
  const ejecutado = s.ejecucion.minus(s.reversoEjecucion);
  return { inicial: s.inicial, vigente, pendiente, ejecutado, disponible: vigente.minus(pendiente).minus(ejecutado) };
}

export const sumarSaldos = (a: Saldos, b: Saldos): Saldos => ({
  inicial: a.inicial.plus(b.inicial), vigente: a.vigente.plus(b.vigente), pendiente: a.pendiente.plus(b.pendiente),
  ejecutado: a.ejecutado.plus(b.ejecutado), disponible: a.disponible.plus(b.disponible),
});

export const saldosVacios = (): Saldos => calcularSaldos(sumasVacias());

export type NodoRubro = { id: string; padreId: string | null };

/** RN-01: solo las hojas tienen valores propios; los padres consolidan la suma de sus descendientes sin duplicar. */
export function consolidarRubros(rubros: readonly NodoRubro[], hojas: ReadonlyMap<string, Saldos>): Map<string, Saldos> {
  const hijos = new Map<string, string[]>();
  for (const r of rubros) if (r.padreId) hijos.set(r.padreId, [...(hijos.get(r.padreId) ?? []), r.id]);
  const salida = new Map<string, Saldos>();
  const visitar = (id: string): Saldos => {
    const cache = salida.get(id);
    if (cache) return cache;
    const h = hijos.get(id);
    const v = h?.length ? h.map(visitar).reduce(sumarSaldos, saldosVacios()) : (hojas.get(id) ?? saldosVacios());
    salida.set(id, v);
    return v;
  };
  for (const r of rubros) visitar(r.id);
  return salida;
}

/** Porcentaje (0–100+) de lo usado (pendiente + ejecutado) sobre el vigente; sin vigente → 0. */
export function porcentajeUsado(s: Saldos): number {
  if (s.vigente.lte(0)) return 0;
  return s.pendiente.plus(s.ejecutado).div(s.vigente).times(100).toDecimalPlaces(2).toNumber();
}
