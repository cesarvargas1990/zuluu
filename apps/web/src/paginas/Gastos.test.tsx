import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DetalleSolicitud, FilaSolicitud, Matriz } from '@/api/gastos';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';
import { elegirOpcion } from '@/test/combo';

const yo = (rol: 'ADMINISTRADOR' | 'ASISTENTE' | 'OPERACIONES' | 'CONTADOR') =>
  yoDe({
    id: 'u1', nombre: 'Ana Gómez', mfa: { requerido: true, configurado: true, verificado: true },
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

function servidor(rol: 'ADMINISTRADOR' | 'ASISTENTE' | 'OPERACIONES' | 'CONTADOR' = 'ADMINISTRADOR', det = detalle()) {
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
    servidor('CONTADOR', detalle({ estado: 'APROBADO', pendiente: '3000000', comprometido: '3000000', niveles: [{ orden: 1, rol: null, estado: 'APROBADO' }],
      movimientos: [{ id: 'm1', tipo: 'COMPROMISO', importe: '3000000', referencia: 'GAS-0001', motivo: null, fecha: '2026-12-06', actor: 'Carla Ruiz', reversada: false }] }));
    renderApp('/gastos/solicitudes/s1');
    expect(await screen.findByRole('form', { name: 'Registrar ejecución' })).toBeInTheDocument();
    expect(screen.getByText('Compromiso')).toBeInTheDocument();
  });

  const cuerpoDe = (srv: ReturnType<typeof servidor>, clave: string) => srv.llamadas.find((l) => l.clave === clave)?.cuerpo;
  const ok = () => ({ status: 201, cuerpo: { mensaje: 'ok' } });

  it('agregar un rubro envía lo diligenciado aunque el formulario se limpie', async () => {
    const srv = servidor();
    const borrador = { ...matriz.presupuesto, estado: 'BORRADOR' as const };
    srv.manejadores['GET /gastos/presupuestos'] = () => ({ status: 200, cuerpo: [borrador] });
    srv.manejadores['POST /gastos/presupuestos/p1/rubros'] = ok;
    renderApp('/gastos');
    const form = await screen.findByRole('form', { name: 'Agregar rubro' });
    await userEvent.type(within(form).getByLabelText('Código del rubro'), '3');
    await userEvent.type(within(form).getByLabelText('Nombre del rubro'), 'Jardines');
    await userEvent.type(within(form).getByLabelText('Presupuesto inicial'), '1.000.000');
    await userEvent.click(within(form).getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(cuerpoDe(srv, 'POST /gastos/presupuestos/p1/rubros')).toMatchObject({ codigo: '3', nombre: 'Jardines', inicial: '1.000.000' }));
  });

  it('solicitar una modificación envía rubro, importe y motivo', async () => {
    const srv = servidor();
    srv.manejadores['POST /gastos/presupuestos/p1/modificaciones'] = ok;
    renderApp('/gastos');
    await userEvent.click(await screen.findByRole('tab', { name: 'Modificaciones y traslados' }));
    const form = await screen.findByRole('form', { name: 'Solicitar modificación' });
    await within(form).findAllByRole('option', { name: '2 · Aseo', hidden: true });
    await elegirOpcion(userEvent, within(form).getByLabelText('Rubro de origen'), 'r1');
    await elegirOpcion(userEvent, within(form).getByLabelText('Rubro de destino'), 'r2');
    await userEvent.type(within(form).getByLabelText('Importe de la modificación'), '500.000');
    await userEvent.type(within(form).getByLabelText('Motivo de la modificación'), 'Refuerzo de aseo');
    await userEvent.click(within(form).getByRole('button', { name: 'Registrar modificación' }));
    await waitFor(() => expect(cuerpoDe(srv, 'POST /gastos/presupuestos/p1/modificaciones')).toMatchObject({ tipo: 'TRASLADO', rubroOrigenId: 'r1', rubroDestinoId: 'r2', importe: '500.000', motivo: 'Refuerzo de aseo' }));
  });

  it('registrar una ejecución envía el importe y la referencia', async () => {
    const srv = servidor('CONTADOR', detalle({ estado: 'APROBADO', pendiente: '3000000', comprometido: '3000000' }));
    srv.manejadores['POST /gastos/solicitudes/s1/ejecuciones'] = ok;
    renderApp('/gastos/solicitudes/s1');
    const form = await screen.findByRole('form', { name: 'Registrar ejecución' });
    await userEvent.type(within(form).getByLabelText('Importe a ejecutar'), '1.000.000');
    await userEvent.type(within(form).getByLabelText('Referencia (factura, comprobante)'), 'FAC-1');
    await userEvent.click(within(form).getByRole('button', { name: 'Registrar ejecución' }));
    await waitFor(() => expect(cuerpoDe(srv, 'POST /gastos/solicitudes/s1/ejecuciones')).toMatchObject({ importe: '1.000.000', referencia: 'FAC-1' }));
  });

  it('la solicitud permite elegir proveedor y contrato', async () => {
    const srv = servidor();
    srv.manejadores['GET /documentos/catalogos'] = () => ({ status: 200, cuerpo: { propietarios: [], unidades: [], responsables: [{ id: 'u2', nombre: 'Sara Asistente' }] } });
    srv.manejadores['GET /contratos/proveedores'] = () => ({ status: 200, cuerpo: [{ id: 'pv1', nombre: 'Proveedor Demo', nit: '900', activo: true }] });
    srv.manejadores['GET /contratos?proveedorId=pv1'] = () => ({ status: 200, cuerpo: [{ id: 'ct1', numero: 'CT-1', estado: 'VIGENTE', estadoEfectivo: 'VIGENTE' }] });
    srv.manejadores['POST /gastos/solicitudes'] = () => ({ status: 201, cuerpo: { id: 's1' } });
    renderApp('/gastos');
    await screen.findByRole('table', { name: 'Matriz presupuestal por rubro' });
    await userEvent.click(screen.getByRole('button', { name: 'Nueva solicitud' }));
    const form = screen.getByRole('form', { name: 'Nueva solicitud de gasto' });
    await within(form).findByRole('option', { name: 'Proveedor Demo', hidden: true });
    await elegirOpcion(userEvent, within(form).getByLabelText('Rubro'), 'r2');
    await userEvent.type(within(form).getByLabelText('Importe (COP)'), '100.000');
    await elegirOpcion(userEvent, within(form).getByLabelText('Responsable'), 'u2');
    await userEvent.type(within(form).getByLabelText('Concepto'), 'Insumos');
    await elegirOpcion(userEvent, within(form).getByLabelText('Proveedor (opcional)'), 'pv1');
    await within(form).findByRole('option', { name: 'CT-1', hidden: true });
    await elegirOpcion(userEvent, within(form).getByLabelText('Contrato (opcional)'), 'ct1');
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(cuerpoDe(srv, 'POST /gastos/solicitudes')).toMatchObject({ proveedorId: 'pv1', contratoId: 'ct1', rubroId: 'r2' }));
  });

  it('la matriz muestra el presupuesto inicial y el historial lista los movimientos', async () => {
    const srv = servidor();
    srv.manejadores['GET /gastos/presupuestos/p1/movimientos'] = () => ({ status: 200, cuerpo: [
      { id: 'm1', fecha: '2026-12-06', tipo: 'EJECUCION', importe: '1000000.00', rubro: { codigo: '2', nombre: 'Aseo' }, solicitudId: 's1', solicitud: 'GAS-0001', referencia: 'FAC-1', motivo: null, actor: 'Carla Ruiz', reversada: false },
    ] });
    renderApp('/gastos');
    const tabla = await screen.findByRole('table', { name: 'Matriz presupuestal por rubro' });
    expect(within(tabla).getByRole('columnheader', { name: 'Inicial' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Historial' }));
    const hist = await screen.findByRole('table', { name: 'Historial de movimientos' });
    expect(within(hist).getByText('FAC-1')).toBeInTheDocument();
    expect(within(hist).getByRole('link', { name: 'GAS-0001' })).toHaveAttribute('href', '/gastos/solicitudes/s1');
  });

  it('con una vigencia aprobada se puede crear la siguiente y queda seleccionada', async () => {
    const srv = servidor();
    const nueva = { id: 'p2', vigencia: 2028, nombre: 'Presupuesto 2028', estado: 'BORRADOR' };
    srv.manejadores['POST /gastos/presupuestos'] = () => {
      srv.manejadores['GET /gastos/presupuestos'] = () => ({ status: 200, cuerpo: [matriz.presupuesto, nueva] });
      return { status: 201, cuerpo: { id: 'p2' } };
    };
    renderApp('/gastos');
    const form = await screen.findByRole('form', { name: 'Nueva vigencia' });
    await userEvent.type(within(form).getByLabelText('Año de la vigencia'), '2028');
    await userEvent.type(within(form).getByLabelText('Nombre del presupuesto'), 'Presupuesto 2028');
    await userEvent.click(within(form).getByRole('button', { name: 'Crear vigencia' }));
    await waitFor(() => expect((screen.getByRole('combobox', { name: 'Vigencia' }) as HTMLInputElement).value).toContain('2028'));
  });
});
