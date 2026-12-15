import { useState } from 'react';

type Valor = string | number | null | undefined;
type Sentido = 'asc' | 'desc';
export type Orden = { columna: string; sentido: Sentido } | null;

/** «101-2» va antes que «101-10»; no distingue mayúsculas ni tildes. */
const comparador = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const vacio = (v: Valor) => v === null || v === undefined || v === '';

/** Ordena en el navegador por la columna elegida. Los datos sin valor quedan siempre al final. */
export function useOrden<T>(datos: T[], columnas: Record<string, (fila: T) => Valor>) {
  const [orden, setOrden] = useState<Orden>(null);
  const valorDe = orden ? columnas[orden.columna] : undefined;
  const filas = orden && valorDe
    ? [...datos].sort((a, b) => {
        const x = valorDe(a);
        const y = valorDe(b);
        if (vacio(x) || vacio(y)) return Number(vacio(x)) - Number(vacio(y));
        const r = typeof x === 'number' && typeof y === 'number' ? x - y : comparador.compare(String(x), String(y));
        return orden.sentido === 'asc' ? r : -r;
      })
    : datos;
  const alternar = (columna: string) =>
    setOrden((previo) => ({ columna, sentido: previo?.columna === columna && previo.sentido === 'asc' ? 'desc' : 'asc' }));
  return { filas, orden, alternar };
}
