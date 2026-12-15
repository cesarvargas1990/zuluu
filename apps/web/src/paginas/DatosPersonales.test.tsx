import { elegirOpcion } from '@/test/combo';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const solicitud = {
  id: 's1',
  titular: 'Persona Ficticia',
  documento: '000111',
  tipo: 'CONSULTA',
  estado: 'RECIBIDA',
  detalle: 'Copia de datos',
  fechaRecibida: '2026-12-14',
  fechaLimite: '2026-12-28',
  prorrogada: false,
  respuesta: null,
};

describe('datos personales', () => {
  it('lista las solicitudes con su plazo y registra la respuesta', async () => {
    const s = servidorFalso({
      'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
      'GET /auth/yo': () => ({ status: 200, cuerpo: yoDe() }),
      'GET /datos-personales/solicitudes': () => ({ status: 200, cuerpo: [solicitud] }),
      'GET /datos-personales/textos': () => ({
        status: 200,
        cuerpo: {
          version: 'borrador',
          politica: 'Texto de política',
          autorizacion: 'Texto de autorización',
          aprobadoPor: null,
        },
      }),
      'GET /datos-personales/autorizaciones': () => ({ status: 200, cuerpo: [] }),
      'PATCH /datos-personales/solicitudes/s1': () => ({ status: 200, cuerpo: solicitud }),
    });
    renderApp('/datos-personales');
    expect(await screen.findByText('Persona Ficticia')).toBeInTheDocument();
    expect(
      await screen.findByText('Versión borrador · pendiente de aprobación'),
    ).toBeInTheDocument();
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: 'Gestionar solicitud de Persona Ficticia' }));
    await elegirOpcion(u, screen.getByLabelText('Nuevo estado'), 'ATENDIDA');
    await u.type(screen.getByLabelText('Respuesta al titular'), 'Se entregó copia');
    await u.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(s.llamadas.find((l) => l.clave.startsWith('PATCH'))?.cuerpo).toEqual({
        estado: 'ATENDIDA',
        respuesta: 'Se entregó copia',
      }),
    );
  });
});
