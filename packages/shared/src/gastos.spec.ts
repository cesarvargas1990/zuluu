import { describe, expect, it } from 'vitest';
import { estadoTrasEjecucion, evaluarTransicionSolicitudGasto, nivelAlertaPresupuestal, nivelesRequeridos } from './gastos';

describe('transiciones de solicitud de gasto', () => {
  it('permite el flujo normal', () => {
    expect(evaluarTransicionSolicitudGasto('BORRADOR', 'PENDIENTE').ok).toBe(true);
    expect(evaluarTransicionSolicitudGasto('PENDIENTE', 'APROBADO').ok).toBe(true);
    expect(evaluarTransicionSolicitudGasto('APROBADO', 'PARCIALMENTE_EJECUTADO').ok).toBe(true);
    expect(evaluarTransicionSolicitudGasto('PARCIALMENTE_EJECUTADO', 'EJECUTADO').ok).toBe(true);
    expect(evaluarTransicionSolicitudGasto('PARCIALMENTE_EJECUTADO', 'CANCELADO').ok).toBe(true);
  });
  it('rechaza saltos y estados terminales', () => {
    expect(evaluarTransicionSolicitudGasto('BORRADOR', 'APROBADO').ok).toBe(false);
    expect(evaluarTransicionSolicitudGasto('PENDIENTE', 'EJECUTADO').ok).toBe(false);
    for (const t of ['RECHAZADO', 'EJECUTADO', 'CANCELADO'] as const) expect(evaluarTransicionSolicitudGasto(t, 'BORRADOR').ok).toBe(false);
  });
});

describe('estado tras ejecutar', () => {
  it('parcial si queda compromiso pendiente; total si no', () => {
    expect(estadoTrasEjecucion({ hayPendiente: true, hayEjecutado: true })).toBe('PARCIALMENTE_EJECUTADO');
    expect(estadoTrasEjecucion({ hayPendiente: false, hayEjecutado: true })).toBe('EJECUTADO');
    expect(estadoTrasEjecucion({ hayPendiente: true, hayEjecutado: false })).toBe('APROBADO');
  });
});

describe('niveles de autorización requeridos', () => {
  const niveles = [
    { id: 'n2', orden: 2, montoDesde: 5_000_000, rubroId: null, rol: 'ADMINISTRADORA' },
    { id: 'n1', orden: 1, montoDesde: 0, rubroId: null, rol: 'CONTADORA' },
    { id: 'n3', orden: 3, montoDesde: 1_000, rubroId: 'otro', rol: 'ADMINISTRADORA' },
  ];
  it('acumula los niveles cuyo monto mínimo se alcanza, en orden, y respeta el rubro', () => {
    expect(nivelesRequeridos(niveles, 1_000_000, 'r1').map((n) => n.id)).toEqual(['n1']);
    expect(nivelesRequeridos(niveles, 6_000_000, 'r1').map((n) => n.id)).toEqual(['n1', 'n2']);
    expect(nivelesRequeridos(niveles, 6_000_000, 'otro').map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
  });
  it('sin niveles configurados devuelve lista vacía', () => expect(nivelesRequeridos([], 10, 'r')).toEqual([]));
});

describe('alertas por porcentaje usado (propuesta 80 % y 95 %)', () => {
  it('clasifica', () => {
    expect(nivelAlertaPresupuestal(10)).toBe('NORMAL');
    expect(nivelAlertaPresupuestal(80)).toBe('ALERTA');
    expect(nivelAlertaPresupuestal(95)).toBe('CRITICO');
    expect(nivelAlertaPresupuestal(100)).toBe('AGOTADO');
  });
});
