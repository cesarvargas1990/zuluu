import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

describe('Inicio con condominio', () => {
  it('muestra el condominio junto al nombre de la villa en el encabezado y en la tarjeta', async () => {
    servidorFalso({
      'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
      'GET /auth/yo': () => ({
        status: 200,
        cuerpo: yoDe({
          condominios: [{ condominioId: 'c1', razonSocial: 'Villa 1', grupoNombre: 'Majagua Villa Campestre', rol: 'ADMINISTRADOR' }],
          mfa: { requerido: false, configurado: true, verificado: true },
        }),
      }),
    });
    renderApp('/');
    expect((await screen.findAllByText('Majagua Villa Campestre · Villa 1')).length).toBeGreaterThan(0);
    expect(screen.getByText('Condominio')).toBeInTheDocument();
    expect(screen.getByText('Copropiedad: Villa 1')).toBeInTheDocument();
  });

  it('si el condominio y la copropiedad se llaman igual, el nombre aparece una sola vez', async () => {
    servidorFalso({
      'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
      'GET /auth/yo': () => ({
        status: 200,
        cuerpo: yoDe({
          condominios: [{ condominioId: 'c1', razonSocial: 'Majagua Villa Campestre', grupoNombre: 'Majagua Villa Campestre', rol: 'ADMINISTRADOR' }],
          mfa: { requerido: false, configurado: true, verificado: true },
        }),
      }),
    });
    renderApp('/');
    expect((await screen.findAllByText('Majagua Villa Campestre')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Majagua Villa Campestre · Majagua Villa Campestre/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Copropiedad: /)).not.toBeInTheDocument();
  });
});
