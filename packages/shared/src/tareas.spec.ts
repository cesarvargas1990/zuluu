import { describe, expect, it } from 'vitest';
import { alertasDebidas, calcularSemaforo, diasEntre, evaluarTransicionTarea, fechasSerie } from './tareas';

const hoy = '2026-12-10';
const venceEn = (n: number) => new Date(Date.UTC(2026, 11, 10 + n)).toISOString().slice(0, 10);

describe('semáforo (CA-03, umbral 3)', () => {
  it('verde a 4 días, amarillo a 3 y a 0, rojo a −1', () => {
    expect(calcularSemaforo({ estado: 'EN_CURSO', vencimiento: venceEn(4), hoy, umbral: 3 })).toBe('VERDE');
    expect(calcularSemaforo({ estado: 'EN_CURSO', vencimiento: venceEn(3), hoy, umbral: 3 })).toBe('AMARILLO');
    expect(calcularSemaforo({ estado: 'PENDIENTE', vencimiento: venceEn(0), hoy, umbral: 3 })).toBe('AMARILLO');
    expect(calcularSemaforo({ estado: 'BLOQUEADA', vencimiento: venceEn(-1), hoy, umbral: 3 })).toBe('ROJO');
  });
  it('azul al finalizar y gris al cancelar, sin importar la fecha', () => {
    expect(calcularSemaforo({ estado: 'FINALIZADA', vencimiento: venceEn(-9), hoy, umbral: 3 })).toBe('AZUL');
    expect(calcularSemaforo({ estado: 'CANCELADA', vencimiento: venceEn(-9), hoy, umbral: 3 })).toBe('GRIS');
  });
  it('el umbral es configurable', () => {
    expect(calcularSemaforo({ estado: 'EN_CURSO', vencimiento: venceEn(5), hoy, umbral: 5 })).toBe('AMARILLO');
    expect(calcularSemaforo({ estado: 'EN_CURSO', vencimiento: venceEn(5), hoy, umbral: 2 })).toBe('VERDE');
  });
  it('diasEntre cuenta días calendario', () => expect(diasEntre('2026-12-10', '2027-01-01')).toBe(22));
});

describe('transiciones de tarea', () => {
  it('permite el flujo y la reapertura; la cancelada es terminal', () => {
    expect(evaluarTransicionTarea('PENDIENTE', 'EN_CURSO').ok).toBe(true);
    expect(evaluarTransicionTarea('EN_CURSO', 'EN_REVISION').ok).toBe(true);
    expect(evaluarTransicionTarea('EN_REVISION', 'FINALIZADA').ok).toBe(true);
    expect(evaluarTransicionTarea('FINALIZADA', 'EN_CURSO').ok).toBe(true);
    expect(evaluarTransicionTarea('PENDIENTE', 'FINALIZADA').ok).toBe(false);
    expect(evaluarTransicionTarea('CANCELADA', 'EN_CURSO').ok).toBe(false);
  });
});

describe('alertas debidas (RN-05)', () => {
  const base = { estado: 'EN_CURSO' as const, hoy, umbral: 3, diasEscalamiento: 1 };
  it('ninguna lejos del plazo', () => expect(alertasDebidas({ ...base, vencimiento: venceEn(10) })).toEqual([]));
  it('a 3 días', () => expect(alertasDebidas({ ...base, vencimiento: venceEn(3) })).toEqual(['PROXIMA']));
  it('el día del vencimiento', () => expect(alertasDebidas({ ...base, vencimiento: venceEn(0) })).toEqual(['VENCIMIENTO']));
  it('al vencer y con escalamiento tras 1 día de mora', () => {
    expect(alertasDebidas({ ...base, vencimiento: venceEn(-1) })).toEqual(['VENCIDA', 'ESCALAMIENTO']);
  });
  it('nada para tareas finalizadas o canceladas', () => {
    expect(alertasDebidas({ ...base, estado: 'FINALIZADA', vencimiento: venceEn(-5) })).toEqual([]);
    expect(alertasDebidas({ ...base, estado: 'CANCELADA', vencimiento: venceEn(0) })).toEqual([]);
  });
});

describe('series recurrentes', () => {
  it('genera fechas mensuales sin pasar del fin de mes y sin repetir', () => {
    expect(fechasSerie('2026-01-31', 'MENSUAL', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });
  it('semanal y anual', () => {
    expect(fechasSerie('2026-12-01', 'SEMANAL', '2026-12-22')).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22']);
    expect(fechasSerie('2026-02-28', 'ANUAL', '2028-12-31')).toEqual(['2026-02-28', '2027-02-28', '2028-02-28']);
  });
  it('respeta un tope de instancias', () => expect(fechasSerie('2026-01-01', 'SEMANAL', '2030-01-01', 3)).toHaveLength(3));
});
