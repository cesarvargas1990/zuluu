import type { ReactNode } from 'react';
import type { Orden } from './useOrden';

/** Encabezado de columna que ordena al pulsarlo. */
export function ThOrden({ columna, orden, alternar, className, children }: { columna: string; orden: Orden; alternar: (c: string) => void; className?: string; children: ReactNode }) {
  const sentido = orden?.columna === columna ? orden.sentido : null;
  return (
    <th scope="col" className={className} aria-sort={sentido === 'asc' ? 'ascending' : sentido === 'desc' ? 'descending' : undefined}>
      <button type="button" className="btn btn-link p-0 text-reset text-decoration-none fw-bold text-nowrap" style={{ font: 'inherit', textTransform: 'inherit', letterSpacing: 'inherit' }} onClick={() => alternar(columna)}>
        {children}
        <i className={`bi ms-1 ${sentido === 'asc' ? 'bi-sort-up' : sentido === 'desc' ? 'bi-sort-down' : 'bi-arrow-down-up opacity-50'}`} aria-hidden="true" />
      </button>
    </th>
  );
}
