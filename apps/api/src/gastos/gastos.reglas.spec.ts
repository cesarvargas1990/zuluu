import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { calcularSaldos, consolidarRubros, porcentajeUsado, saldosVacios, sumasVacias } from './gastos.reglas';

const D = (v: number | string) => new Prisma.Decimal(v);

describe('calcularSaldos', () => {
  it('CA-04: vigente 10 M, compromiso 3 M y ejecución parcial 1 M → 2 M pendiente, 1 M ejecutado, 7 M disponible', () => {
    const s = calcularSaldos({ ...sumasVacias(), inicial: D(10_000_000), compromiso: D(3_000_000), ejecucion: D(1_000_000) });
    expect(s.vigente.toString()).toBe('10000000');
    expect(s.pendiente.toString()).toBe('2000000');
    expect(s.ejecutado.toString()).toBe('1000000');
    expect(s.disponible.toString()).toBe('7000000');
  });
  it('RN-02: adiciones, reducciones y traslados netos', () => {
    const s = calcularSaldos({ ...sumasVacias(), inicial: D(100), adiciones: D(50), reducciones: D(20), trasladosEntrada: D(10), trasladosSalida: D(5) });
    expect(s.vigente.toString()).toBe('135');
  });
  it('un reverso devuelve la ejecución al pendiente sin cambiar el disponible', () => {
    const base = { ...sumasVacias(), inicial: D(100), compromiso: D(30), ejecucion: D(10) };
    const antes = calcularSaldos(base);
    const despues = calcularSaldos({ ...base, reversoEjecucion: D(10) });
    expect(despues.ejecutado.toString()).toBe('0');
    expect(despues.pendiente.toString()).toBe('30');
    expect(despues.disponible.toString()).toBe(antes.disponible.toString());
  });
  it('cancelar libera solo lo no ejecutado', () => {
    const s = calcularSaldos({ ...sumasVacias(), inicial: D(100), compromiso: D(30), ejecucion: D(10), liberacion: D(20) });
    expect(s.pendiente.toString()).toBe('0');
    expect(s.ejecutado.toString()).toBe('10');
    expect(s.disponible.toString()).toBe('90');
  });
  it('mantiene exactitud decimal', () => {
    const s = calcularSaldos({ ...sumasVacias(), inicial: D('0.1'), compromiso: D('0.2') });
    expect(s.disponible.toString()).toBe('-0.1');
  });
});

describe('consolidarRubros', () => {
  it('CA-01: el padre suma las hojas una sola vez (también en varios niveles)', () => {
    const hoja = (n: number) => calcularSaldos({ ...sumasVacias(), inicial: D(n) });
    const rubros = [{ id: 'p', padreId: null }, { id: 'q', padreId: 'p' }, { id: 'a', padreId: 'q' }, { id: 'b', padreId: 'q' }, { id: 'c', padreId: 'p' }];
    const r = consolidarRubros(rubros, new Map([['a', hoja(10)], ['b', hoja(20)], ['c', hoja(5)]]));
    expect(r.get('q')!.vigente.toString()).toBe('30');
    expect(r.get('p')!.vigente.toString()).toBe('35');
    expect(r.get('c')!.vigente.toString()).toBe('5');
  });
  it('un rubro hoja sin datos vale cero', () => {
    expect(consolidarRubros([{ id: 'x', padreId: null }], new Map()).get('x')!.vigente.toString()).toBe(saldosVacios().vigente.toString());
  });
});

describe('porcentajeUsado', () => {
  it('usa pendiente + ejecutado sobre el vigente', () => {
    expect(porcentajeUsado(calcularSaldos({ ...sumasVacias(), inicial: D(1000), compromiso: D(300), ejecucion: D(100) }))).toBe(30);
    expect(porcentajeUsado(saldosVacios())).toBe(0);
  });
});
