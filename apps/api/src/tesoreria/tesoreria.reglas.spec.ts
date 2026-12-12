import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  ErrorTesoreria, cuadreExtracto, huellaMovimiento, parsearFecha, parsearFilasExtracto, parsearValorConSigno, periodoDe, rangoPeriodo, sugerirCruce, transicionConciliacion,
} from './tesoreria.reglas';

const D = (v: string | number) => new Prisma.Decimal(v);

describe('parsearFecha', () => {
  it('acepta ISO, dd/mm/aaaa, Date y serial de Excel', () => {
    expect(parsearFecha('2026-03-05')?.toISOString().slice(0, 10)).toBe('2026-03-05');
    expect(parsearFecha('05/03/2026')?.toISOString().slice(0, 10)).toBe('2026-03-05');
    expect(parsearFecha(new Date('2026-03-05T00:00:00Z'))?.toISOString().slice(0, 10)).toBe('2026-03-05');
    expect(parsearFecha(46086)?.toISOString().slice(0, 10)).toBe('2026-03-05');
  });
  it('rechaza fechas imposibles o vacías', () => {
    expect(parsearFecha('31/02/2026')).toBeNull();
    expect(parsearFecha('')).toBeNull();
    expect(parsearFecha('ayer')).toBeNull();
  });
});

describe('parsearValorConSigno', () => {
  it('entiende el formato colombiano y el signo', () => {
    expect(parsearValorConSigno('580.000')?.toString()).toBe('580000');
    expect(parsearValorConSigno('-1.250.000,50')?.toString()).toBe('-1250000.5');
    expect(parsearValorConSigno('(300.000)')?.toString()).toBe('-300000');
    expect(parsearValorConSigno(-45.5)?.toString()).toBe('-45.5');
  });
  it('rechaza texto no numérico', () => {
    expect(parsearValorConSigno('abc')).toBeNull();
  });
});

describe('parsearFilasExtracto', () => {
  it('lee débito y crédito y reporta filas con error sin inventar valores', () => {
    const r = parsearFilasExtracto([
      { Fecha: '05/03/2026', 'Descripción': 'Consignación', Referencia: 'A1', 'Crédito': '580.000', 'Débito': '' },
      { Fecha: '06/03/2026', 'Descripción': 'Pago proveedor', 'Débito': '200.000' },
      { Fecha: 'xx', 'Descripción': 'mala', 'Crédito': '10' },
      { Fecha: '07/03/2026', 'Descripción': 'sin valor' },
    ]);
    expect(r.filas.map((f) => f.valor.toString())).toEqual(['580000', '-200000']);
    expect(r.errores.map((e) => e.fila)).toEqual([4, 5]);
  });
  it('lee una columna de valor con signo', () => {
    const r = parsearFilasExtracto([{ fecha: '2026-03-05', detalle: 'ND', valor: '-15.000' }]);
    expect(r.filas[0]?.valor.toString()).toBe('-15000');
  });
  it('falla si faltan las columnas obligatorias', () => {
    expect(() => parsearFilasExtracto([{ algo: 1 }])).toThrow(ErrorTesoreria);
  });
});

describe('huellaMovimiento', () => {
  const base = { cuentaId: 'c1', fecha: '2026-03-05', valor: D(100), descripcion: ' Abono  ', referencia: 'r1' };
  it('es estable y distingue filas idénticas por ordinal', () => {
    expect(huellaMovimiento(base, 0)).toBe(huellaMovimiento({ ...base, descripcion: 'abono' }, 0));
    expect(huellaMovimiento(base, 0)).not.toBe(huellaMovimiento(base, 1));
  });
});

describe('cuadreExtracto', () => {
  it('compara saldo inicial + movimientos contra saldo final', () => {
    expect(cuadreExtracto(D(1000), D(1300), [D(500), D(-200)]).cuadra).toBe(true);
    const r = cuadreExtracto(D(1000), D(1300), [D(500)]);
    expect(r.cuadra).toBe(false);
    expect(r.diferencia.toString()).toBe('-200');
  });
});

describe('sugerirCruce', () => {
  const mov = { valor: D(580000), fecha: new Date('2026-03-05'), referencia: 'A1' };
  it('devuelve el único candidato con mismo valor dentro de la ventana', () => {
    const r = sugerirCruce(mov, [{ id: 'r1', valor: D(580000), fecha: new Date('2026-03-04'), referencia: null }, { id: 'r2', valor: D(580000), fecha: new Date('2026-04-20'), referencia: null }]);
    expect(r).toEqual({ id: 'r1' });
  });
  it('no adivina cuando hay varios candidatos, salvo que la referencia desempate', () => {
    const c = [{ id: 'r1', valor: D(580000), fecha: new Date('2026-03-05'), referencia: 'X' }, { id: 'r2', valor: D(580000), fecha: new Date('2026-03-05'), referencia: 'A1' }];
    expect(sugerirCruce(mov, c)).toEqual({ id: 'r2' });
    expect(sugerirCruce(mov, c.map((x) => ({ ...x, referencia: null })))).toBeNull();
  });
  it('sin candidatos devuelve null', () => {
    expect(sugerirCruce(mov, [])).toBeNull();
  });
});

describe('transicionConciliacion', () => {
  it('sigue BORRADOR → EN_REVISION → APROBADA → CERRADA', () => {
    expect(transicionConciliacion('BORRADOR', 'enviar')).toBe('EN_REVISION');
    expect(transicionConciliacion('EN_REVISION', 'aprobar')).toBe('APROBADA');
    expect(transicionConciliacion('EN_REVISION', 'devolver')).toBe('BORRADOR');
    expect(transicionConciliacion('APROBADA', 'cerrar')).toBe('CERRADA');
    expect(transicionConciliacion('CERRADA', 'reabrir')).toBe('BORRADOR');
  });
  it('rechaza saltos', () => {
    expect(() => transicionConciliacion('BORRADOR', 'cerrar')).toThrow(ErrorTesoreria);
    expect(() => transicionConciliacion('CERRADA', 'enviar')).toThrow(ErrorTesoreria);
  });
});

describe('períodos', () => {
  it('calcula el período y su rango', () => {
    expect(periodoDe(new Date('2026-03-31T00:00:00Z'))).toBe('2026-03');
    const r = rangoPeriodo('2026-02');
    expect(r.desde.toISOString().slice(0, 10)).toBe('2026-02-01');
    expect(r.hasta.toISOString().slice(0, 10)).toBe('2026-02-28');
  });
});
