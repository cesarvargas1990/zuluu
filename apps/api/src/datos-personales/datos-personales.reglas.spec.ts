import { describe, expect, it } from 'vitest';
import { fechaLimite, puedeCambiarEstado, sumarDiasHabiles } from './datos-personales.reglas';

describe('plazos Ley 1581', () => {
  it('cuenta días hábiles desde el día siguiente, saltando fines de semana', () => {
    expect(sumarDiasHabiles('2026-12-11', 1)).toBe('2026-12-14'); // viernes → lunes
    expect(sumarDiasHabiles('2026-12-12', 1)).toBe('2026-12-14'); // sábado → lunes
  });
  it('consulta: 10 días hábiles, 15 con prórroga', () => {
    expect(fechaLimite('CONSULTA', '2026-12-14', false)).toBe('2026-12-28');
    expect(fechaLimite('CONSULTA', '2026-12-14', true)).toBe('2027-01-04');
  });
  it('reclamo: 15 días hábiles, 23 con prórroga', () => {
    expect(fechaLimite('SUPRESION', '2026-12-14', false)).toBe('2027-01-04');
    expect(fechaLimite('RECTIFICACION', '2026-12-14', true)).toBe('2027-01-14');
  });
});

describe('estados de la solicitud', () => {
  it('una solicitud cerrada no se reabre', () => {
    expect(puedeCambiarEstado('RECIBIDA', 'EN_TRAMITE')).toBe(true);
    expect(puedeCambiarEstado('EN_TRAMITE', 'ATENDIDA')).toBe(true);
    expect(puedeCambiarEstado('ATENDIDA', 'EN_TRAMITE')).toBe(false);
    expect(puedeCambiarEstado('RECHAZADA', 'ATENDIDA')).toBe(false);
  });
});
