import { describe, expect, it } from 'vitest';
import { consultaEventos, diferenciasAuditoria } from './auditoria';

describe('consultaEventos', () => {
  it('arma la query en orden fijo y omite vacíos', () => {
    expect(
      consultaEventos({
        modulo: 'CARTERA',
        criticidad: 'ALTO',
        desde: '2026-12-01',
        hasta: '2026-12-10',
        buscar: 'pago',
        usuarioId: undefined,
        tipoOperacion: undefined,
      }),
    ).toBe('?modulo=CARTERA&criticidad=ALTO&desde=2026-12-01&hasta=2026-12-10&buscar=pago');
  });

  it('sin filtros devuelve cadena vacía y codifica el texto', () => {
    expect(consultaEventos({})).toBe('');
    expect(consultaEventos({ buscar: 'a&b ñ' })).toBe('?buscar=a%26b+%C3%B1');
  });
});

describe('diferenciasAuditoria', () => {
  it('lista solo campos cambiados, agregados y quitados, con rutas anidadas', () => {
    const r = diferenciasAuditoria(
      { estado: 'PENDIENTE', valor: 10, datos: { nota: 'a' }, igual: 1 },
      { estado: 'VERIFICADO', valor: 10, datos: { nota: 'b', extra: true }, igual: 1 },
    );
    expect(r.map((d) => [d.campo, d.antes, d.despues, d.cambio])).toEqual([
      ['datos.extra', undefined, true, 'agregado'],
      ['datos.nota', 'a', 'b', 'modificado'],
      ['estado', 'PENDIENTE', 'VERIFICADO', 'modificado'],
    ]);
  });

  it('sin antes (creación) todo es agregado; sin despues todo es quitado; sin ambos nada', () => {
    expect(diferenciasAuditoria(null, { a: 1 })).toEqual([
      { campo: 'a', antes: undefined, despues: 1, cambio: 'agregado' },
    ]);
    expect(diferenciasAuditoria({ a: 1 }, null)[0]?.cambio).toBe('quitado');
    expect(diferenciasAuditoria(null, null)).toEqual([]);
  });
});
