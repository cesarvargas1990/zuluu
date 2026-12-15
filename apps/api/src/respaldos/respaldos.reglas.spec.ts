import { describe, expect, it } from 'vitest';
import { alertasRespaldo, type EjecucionResumen } from './respaldos.reglas';

const ahora = new Date('2026-12-14T12:00:00Z');
const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000);
const ej = (p: Partial<EjecucionResumen> = {}): EjecucionResumen => ({
  tipo: 'RESPALDO',
  resultado: 'EXITOSO',
  inicio: hace(1),
  discoLibreMb: 50_000,
  detalle: null,
  ...p,
});
const codigos = (e: EjecucionResumen[]) => alertasRespaldo(e, ahora).map((a) => a.codigo);

describe('alertas de respaldo', () => {
  it('sin problemas no alerta', () => expect(codigos([ej()])).toEqual([]));
  it('sin ningún respaldo exitoso', () => expect(codigos([])).toEqual(['SIN_RESPALDO']));
  it('respaldo exitoso más viejo que el RPO de 24 h', () =>
    expect(codigos([ej({ inicio: hace(30) })])).toEqual(['SIN_RESPALDO']));
  it('el último falló aunque haya uno reciente', () =>
    expect(codigos([ej({ resultado: 'FALLIDO', inicio: hace(0.5) }), ej()])).toEqual(['FALLO']));
  it('copia externa fallida', () =>
    expect(codigos([ej({ tipo: 'COPIA_EXTERNA', resultado: 'FALLIDO' }), ej()])).toEqual([
      'FALLO',
    ]));
  it('prueba de restauración fallida', () =>
    expect(codigos([ej({ tipo: 'RESTAURACION', resultado: 'FALLIDO' }), ej()])).toEqual(['FALLO']));
  it('disco por debajo del mínimo', () =>
    expect(codigos([ej({ discoLibreMb: 100 })])).toEqual(['DISCO']));
});
