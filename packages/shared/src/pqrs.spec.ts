import { describe, expect, it } from 'vitest';
import { clasificarVencimientoPqrs, codigoPqrs, evaluarTransicionPqrs, sumarDiasHabiles } from './pqrs';

describe('pqrs', () => {
  it('formatea el consecutivo', () => expect(codigoPqrs(7)).toBe('PQRS-0007'));

  it('suma días hábiles saltando fines de semana y festivos', () => {
    // viernes 2026-12-04 + 1 hábil = lunes 2026-12-07
    expect(sumarDiasHabiles('2026-12-04', 1, [])).toBe('2026-12-07');
    expect(sumarDiasHabiles('2026-12-04', 1, ['2026-12-07'])).toBe('2026-12-08');
    expect(sumarDiasHabiles('2026-12-07', 0, [])).toBe('2026-12-07');
    expect(sumarDiasHabiles('2026-12-07', 5, [])).toBe('2026-12-14');
  });

  it('clasifica el vencimiento', () => {
    expect(clasificarVencimientoPqrs(null, '2026-12-05', 'RADICADA')).toBe('SIN_PLAZO');
    expect(clasificarVencimientoPqrs('2026-12-04', '2026-12-05', 'EN_GESTION')).toBe('VENCIDO');
    expect(clasificarVencimientoPqrs('2026-12-07', '2026-12-05', 'EN_GESTION')).toBe('PROXIMO');
    expect(clasificarVencimientoPqrs('2026-12-30', '2026-12-05', 'EN_GESTION')).toBe('EN_PLAZO');
    expect(clasificarVencimientoPqrs('2026-12-01', '2026-12-05', 'CERRADA')).toBe('EN_PLAZO');
  });

  it('valida transiciones', () => {
    expect(evaluarTransicionPqrs('RADICADA', 'EN_GESTION')).toBe(true);
    expect(evaluarTransicionPqrs('EN_GESTION', 'RESPONDIDA')).toBe(true);
    expect(evaluarTransicionPqrs('RESPONDIDA', 'CERRADA')).toBe(true);
    expect(evaluarTransicionPqrs('RADICADA', 'CERRADA')).toBe(false);
    expect(evaluarTransicionPqrs('CERRADA', 'EN_GESTION')).toBe(false);
    expect(evaluarTransicionPqrs('RADICADA', 'ANULADA')).toBe(true);
  });
});
