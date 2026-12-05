import { describe, expect, it } from 'vitest';
import {
  ESTADOS_EXPEDIENTE_JURIDICO,
  clasificarVencimiento,
  codigoExpedienteJuridico,
  evaluarTransicion,
} from './juridico';

describe('codigoExpedienteJuridico', () => {
  it('rellena a 4 dígitos', () => {
    expect(codigoExpedienteJuridico(1)).toBe('JUR-0001');
    expect(codigoExpedienteJuridico(42)).toBe('JUR-0042');
    expect(codigoExpedienteJuridico(12345)).toBe('JUR-12345');
  });
});

describe('evaluarTransicion', () => {
  const ok = (d: string, h: string) => evaluarTransicion(d as never, h as never);

  it('permite el flujo normal sin aprobación', () => {
    for (const [d, h] of [
      ['ABIERTO', 'EN_GESTION'],
      ['ABIERTO', 'SUSPENDIDO'],
      ['ABIERTO', 'CERRADO'],
      ['EN_GESTION', 'SUSPENDIDO'],
      ['SUSPENDIDO', 'EN_GESTION'],
      ['EN_GESTION', 'CERRADO'],
      ['SUSPENDIDO', 'CERRADO'],
      ['CERRADO', 'ARCHIVADO'],
    ] as const) {
      expect(ok(d, h)).toEqual({ permitida: true, requiereAprobar: false });
    }
  });

  it('la reapertura exige aprobación', () => {
    expect(ok('CERRADO', 'EN_GESTION')).toEqual({ permitida: true, requiereAprobar: true });
    expect(ok('ARCHIVADO', 'EN_GESTION')).toEqual({ permitida: true, requiereAprobar: true });
  });

  it('rechaza saltos y repeticiones', () => {
    expect(ok('ABIERTO', 'ARCHIVADO').permitida).toBe(false);
    expect(ok('EN_GESTION', 'ABIERTO').permitida).toBe(false);
    expect(ok('CERRADO', 'CERRADO').permitida).toBe(false);
    expect(ok('ARCHIVADO', 'CERRADO').permitida).toBe(false);
  });

  it('conoce los cinco estados', () => {
    expect(ESTADOS_EXPEDIENTE_JURIDICO).toEqual([
      'ABIERTO', 'EN_GESTION', 'SUSPENDIDO', 'CERRADO', 'ARCHIVADO',
    ]);
  });
});

describe('clasificarVencimiento', () => {
  it('sin fecha', () => {
    expect(clasificarVencimiento(null, '2026-12-05')).toBe('SIN_FECHA');
  });
  it('vencida si la fecha ya pasó', () => {
    expect(clasificarVencimiento('2026-12-04', '2026-12-05')).toBe('VENCIDA');
  });
  it('próxima hoy y dentro de la ventana (7 días por defecto)', () => {
    expect(clasificarVencimiento('2026-12-05', '2026-12-05')).toBe('PROXIMA');
    expect(clasificarVencimiento('2026-12-12', '2026-12-05')).toBe('PROXIMA');
  });
  it('en plazo fuera de la ventana', () => {
    expect(clasificarVencimiento('2026-12-13', '2026-12-05')).toBe('EN_PLAZO');
  });
  it('respeta una ventana distinta y cruces de mes/año', () => {
    expect(clasificarVencimiento('2027-01-03', '2026-12-30', 5)).toBe('PROXIMA');
    expect(clasificarVencimiento('2027-01-10', '2026-12-30', 5)).toBe('EN_PLAZO');
  });
});
