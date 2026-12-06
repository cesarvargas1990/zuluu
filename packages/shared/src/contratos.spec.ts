import { describe, expect, it } from 'vitest';
import {
  ANTICIPACIONES_PROPUESTAS, clasificarVencimientoContrato, estadoEfectivoContrato, evaluarTransicionContrato,
  fechasAlerta, generarFechasOcurrencia, sumarMeses,
} from './contratos';

describe('contratos', () => {
  it('suma meses sin desbordar el fin de mes', () => {
    expect(sumarMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(sumarMeses('2026-11-15', 3)).toBe('2027-02-15');
    expect(sumarMeses('2028-01-31', 1)).toBe('2028-02-29');
  });

  it('genera ocurrencias sin pasar de la fecha final y con tope', () => {
    expect(generarFechasOcurrencia('UNICA', '2026-03-10', '2026-12-31')).toEqual(['2026-03-10']);
    expect(generarFechasOcurrencia('MENSUAL', '2026-01-31', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(generarFechasOcurrencia('TRIMESTRAL', '2026-01-15', '2026-12-31')).toEqual(['2026-01-15', '2026-04-15', '2026-07-15', '2026-10-15']);
    expect(generarFechasOcurrencia('ANUAL', '2026-06-01', '2026-05-31')).toEqual([]);
    expect(generarFechasOcurrencia('MENSUAL', '2026-01-01', '2100-01-01', 12)).toHaveLength(12);
  });

  it('clasifica el vencimiento', () => {
    expect(clasificarVencimientoContrato(null, '2026-12-05')).toBe('SIN_FECHA');
    expect(clasificarVencimientoContrato('2026-12-04', '2026-12-05')).toBe('VENCIDO');
    expect(clasificarVencimientoContrato('2026-12-05', '2026-12-05')).toBe('PROXIMO');
    expect(clasificarVencimientoContrato('2027-01-04', '2026-12-05')).toBe('PROXIMO');
    expect(clasificarVencimientoContrato('2027-01-05', '2026-12-05')).toBe('EN_PLAZO');
  });

  it('un contrato vigente con fecha final pasada se muestra vencido', () => {
    expect(estadoEfectivoContrato('VIGENTE', '2026-12-04', '2026-12-05')).toBe('VENCIDO');
    expect(estadoEfectivoContrato('VIGENTE', '2026-12-05', '2026-12-05')).toBe('VIGENTE');
    expect(estadoEfectivoContrato('TERMINADO', '2020-01-01', '2026-12-05')).toBe('TERMINADO');
  });

  it('valida transiciones', () => {
    expect(evaluarTransicionContrato('BORRADOR', 'VIGENTE')).toBe(true);
    expect(evaluarTransicionContrato('VIGENTE', 'SUSPENDIDO')).toBe(true);
    expect(evaluarTransicionContrato('SUSPENDIDO', 'VIGENTE')).toBe(true);
    expect(evaluarTransicionContrato('VIGENTE', 'TERMINADO')).toBe(true);
    expect(evaluarTransicionContrato('TERMINADO', 'ARCHIVADO')).toBe(true);
    expect(evaluarTransicionContrato('BORRADOR', 'TERMINADO')).toBe(false);
    expect(evaluarTransicionContrato('ARCHIVADO', 'VIGENTE')).toBe(false);
    expect(evaluarTransicionContrato('TERMINADO', 'VIGENTE')).toBe(false);
  });

  it('calcula las fechas de alerta por anticipación, ordenadas y sin repetir', () => {
    expect(ANTICIPACIONES_PROPUESTAS).toEqual([60, 30, 15, 7]);
    expect(fechasAlerta('2026-12-31', [7, 30, 30])).toEqual([
      { diasAntes: 30, fecha: '2026-12-01' },
      { diasAntes: 7, fecha: '2026-12-24' },
    ]);
  });
});
