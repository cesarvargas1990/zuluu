import { describe, expect, it } from 'vitest';
import { alertasOrden, checklistCompleto, evaluarTransicionOrden, evidenciasFaltantes, semaforoOrden } from './mantenimiento';

const hoy = '2026-12-10';
const venceEn = (n: number) => new Date(Date.UTC(2026, 11, 10 + n)).toISOString().slice(0, 10);

describe('semáforo de órdenes (RN-04)', () => {
  it('verde a más de 3 días, amarillo de 0 a 3, rojo vencida', () => {
    expect(semaforoOrden({ estado: 'PROGRAMADA', plazo: venceEn(4), hoy })).toBe('VERDE');
    expect(semaforoOrden({ estado: 'EN_EJECUCION', plazo: venceEn(3), hoy })).toBe('AMARILLO');
    expect(semaforoOrden({ estado: 'EN_REVISION', plazo: venceEn(0), hoy })).toBe('AMARILLO');
    expect(semaforoOrden({ estado: 'EN_EJECUCION', plazo: venceEn(-1), hoy })).toBe('ROJO');
  });
  it('azul cerrada y gris cancelada', () => {
    expect(semaforoOrden({ estado: 'CERRADA', plazo: venceEn(-9), hoy })).toBe('AZUL');
    expect(semaforoOrden({ estado: 'CANCELADA', plazo: venceEn(-9), hoy })).toBe('GRIS');
  });
});

describe('transiciones de orden (RN-02)', () => {
  it('flujo normal, devolución y cancelación', () => {
    expect(evaluarTransicionOrden('PROGRAMADA', 'EN_EJECUCION').ok).toBe(true);
    expect(evaluarTransicionOrden('EN_EJECUCION', 'EN_REVISION').ok).toBe(true);
    expect(evaluarTransicionOrden('EN_REVISION', 'EN_EJECUCION').ok).toBe(true);
    expect(evaluarTransicionOrden('EN_REVISION', 'CERRADA').ok).toBe(true);
    expect(evaluarTransicionOrden('PROGRAMADA', 'CANCELADA').ok).toBe(true);
  });
  it('no se salta pasos ni sale de estados finales', () => {
    expect(evaluarTransicionOrden('PROGRAMADA', 'CERRADA').ok).toBe(false);
    expect(evaluarTransicionOrden('EN_EJECUCION', 'CERRADA').ok).toBe(false);
    expect(evaluarTransicionOrden('CERRADA', 'EN_EJECUCION').ok).toBe(false);
    expect(evaluarTransicionOrden('CANCELADA', 'PROGRAMADA').ok).toBe(false);
  });
});

describe('checklist y evidencias (RN-05)', () => {
  it('el checklist está completo solo si todos los ítems están hechos (y vacío cuenta como completo)', () => {
    expect(checklistCompleto([{ item: 'a', hecho: true }, { item: 'b', hecho: true }])).toBe(true);
    expect(checklistCompleto([{ item: 'a', hecho: true }, { item: 'b', hecho: false }])).toBe(false);
    expect(checklistCompleto([])).toBe(true);
  });
  it('faltan las fases requeridas sin evidencia', () => {
    expect(evidenciasFaltantes(['ANTES'])).toEqual(['DESPUES']);
    expect(evidenciasFaltantes(['ANTES', 'DESPUES', 'DURANTE'])).toEqual([]);
    expect(evidenciasFaltantes([])).toEqual(['ANTES', 'DESPUES']);
  });
});

describe('alertas de orden', () => {
  it('reutiliza las reglas de plazo y no alerta órdenes cerradas', () => {
    expect(alertasOrden({ estado: 'EN_EJECUCION', plazo: venceEn(3), hoy, umbral: 3, diasEscalamiento: 1 })).toEqual(['PROXIMA']);
    expect(alertasOrden({ estado: 'CERRADA', plazo: venceEn(-3), hoy, umbral: 3, diasEscalamiento: 1 })).toEqual([]);
  });
});
