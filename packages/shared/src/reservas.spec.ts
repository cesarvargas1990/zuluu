import { describe, expect, it } from 'vitest';
import { evaluarTransicionReserva, horasHabilitadas, instanteLocal, ocupacionPorcentaje, seCruzan, validarSolicitud, validarZona } from './reservas';

const zona = { capacidad: 30, horaApertura: '08:00', horaCierre: '22:00', duracionMinMin: 60, duracionMaxMin: 360, anticipacionMinDias: 2, anticipacionMaxDias: 60 };
const hoy = '2026-12-10';
const base = { fecha: '2026-12-20', horaInicio: '14:00', horaFin: '18:00', asistentes: 20, hoy };

describe('zona (CA-01)', () => {
  it('rechaza aforo, horario, duración, anticipación y tarifa inválidos', () => {
    const ok = { ...zona, tarifa: 0, deposito: 0 };
    expect(validarZona(ok).ok).toBe(true);
    expect(validarZona({ ...ok, capacidad: 0 }).mensaje).toBe('Aforo inválido');
    expect(validarZona({ ...ok, horaApertura: '22:00', horaCierre: '08:00' }).mensaje).toBe('Horario inválido');
    expect(validarZona({ ...ok, horaApertura: '25:00' }).mensaje).toBe('Horario inválido');
    expect(validarZona({ ...ok, duracionMaxMin: 30 }).mensaje).toBe('Duración inválida');
    expect(validarZona({ ...ok, anticipacionMaxDias: 1 }).mensaje).toBe('Anticipación inválida');
    expect(validarZona({ ...ok, tarifa: -1 }).mensaje).toBe('Tarifa inválida');
  });
});

describe('solicitud (RN-01)', () => {
  it('acepta una solicitud válida', () => expect(validarSolicitud(zona, base).ok).toBe(true));
  it('mensajes: horario, aforo, duración, anticipación y franja', () => {
    expect(validarSolicitud(zona, { ...base, horaInicio: '06:00' }).mensaje).toBe('Fuera del horario permitido');
    expect(validarSolicitud(zona, { ...base, horaFin: '23:00' }).mensaje).toBe('Fuera del horario permitido');
    expect(validarSolicitud(zona, { ...base, asistentes: 31 }).mensaje).toBe('Aforo excedido');
    expect(validarSolicitud(zona, { ...base, horaInicio: '14:00', horaFin: '14:30' }).mensaje).toBe('Duración fuera de lo permitido');
    expect(validarSolicitud(zona, { ...base, fecha: '2026-12-11' }).mensaje).toBe('Fuera del plazo de anticipación');
    expect(validarSolicitud(zona, { ...base, fecha: '2027-03-01' }).mensaje).toBe('Fuera del plazo de anticipación');
    expect(validarSolicitud(zona, { ...base, horaInicio: '18:00', horaFin: '14:00' }).mensaje).toBe('Franja inválida');
    expect(validarSolicitud(zona, { ...base, fecha: '2026-02-30' }).mensaje).toBe('Franja inválida');
  });
});

describe('cruces (RN-02)', () => {
  const f = (a: string, b: string) => ({ inicio: instanteLocal('2026-12-20', a), fin: instanteLocal('2026-12-20', b) });
  it('detecta traslapes y admite franjas contiguas', () => {
    expect(seCruzan(f('14:00', '18:00'), f('17:00', '20:00'))).toBe(true);
    expect(seCruzan(f('14:00', '18:00'), f('15:00', '16:00'))).toBe(true);
    expect(seCruzan(f('14:00', '18:00'), f('18:00', '20:00'))).toBe(false);
    expect(seCruzan(f('14:00', '18:00'), f('10:00', '14:00'))).toBe(false);
  });
  it('la hora local de Bogotá es UTC−5', () => expect(instanteLocal('2026-12-20', '14:00').toISOString()).toBe('2026-12-20T19:00:00.000Z'));
});

describe('estados (RN-03)', () => {
  it('flujo permitido y estados finales', () => {
    expect(evaluarTransicionReserva('PENDIENTE', 'AUTORIZADA').ok).toBe(true);
    expect(evaluarTransicionReserva('PENDIENTE', 'RECHAZADA').ok).toBe(true);
    expect(evaluarTransicionReserva('AUTORIZADA', 'CANCELADA').ok).toBe(true);
    expect(evaluarTransicionReserva('PENDIENTE', 'FINALIZADA').ok).toBe(false);
    expect(evaluarTransicionReserva('RECHAZADA', 'AUTORIZADA').ok).toBe(false);
  });
  it('finalizar solo después del uso', () => {
    const fin = new Date('2026-12-20T23:00:00Z');
    expect(evaluarTransicionReserva('AUTORIZADA', 'FINALIZADA', { ahora: new Date('2026-12-20T22:00:00Z'), fin }).ok).toBe(false);
    expect(evaluarTransicionReserva('AUTORIZADA', 'FINALIZADA', { ahora: new Date('2026-12-21T00:00:00Z'), fin }).ok).toBe(true);
  });
});

describe('ocupación (CA-06)', () => {
  it('horas habilitadas y porcentaje; sin horas no aplica', () => {
    expect(horasHabilitadas(zona, '2026-12-01', '2026-12-07')).toBe(98);
    expect(ocupacionPorcentaje(9.8, 98)).toBe(10);
    expect(ocupacionPorcentaje(0, 98)).toBe(0);
    expect(ocupacionPorcentaje(5, 0)).toBeNull();
  });
});
