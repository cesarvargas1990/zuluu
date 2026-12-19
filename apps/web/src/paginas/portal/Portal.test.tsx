import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { EstadoCuentaPortal, YoPortal } from '@/api/portal';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const sesion = (rol: 'PROPIETARIO' | 'ADMINISTRADOR' = 'PROPIETARIO') => ({
  'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
  'GET /auth/yo': () => ({
    status: 200,
    cuerpo: yoDe({
      nombre: 'Ana Demo',
      condominios: [{ condominioId: 'c1', razonSocial: 'Majagua Demo', rol }],
      mfa: { requerido: false, configurado: false, verificado: false },
    }),
  }),
});

const portalYo = (perfil: 'PROPIETARIO' | 'RESIDENTE', capacidades: string[]): YoPortal => ({
  copropiedad: { razonSocial: 'Majagua Demo', logoData: null, colorPrimario: null, membrete: null },
  unidades: [{ unidadId: 'u1', codigo: 'Villa 01', tipo: 'VILLA', perfil, capacidades: capacidades as never }],
  mediosPago: [{ nombre: 'Bancolombia', instrucciones: 'Cuenta demo 000' }],
  enlacePago: null,
});

const cuenta: EstadoCuentaPortal = {
  corte: '2026-12-11',
  unidad: { id: 'u1', codigo: 'Villa 01', tipo: 'VILLA' },
  totales: { cargos: 500000, pagos: 0, saldo: 500000, vencido: 500000, saldoAFavor: 0 },
  obligaciones: [{ id: 'o1', numeroVisible: 'OBL-00001', concepto: 'CUOTA_ADMINISTRACION', periodo: '2026-10', descripcion: null, fechaVencimiento: '2026-10-10', valor: 500000, saldo: 500000, vencida: true }],
  movimientos: [],
  pagosEnRevision: [],
};

const TODAS = ['estado_cuenta', 'reportar_pago', 'pqrs', 'reservas', 'visitantes', 'comunicados'];

describe('Portal del propietario', () => {
  it('aterriza en su portal y el menú solo muestra su sección', async () => {
    servidorFalso({
      ...sesion(),
      'GET /portal/yo': () => ({ status: 200, cuerpo: portalYo('PROPIETARIO', TODAS) }),
      'GET /portal/novedades': () => ({ status: 200, cuerpo: [{ tipo: 'VENCIMIENTO', titulo: 'Obligación vencida · Villa 01 · 2026-10', detalle: 'Saldo pendiente $500000', fecha: '2026-10-10', ruta: '/portal/cuenta' }] }),
    });
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Hola, Ana' })).toBeInTheDocument();
    expect(await screen.findByText(/Obligación vencida · Villa 01/)).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: /principal|menú/i });
    expect(within(menu).getByRole('link', { name: /Estado de cuenta/ })).toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: /Pagos y recaudos/ })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: /Auditoría/ })).not.toBeInTheDocument();
  });

  it('muestra el saldo y sube el comprobante en el mes elegido, con archivo obligatorio', async () => {
    let enviado: unknown;
    servidorFalso({
      ...sesion(),
      'GET /portal/yo': () => ({ status: 200, cuerpo: portalYo('PROPIETARIO', TODAS) }),
      'GET /portal/unidades/u1/estado-cuenta': () => ({ status: 200, cuerpo: cuenta }),
      'GET /portal/unidades/u1/pagos': () => ({ status: 200, cuerpo: [] }),
      'GET /portal/unidades/u1/meses': () => ({ status: 200, cuerpo: [
        { periodo: '2026-10', cuota: { valor: 500000, saldo: 500000, vencida: true }, comprobantes: [] },
        { periodo: '2026-09', cuota: null, comprobantes: [] },
      ] }),
      'POST /portal/pagos': (c) => {
        enviado = c;
        return { status: 201, cuerpo: { id: 'r1' } };
      },
    });
    renderApp('/portal/cuenta');
    const u = userEvent.setup();
    expect(await screen.findByText('Saldo pendiente')).toBeInTheDocument();
    expect((await screen.findAllByText('$ 500.000')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Vencida')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Reportar un pago/ })).not.toBeInTheDocument();
    await u.click(await screen.findByRole('button', { name: 'Subir comprobante de Octubre 2026' }));
    expect(screen.getByText(/Cuenta demo 000/)).toBeInTheDocument();
    await u.type(screen.getByLabelText('Valor pagado'), '200.000');
    await u.type(screen.getByLabelText(/Referencia/), 'REF-1');
    await u.click(screen.getByRole('button', { name: 'Enviar comprobante' }));
    expect(await screen.findByText('Seleccione el comprobante.')).toBeInTheDocument();
    expect(enviado).toBeUndefined();
    await u.upload(screen.getByLabelText(/Comprobante \(imagen/), new File(['%PDF'], 'pago.pdf', { type: 'application/pdf' }));
    await u.click(screen.getByRole('button', { name: 'Enviar comprobante' }));
    expect(await screen.findByText(/Recibimos su comprobante de Octubre 2026/)).toBeInTheDocument();
    expect(enviado).toMatchObject({ unidadId: 'u1', periodo: '2026-10', valor: '200.000', medio: 'TRANSFERENCIA', referencia: 'REF-1' });
  });

  it('un residente no tiene estado de cuenta: ve el aviso y no se consulta la cartera', async () => {
    let consultas = 0;
    servidorFalso({
      ...sesion(),
      'GET /portal/yo': () => ({ status: 200, cuerpo: portalYo('RESIDENTE', ['pqrs', 'reservas', 'visitantes', 'comunicados']) }),
      'GET /portal/unidades/u1/estado-cuenta': () => { consultas++; return { status: 200, cuerpo: cuenta }; },
    });
    renderApp('/portal/cuenta');
    expect(await screen.findByText(/Su perfil no tiene habilitada esta sección/)).toBeInTheDocument();
    expect(consultas).toBe(0);
  });

  it('radica una solicitud con clave de idempotencia y muestra su código', async () => {
    let cuerpo: { claveIdempotencia?: string } = {};
    servidorFalso({
      ...sesion(),
      'GET /portal/yo': () => ({ status: 200, cuerpo: portalYo('PROPIETARIO', TODAS) }),
      'GET /portal/pqrs': () => ({ status: 200, cuerpo: [] }),
      'POST /portal/pqrs': (c) => { cuerpo = c as typeof cuerpo; return { status: 201, cuerpo: { id: 'p1', codigo: 'PQRS-0007' } }; },
    });
    renderApp('/portal/pqrs');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: /Nueva solicitud/ }));
    await u.type(screen.getByLabelText('Asunto'), 'Ruido');
    await u.type(screen.getByLabelText('Descripción'), 'Ruido en la noche');
    await u.click(screen.getByRole('button', { name: 'Radicar' }));
    expect(await screen.findByText('PQRS-0007')).toBeInTheDocument();
    expect(cuerpo.claveIdempotencia?.length).toBeGreaterThanOrEqual(8);
  });
});

