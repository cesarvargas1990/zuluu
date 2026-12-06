import { describe, expect, it } from 'vitest';
import { evaluarCompetencia, evaluarFirmeza, evaluarTransicionCaso, garantiasCompletas, semaforoCompromiso, versionAplicable, vencimientoTermino } from './reglamento';

describe('estados del caso (RN-03)', () => {
  it('flujo con descargos, decisión, recurso y firmeza', () => {
    for (const [d, h] of [['RADICADO', 'NOTIFICADO'], ['NOTIFICADO', 'EN_DESCARGOS'], ['EN_DESCARGOS', 'EN_REVISION'], ['EN_REVISION', 'DECIDIDO'], ['DECIDIDO', 'EN_RECURSO'], ['EN_RECURSO', 'DECIDIDO'], ['DECIDIDO', 'FIRME'], ['FIRME', 'CERRADO']] as const) expect(evaluarTransicionCaso(d, h).ok).toBe(true);
  });
  it('no se salta pasos ni se sale de cerrado', () => {
    expect(evaluarTransicionCaso('RADICADO', 'DECIDIDO').ok).toBe(false);
    expect(evaluarTransicionCaso('EN_REVISION', 'FIRME').ok).toBe(false);
    expect(evaluarTransicionCaso('CERRADO', 'RADICADO').ok).toBe(false);
  });
});

describe('competencia (RN-04)', () => {
  it('solo consejo o asamblea sancionan; el comité no impone sanciones', () => {
    expect(evaluarCompetencia('SANCION', 'CONSEJO').ok).toBe(true);
    expect(evaluarCompetencia('SANCION', 'ASAMBLEA').ok).toBe(true);
    expect(evaluarCompetencia('SANCION', 'COMITE_CONVIVENCIA').mensaje).toBe('El comité de convivencia no impone sanciones');
    expect(evaluarCompetencia('SANCION', 'ADMINISTRACION').mensaje).toBe('Órgano no competente para sancionar');
    expect(evaluarCompetencia('LLAMADO_ATENCION', 'ADMINISTRACION').ok).toBe(true);
    expect(evaluarCompetencia('LLAMADO_ATENCION', 'COMITE_CONVIVENCIA').ok).toBe(false);
  });
});

describe('términos y versiones', () => {
  it('el término lo fija quien notifica y vence al final de su último día', () => {
    expect(vencimientoTermino('2026-12-10', 5)).toBe('2026-12-15');
    expect(vencimientoTermino('2026-12-30', 3)).toBe('2027-01-02');
  });
  it('la versión aplicable es la vigente a la fecha de los hechos (RN-01)', () => {
    const v = { desde: '2026-01-01', hasta: '2026-06-30', estado: 'SUPERADA' as const };
    expect(versionAplicable('2026-03-01', v)).toBe(true);
    expect(versionAplicable('2026-07-01', v)).toBe(false);
    expect(versionAplicable('2025-12-31', v)).toBe(false);
    expect(versionAplicable('2026-03-01', { ...v, estado: 'APROBADA' })).toBe(false);
    expect(versionAplicable('2030-01-01', { desde: '2026-07-01', hasta: null, estado: 'PUBLICADA' })).toBe(true);
  });
});

describe('firmeza (RN-05)', () => {
  const base = { decisionNotificada: true, venceRecurso: '2026-12-15', recursoPendiente: false, ultimoRecurso: null, hoy: '2026-12-16' } as const;
  it('exige notificación, sin recurso pendiente y término vencido', () => {
    expect(evaluarFirmeza(base).ok).toBe(true);
    expect(evaluarFirmeza({ ...base, decisionNotificada: false }).mensaje).toBe('Registre constancia de notificación');
    expect(evaluarFirmeza({ ...base, hoy: '2026-12-15' }).mensaje).toBe('Decisión pendiente de firmeza');
    expect(evaluarFirmeza({ ...base, recursoPendiente: true }).mensaje).toBe('Decisión pendiente de firmeza');
  });
  it('un recurso resuelto sin revocar da firmeza; revocado no', () => {
    expect(evaluarFirmeza({ ...base, hoy: '2026-12-01', ultimoRecurso: 'CONFIRMADA' }).ok).toBe(true);
    expect(evaluarFirmeza({ ...base, ultimoRecurso: 'REVOCADA' }).ok).toBe(false);
  });
});

describe('compromisos y garantías', () => {
  it('semáforo derivado', () => {
    expect(semaforoCompromiso({ estado: 'CUMPLIDO', plazo: '2026-01-01', hoy: '2026-12-01' })).toBe('AZUL');
    expect(semaforoCompromiso({ estado: 'PENDIENTE', plazo: '2026-12-01', hoy: '2026-12-02' })).toBe('ROJO');
    expect(semaforoCompromiso({ estado: 'PENDIENTE', plazo: '2026-12-03', hoy: '2026-12-01' })).toBe('AMARILLO');
    expect(semaforoCompromiso({ estado: 'PENDIENTE', plazo: '2026-12-20', hoy: '2026-12-01' })).toBe('VERDE');
  });
  it('las cinco garantías deben estar marcadas', () => {
    const todas = { requerimientoPrevio: true, notificacionVerificable: true, terminoOdescargos: true, competencia: true, proporcionalidad: true };
    expect(garantiasCompletas(todas)).toBe(true);
    expect(garantiasCompletas({ ...todas, proporcionalidad: false })).toBe(false);
    expect(garantiasCompletas({})).toBe(false);
  });
});
