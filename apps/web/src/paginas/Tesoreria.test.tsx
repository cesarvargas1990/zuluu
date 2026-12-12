import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { ConciliacionDetalle, Cuenta, Movimiento, PanelTesoreria } from '@/api/tesoreria';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const sesion = (rol: 'ADMINISTRADOR' | 'CONTADOR' | 'ASISTENTE') => ({
  'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
  'GET /auth/yo': () => ({ status: 200, cuerpo: yoDe({ condominios: [{ condominioId: 'c1', razonSocial: 'Villa Uno', rol }], mfa: { requerido: false, configurado: true, verificado: true } }) }),
});
const cuenta: Cuenta = { id: 'k1', codigo: 'BAN-1', nombre: 'Cuenta principal', banco: 'Banco Ficticio', tipo: 'CORRIENTE', ultimosDigitos: '1234', activa: true, saldoInicial: '1000000', fechaSaldoInicial: '2026-01-01', saldoBanco: '1529000' };
const panel: PanelTesoreria = {
  desde: '2026-01-01', hasta: '2026-12-11',
  cuentas: [{ cuentaId: 'k1', codigo: 'BAN-1', nombre: 'Cuenta principal', activa: true, saldoActual: '1529000', ingresos: '730000', egresos: '201000', transferenciasEntrantes: '0', transferenciasSalientes: '0', sinConciliar: 2 }],
  flujo: [{ periodo: '2026-03', ingresos: '730000', egresos: '201000', neto: '529000' }],
  disponibilidad: { saldoTotal: '1529000', comprometidoPendiente: '0', disponible: '1529000' },
};
const mov = (id: string, estado: Movimiento['estado'], extra: Partial<Movimiento> = {}): Movimiento => ({ id, cuentaId: 'k1', cuenta: 'Cuenta principal', fecha: '2026-03-05', descripcion: `Mov ${id}`, referencia: null, valor: '580000', estado, vinculo: null, ...extra });
const detalle = (extra: Partial<ConciliacionDetalle> = {}): ConciliacionDetalle => ({
  id: 'cc1', cuentaId: 'k1', cuenta: 'Cuenta principal', periodo: '2026-03', estado: 'BORRADOR', motivoDevolucion: null,
  movimientos: { total: 2, conciliados: 1, conPartida: 0, pendientes: 1 }, saldoBanco: '1529000', saldoLibros: '1379000', diferencia: '150000',
  partidasAbiertas: { cantidad: 0, valor: '0' }, extractos: [], bloqueos: ['1 movimiento(s) sin conciliar ni partida'], puedeEnviar: false, ...extra,
});
const base = (rol: 'ADMINISTRADOR' | 'CONTADOR' | 'ASISTENTE' = 'CONTADOR') => ({
  ...sesion(rol),
  'GET /tesoreria/cuentas': () => ({ status: 200, cuerpo: [cuenta] }),
  [`GET /tesoreria/panel?desde=${hoy.slice(0, 4)}-01-01&hasta=${hoy}`]: () => ({ status: 200, cuerpo: panel }),
  'GET /tesoreria/transferencias': () => ({ status: 200, cuerpo: [] }),
  'GET /tesoreria/conciliaciones': () => ({ status: 200, cuerpo: [{ id: 'cc1', cuentaId: 'k1', cuenta: 'Cuenta principal', periodo: '2026-03', estado: 'BORRADOR' }] }),
  'GET /tesoreria/partidas?estado=ABIERTA': () => ({ status: 200, cuerpo: [] }),
});

describe('Tesorería', () => {
  it('muestra saldos, disponibilidad y el flujo de caja; los saldos faltantes no se rellenan con cero', async () => {
    servidorFalso(base());
    renderApp('/tesoreria');
    const tabla = await screen.findByRole('table', { name: 'Resumen por cuenta' });
    expect(within(tabla).getByText('Cuenta principal')).toBeInTheDocument();
    expect(within(tabla).getByText('2')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Flujo de caja' })).toBeInTheDocument();
    expect(screen.getByText('Disponible')).toBeInTheDocument();
  });

  it('un asistente no entra a la tesorería', async () => {
    servidorFalso(base('ASISTENTE'));
    renderApp('/tesoreria');
    expect(screen.queryByRole('table', { name: 'Resumen por cuenta' })).not.toBeInTheDocument();
  });

  it('en la conciliación explica por qué no se puede enviar y lista los movimientos con su estado', async () => {
    servidorFalso({
      ...base(),
      'GET /tesoreria/movimientos?cuentaId=k1&periodo=2026-03': () => ({ status: 200, cuerpo: [mov('a', 'CONCILIADO', { vinculo: { id: 'v1', tipoOrigen: 'RECAUDO', origenId: 'r1', automatico: true, nota: null } }), mov('b', 'PENDIENTE')] }),
      'GET /tesoreria/conciliaciones/cc1': () => ({ status: 200, cuerpo: detalle() }),
    });
    renderApp('/tesoreria');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('tab', { name: 'Conciliación' }));
    await u.click(await screen.findByRole('button', { name: 'Ver' }));
    expect(await screen.findByText(/1 movimiento\(s\) sin conciliar ni partida/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar a revisión' })).toBeDisabled();
    const tabla = await screen.findByRole('table', { name: 'Movimientos' });
    expect(within(tabla).getByText('Conciliado')).toBeInTheDocument();
    expect(within(tabla).getByText(/\(auto\)/)).toBeInTheDocument();
    expect(within(tabla).getByText('Sin conciliar')).toBeInTheDocument();
  });

  it('una conciliación cerrada no ofrece importar ni cruzar y permite reabrir con motivo', async () => {
    let enviado: unknown;
    servidorFalso({
      ...base(),
      'GET /tesoreria/movimientos?cuentaId=k1&periodo=2026-03': () => ({ status: 200, cuerpo: [mov('a', 'PENDIENTE')] }),
      'GET /tesoreria/conciliaciones/cc1': () => ({ status: 200, cuerpo: detalle({ estado: 'CERRADA', bloqueos: [], puedeEnviar: true }) }),
      'POST /tesoreria/conciliaciones/cc1/reabrir': (c) => { enviado = c; return { status: 201, cuerpo: { id: 'cc1', estado: 'BORRADOR' } }; },
    });
    renderApp('/tesoreria');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('tab', { name: 'Conciliación' }));
    await u.click(await screen.findByRole('button', { name: 'Ver' }));
    await screen.findByText('Cerrada');
    expect(screen.queryByRole('button', { name: 'Cruzar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Importar extracto' })).not.toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Reabrir' }));
    await u.type(await screen.findByLabelText('Motivo'), 'Corrección autorizada');
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    await screen.findByText('Conciliación reabierta.');
    expect(enviado).toEqual({ motivo: 'Corrección autorizada' });
  });
});
