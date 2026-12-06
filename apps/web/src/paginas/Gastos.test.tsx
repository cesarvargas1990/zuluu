import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DetalleSolicitud, FilaSolicitud, Matriz } from '@/api/gastos';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const yo = (rol: 'ADMINISTRADORA' | 'ASISTENTE' | 'OPERACIONES' | 'CONTADORA') =>
  yoDe({
    id: 'u1', nombre: 'Ana Administradora', mfa: { requerido: true, configurado: true, verificado: true },
    condominios: [{ condominioId: 'c1', razonSocial: 'Las Palmas', rol }],
  });

const saldos = (vigente: string, pendiente: string, ejecutado: string, disponible: string, porcentajeUsado: number, alerta: 'NORMAL' | 'ALERTA' | 'CRITICO' | 'AGOTADO') =>
  ({ inicial: vigente, vigente, pendiente, ejecutado, disponible, porcentajeUsado, alerta });
const matriz: Matriz = {
  presupuesto: { id: 'p1', vigencia: 2027, nombre: 'Presupuesto 2027', estado: 'APROBADO' },
  rubros: [
    { id: 'r0', codigo: '1', nombre: 'Administración', padreId: null, esHoja: false, ...saldos('10000000', '2000000', '1000000', '7000000', 30, 'NORMAL') },
    { id: 'r1', codigo: '1.1', nombre: 'Vigilancia', padreId: 'r0', esHoja: true, ...saldos('10000000', '2000000', '1000000', '7000000', 30, 'NORMAL') },
    { id: 'r2', codigo: '2', nombre: 'Aseo', padreId: null, esHoja: true, ...saldos('5000000', '4300000', '0', '700000', 86, 'ALERTA') },
  ],
  total: saldos('15000000', '6300000', '1000000', '7700000', 48.67, 'NORMAL'),
};
const tablero = { presupuesto: matriz.presupuesto, total: matriz.total, solicitudesPorEstado: { PENDIENTE: 1 }, pendientesAprobacion: 1, alertas: [matriz.rubros[2]!] };
const fila: FilaSolicitud = {
  id: 's1', codigo: 'GAS-0001', concepto: 'Compra de insumos de aseo', monto: '3000000', fecha: '2026-12-06', estado: 'PENDIENTE',
  rubro: { codigo: '2', nombre: 'Aseo' }, proveedor: null, contrato: null, solicitante: 'Sara Asistente', solicitanteId: 'u2', responsable: 'Sara Asistente', presupuestoId: 'p1',
};
const detalle = (extra: Partial<DetalleSolicitud> = {}): DetalleSolicitud => ({
  ...fila, expedienteDigitalId: 'd1', motivoDecision: null, soportes: 1,
  niveles: [{ orden: 1, rol: null, estado: 'ACTUAL' }], autorizaciones: [], movimientos: [],
  comprometido: '0', pendiente: '0', ejecutado: '0', disponibleRubro: '700000', ...extra,
});

function servidor(rol: 'ADMINISTRADORA' | 'ASISTENTE' | 'OPERACIONES' | 'CONTADORA' = 'ADMINISTRADORA', det = detalle()) {
  return servidorFalso({
    'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
    'GET /auth/yo': () => ({ status: 200, cuerpo: yo(rol) }),
    'GET /gastos/presupuestos': () => ({ status: 200, cuerpo: [matriz.presupuesto] }),
    'GET /gastos/tablero': () => ({ status: 200, cuerpo: tablero }),
    'GET /gastos/tablero?presupuestoId=p1': () => ({ status: 200, cuerpo: tablero }),
    'GET /gastos/presupuestos/p1/matriz': () => ({ status: 200, cuerpo: matriz }),
    'GET /gastos/presupuestos/p1/conciliacion': () => ({ status: 200, cuerpo: { cuadra: true, diferencias: [], totalVigente: '15000000', solicitudesPendientes: 1 } }),
    'GET /gastos/presupuestos/p1/modificaciones': () => ({ status: 200, cuerpo: [] }),
    'GET /gastos/niveles': () => ({ status: 200, cuerpo: [] }),
    'GET /gastos/solicitudes?presupuestoId=p1': () => ({ status: 200, cuerpo: [fila] }),
    'GET /gastos/solicitudes/s1': () => ({ status: 200, cuerpo: det }),
    'GET /documentos/catalogos': () => ({ status: 200, cuerpo: { propietarios: [], unidades: [], responsables: [] } }),
  });
}

beforeEach(() => localStorage.clear());

describe('Gastos y presupuestos', () => {
  it('quien no tiene el rol ve "No tiene acceso" y no el enlace', async () => {
    servidor('OPERACIONES');
    renderApp('/gastos');
    expect(await screen.findByRole('heading', { name: 'No tiene acceso a esta sección' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Gastos y presupuestos' })).not.toBeInTheDocument();
  });

  it('muestra indicadores, la matriz con consolidado y la alerta con texto', async () => {
    servidor();
    renderApp('/gastos');
    const tabla = await screen.findByRole('table', { name: 'Matriz presupuestal por rubro' });
    const aseo = within(tabla).getByText('2 · Aseo').closest('tr')!;
    expect(within(aseo).getByText('Alerta 80 %')).toBeInTheDocument();
    expect(screen.getByText('Presupuesto vigente')).toBeInTheDocument();
    expect(screen.getByText('1 solicitud(es) por aprobar')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Gastos y presupuestos' })).toBeInTheDocument();
  });

  it('la lista de solicitudes enlaza al detalle con el estado en texto', async () => {
    servidor();
    renderApp('/gastos');
    await userEvent.click(await screen.findByRole('tab', { name: 'Solicitudes y aprobación' }));
    const f = (await screen.findByText('Compra de insumos de aseo')).closest('tr')!;
    expect(within(f).getByText('Pendiente de aprobación')).toBeInTheDocument();
    expect(within(f).getByRole('link', { name: 'GAS-0001' })).toHaveAttribute('href', '/gastos/solicitudes/s1');
  });

  it('el detalle de una solicitud pendiente deja aprobar o rechazar a quien tiene permiso', async () => {
    servidor();
    renderApp('/gastos/solicitudes/s1');
    expect(await screen.findByRole('heading', { name: /GAS-0001/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aprobar' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
    expect(screen.getByRole('textbox', { name: 'Motivo' })).toBeInTheDocument();
  });

  it('la asistente no puede aprobar y el detalle lo deja deshabilitado', async () => {
    servidor('ASISTENTE');
    renderApp('/gastos/solicitudes/s1');
    expect(await screen.findByRole('heading', { name: /GAS-0001/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aprobar' })).toBeDisabled();
  });

  it('una solicitud aprobada muestra el formulario de ejecución con el pendiente', async () => {
    servidor('CONTADORA', detalle({ estado: 'APROBADO', pendiente: '3000000', comprometido: '3000000', niveles: [{ orden: 1, rol: null, estado: 'APROBADO' }],
      movimientos: [{ id: 'm1', tipo: 'COMPROMISO', importe: '3000000', referencia: 'GAS-0001', motivo: null, fecha: '2026-12-06', actor: 'Carla Contadora', reversada: false }] }));
    renderApp('/gastos/solicitudes/s1');
    expect(await screen.findByRole('form', { name: 'Registrar ejecución' })).toBeInTheDocument();
    expect(screen.getByText('Compromiso')).toBeInTheDocument();
  });
});