describe('Portal · rutas protegidas', () => {
  it('el personal no entra al portal', async () => {
    servidorFalso({ ...sesion('ADMINISTRADOR') });
    renderApp('/portal');
    expect(await screen.findByText('No tiene acceso a esta sección')).toBeInTheDocument();
  });

  it('el propietario no entra a módulos internos', async () => {
    servidorFalso({ ...sesion() , 'GET /portal/yo': () => ({ status: 200, cuerpo: portalYo('PROPIETARIO', TODAS) }) });
    renderApp('/recaudos');
    expect(await screen.findByText('No tiene acceso a esta sección')).toBeInTheDocument();
  });

  it('Pagar en línea abre la pasarela configurada en una pestaña nueva; sin enlace avisa', async () => {
    let enlace: string | null = 'https://pagos.ejemplo.test/convenio';
    servidorFalso({
      ...sesion(),
      'GET /portal/yo': () => ({ status: 200, cuerpo: { ...portalYo('PROPIETARIO', TODAS), enlacePago: enlace } }),
    });
    renderApp('/portal/pagar');
    const ir = await screen.findByRole('link', { name: /Ir a pagar/ });
    expect(ir).toHaveAttribute('href', 'https://pagos.ejemplo.test/convenio');
    expect(ir).toHaveAttribute('target', '_blank');
    expect(ir).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.getByRole('link', { name: 'Pagar en línea' })).toBeInTheDocument();
    enlace = null;
  });

  it('sin enlace configurado muestra que el pago en línea no está disponible', async () => {
    servidorFalso({
      ...sesion(),
      'GET /portal/yo': () => ({ status: 200, cuerpo: portalYo('PROPIETARIO', TODAS) }),
    });
    renderApp('/portal/pagar');
    expect(await screen.findByText('Pago en línea no disponible')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ir a pagar/ })).not.toBeInTheDocument();
  });

  it('con enlace de pago configurado, Pagar en línea aparece en el inicio y en el estado de cuenta', async () => {
    servidorFalso({
      ...sesion(),
      'GET /portal/yo': () => ({ status: 200, cuerpo: { ...portalYo('PROPIETARIO', TODAS), enlacePago: 'https://pagos.ejemplo.test/convenio' } }),
      'GET /portal/novedades': () => ({ status: 200, cuerpo: [] }),
    });
    renderApp('/portal');
    await screen.findByText('Mis unidades');
    expect(screen.getAllByRole('link', { name: /Pagar en línea/ }).length).toBeGreaterThanOrEqual(2);
  });
});
