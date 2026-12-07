import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const periodo = {
  id: 'p1', periodo: '2026-12', fechaCorte: '2026-12-10', fechaVencimiento: '2026-12-30',
  estado: 'BORRADORES_GENERADOS', conceptos: [], _count: { cuentas: 1 },
};
const cuenta = {
  id: 'c1', numero: 'CC-000123', estado: 'EMITIDO', version: 1, pdfDisponible: true,
  periodo: '2026-12', fechaCorte: '2026-12-10', fechaVencimiento: '2026-12-30', total: '125000',
  unidad: { codigo: 'V-204', tipo: 'VILLA', titularidades: [] },
  snapshot: {
    propietarios: [{ id: 'prop1', nombre: 'Titular Ficticio', correo: 'titular@demo.test' }],
    lineas: [], observaciones: [],
  },
  emitidoEn: '2026-12-10T15:00:00Z', aprobadoEn: '2026-12-10T14:00:00Z',
  envios: [{ id: 'e1', canal: 'CORREO', destinatario: 'titular@demo.test', estado: 'ENVIADO', detalle: 'Aceptado', createdAt: '2026-12-10T15:01:00Z' }],
};

function servidor() {
  const resultado = { periodos: [periodo], cuentas: [cuenta] };
  return servidorFalso({
    'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
    'GET /auth/yo': () => ({
      status: 200,
      cuerpo: yoDe({
        mfa: { requerido: true, configurado: true, verificado: true },
        condominios: [{ condominioId: 'c1', razonSocial: 'Condominio Ficticio', rol: 'ADMINISTRADOR' }],
      }),
    }),
    'GET /cuentas-cobro': () => ({ status: 200, cuerpo: resultado }),
    'GET /cuentas-cobro?buscar=V-204': () => ({ status: 200, cuerpo: resultado }),
    'GET /propietarios/unidades?buscar=&estado=activas': () => ({ status: 200, cuerpo: [] }),
  });
}

beforeEach(() => localStorage.clear());

describe('Cuentas de cobro', () => {
  it('muestra etiquetas de envío aceptado y periodo legibles, y consulta el filtro en el API', async () => {
    const s = servidor();
    renderApp('/cuentas-cobro');
    expect(await screen.findByRole('option', { name: '2026-12 · En revisión', hidden: true })).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByText('Historial y envíos'));
    expect(await screen.findByText('Aceptado por el servidor de correo')).toBeInTheDocument();
    const busqueda = screen.getByRole('textbox', { name: 'Buscar por unidad, periodo o estado' });
    await user.type(busqueda, 'V-204');
    expect(await screen.findByText('Aceptado por el servidor de correo')).toBeInTheDocument();
    expect(s.llamadas.some((llamada) => llamada.clave === 'GET /cuentas-cobro?buscar=V-204')).toBe(true);
  });

  it('sin datos muestra estados vacíos, nunca lotes ni documentos inventados', async () => {
    const s = servidor();
    s.manejadores['GET /cuentas-cobro'] = () => ({ status: 200, cuerpo: { periodos: [], cuentas: [] } });
    renderApp('/cuentas-cobro');
    const user = userEvent.setup();
    expect(await screen.findByText('Aún no hay periodos configurados.')).toBeInTheDocument();
    for (const pestana of ['Vista previa', 'Historial y envíos']) {
      await user.click(screen.getByText(pestana));
      expect(document.body.textContent).not.toMatch(/demo|ilustrativ/i);
    }
    expect(screen.getByText('Aún no hay cuentas de cobro.')).toBeInTheDocument();
  });

  it('avisa que el correo se envía de verdad y solo lo envía al confirmar', async () => {
    const s = servidor();
    s.manejadores['POST /cuentas-cobro/c1/envios'] = () => ({ status: 201, cuerpo: { estado: 'ENVIADO' } });
    renderApp('/cuentas-cobro');
    const user = userEvent.setup();
    await user.click(await screen.findByText('Historial y envíos'));
    await user.click(await screen.findByRole('button', { name: 'Enviar por correo' }));
    const dialogo = screen.getByRole('dialog');
    expect(dialogo).toHaveTextContent('Se enviará un correo con el PDF');
    expect(s.llamadas.some((l) => l.clave === 'POST /cuentas-cobro/c1/envios')).toBe(false);
    expect(within(dialogo).getByLabelText('Correo del propietario')).toHaveValue('titular@demo.test');
    await user.click(within(dialogo).getByRole('button', { name: 'Enviar correo' }));
    await waitFor(() =>
      expect(s.llamadas.find((l) => l.clave === 'POST /cuentas-cobro/c1/envios')?.cuerpo).toEqual({
        canal: 'CORREO', destinatario: 'titular@demo.test',
      }),
    );
  });

  it('anular pide una justificación en un diálogo y la envía', async () => {
    const s = servidor();
    s.manejadores['POST /cuentas-cobro/c1/anular'] = () => ({ status: 201, cuerpo: {} });
    renderApp('/cuentas-cobro');
    const user = userEvent.setup();
    await user.click(await screen.findByText('Historial y envíos'));
    await user.click(await screen.findByRole('button', { name: 'Anular' }));
    const dialogo = screen.getByRole('dialog');
    await user.click(within(dialogo).getByRole('button', { name: 'Anular cuenta' }));
    expect(s.llamadas.some((l) => l.clave === 'POST /cuentas-cobro/c1/anular')).toBe(false);
    await user.type(within(dialogo).getByLabelText('Justificación'), 'Error en el valor facturado');
    await user.click(within(dialogo).getByRole('button', { name: 'Anular cuenta' }));
    await waitFor(() =>
      expect(s.llamadas.find((l) => l.clave === 'POST /cuentas-cobro/c1/anular')?.cuerpo).toEqual({
        motivo: 'Error en el valor facturado',
      }),
    );
  });
});
