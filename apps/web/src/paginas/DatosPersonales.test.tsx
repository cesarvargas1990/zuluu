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
          politicaFinal: null,
          autorizacionFinal: null,
          valores: { 'copropiedad.nombre': 'Conjunto Ficticio' },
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

  it('edita los textos con el editor visual, variables y vista previa', async () => {
    const s = servidorFalso({
      'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
      'GET /auth/yo': () => ({ status: 200, cuerpo: yoDe() }),
      'GET /datos-personales/solicitudes': () => ({ status: 200, cuerpo: [] }),
      'GET /datos-personales/autorizaciones': () => ({ status: 200, cuerpo: [] }),
      'GET /datos-personales/textos': () => ({
        status: 200,
        cuerpo: {
          version: 'borrador',
          politica: 'Responsable: {{copropiedad.nombre}}, a quien corresponde tratar los datos personales.',
          autorizacion: 'Autorizo el tratamiento de mis datos.',
          aprobadoPor: null,
          politicaFinal: null,
          autorizacionFinal: null,
          valores: { 'copropiedad.nombre': 'Conjunto Ficticio' },
        },
      }),
      'POST /datos-personales/textos': () => ({ status: 201, cuerpo: {} }),
    });
    renderApp('/datos-personales');
    const vista = await screen.findByRole('region', { name: 'Vista previa' });
    expect(vista).toHaveTextContent('Responsable: Conjunto Ficticio');
    expect(await screen.findAllByRole('toolbar', { name: 'Formato del texto' }, { timeout: 10000 })).not.toHaveLength(0);
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: 'NIT' }));
    await screen.findByText('Antes de aprobar falta completar: NIT.');
    await u.type(screen.getByLabelText('Nueva versión'), 'v1');
    await u.click(screen.getByRole('button', { name: 'Guardar versión' }));
    await waitFor(() =>
      expect(s.llamadas.find((l) => l.clave.startsWith('POST /datos-personales/textos'))?.cuerpo).toMatchObject({
        version: 'v1',
        politica: expect.stringContaining('{{copropiedad.nit}}'),
      }),
    );
  }, 20000);
});
