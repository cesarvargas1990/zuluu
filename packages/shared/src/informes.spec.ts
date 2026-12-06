import { describe, expect, it } from 'vitest';
import { cumplimientoPorcentaje, ejecucionPorcentaje, evaluarTransicionInforme, periodoEquivalente, validarPeriodo, variacion } from './informes';

describe('período (RN-01)', () => {
  it('rechaza inicio posterior al fin, fechas mal formadas y corte anterior al fin', () => {
    expect(validarPeriodo({ inicio: '2026-02-01', fin: '2026-01-31', corte: '2026-02-01' }).ok).toBe(false);
    expect(validarPeriodo({ inicio: '2026-13-01', fin: '2026-12-31', corte: '2026-12-31' }).ok).toBe(false);
    expect(validarPeriodo({ inicio: '2026-01-01', fin: '2026-01-31', corte: '2026-01-15' }).ok).toBe(false);
    expect(validarPeriodo({ inicio: '2026-01-01', fin: '2026-01-31', corte: '2026-01-31' }).ok).toBe(true);
  });
});

describe('indicadores (RN-03, RN-05)', () => {
  it('ejecución = ejecutado / vigente × 100; denominador cero: no aplica (null, no cero)', () => {
    expect(ejecucionPorcentaje('250', '1000')).toBe(25);
    expect(ejecucionPorcentaje('0', '0')).toBeNull();
    expect(ejecucionPorcentaje('10', '0')).toBeNull();
  });
  it('cumplimiento = a tiempo / con vencimiento × 100', () => {
    expect(cumplimientoPorcentaje(3, 4)).toBe(75);
    expect(cumplimientoPorcentaje(0, 0)).toBeNull();
  });
  it('variación frente al período anterior; sin dato o base cero no se inventa', () => {
    expect(variacion(120, 100)).toBe(20);
    expect(variacion(80, 100)).toBe(-20);
    expect(variacion(5, 0)).toBeNull();
    expect(variacion(5, null)).toBeNull();
    expect(variacion(null, 5)).toBeNull();
  });
});

describe('período equivalente', () => {
  it('mes completo → mes anterior completo; rango en días → mismo largo inmediatamente anterior', () => {
    expect(periodoEquivalente('2026-03-01', '2026-03-31')).toEqual({ inicio: '2026-02-01', fin: '2026-02-28' });
    expect(periodoEquivalente('2026-01-01', '2026-01-31')).toEqual({ inicio: '2025-12-01', fin: '2025-12-31' });
    expect(periodoEquivalente('2026-01-01', '2026-03-31')).toEqual({ inicio: '2025-10-01', fin: '2025-12-31' });
    expect(periodoEquivalente('2026-03-10', '2026-03-19')).toEqual({ inicio: '2026-02-28', fin: '2026-03-09' });
  });
});

describe('estados del informe (RN-04)', () => {
  it('flujo borrador → revisión → aprobado → publicado → archivado', () => {
    expect(evaluarTransicionInforme('BORRADOR', 'EN_REVISION').ok).toBe(true);
    expect(evaluarTransicionInforme('EN_REVISION', 'BORRADOR').ok).toBe(true);
    expect(evaluarTransicionInforme('EN_REVISION', 'APROBADO').ok).toBe(true);
    expect(evaluarTransicionInforme('APROBADO', 'PUBLICADO').ok).toBe(true);
    expect(evaluarTransicionInforme('PUBLICADO', 'ARCHIVADO').ok).toBe(true);
  });
  it('no publica sin aprobar ni vuelve atrás una versión publicada', () => {
    expect(evaluarTransicionInforme('BORRADOR', 'PUBLICADO')).toEqual({ ok: false, mensaje: 'Aprobación requerida' });
    expect(evaluarTransicionInforme('EN_REVISION', 'PUBLICADO').ok).toBe(false);
    expect(evaluarTransicionInforme('PUBLICADO', 'BORRADOR').ok).toBe(false);
    expect(evaluarTransicionInforme('ARCHIVADO', 'BORRADOR').ok).toBe(false);
  });
});
