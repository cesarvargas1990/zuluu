import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const yoSuper = yoDe({
  id: 'sa',
  esSuperadmin: true,
  mfa: { requerido: true, configurado: true, verificado: true },
  condominios: [],
});

describe('panel de respaldos', () => {
  it('muestra alertas e historial y solicita un respaldo con motivo', async () => {
    const s = servidorFalso({
      'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
      'GET /auth/yo': () => ({ status: 200, cuerpo: yoSuper }),
      'GET /admin/respaldos': () => ({
        status: 200,
        cuerpo: {
          politica: { frecuenciaHoras: 24, diarios: 7, semanales: 4, mensuales: 12 },
          destinos: { correo: '', s3Uri: '', s3Endpoint: '', latidoUrl: '' },
          rpoHoras: 24,
          rtoHoras: 8,
          pendiente: null,
          alertas: [{ codigo: 'FALLO', mensaje: 'La última ejecución falló.' }],
          ejecuciones: [
            {
              id: '1',
              tipo: 'RESPALDO',
              origen: 'AUTOMATICO',
              inicio: '2026-12-14T02:00:00Z',
              fin: '2026-12-14T02:01:00Z',
              resultado: 'FALLIDO',
              tamanoBytes: null,
              destino: null,
              operador: 'cron',
              motivo: null,
              detalle: 'sin espacio',
            },
          ],
        },
      }),
      'POST /admin/respaldos/solicitudes': () => ({ status: 201, cuerpo: {} }),
    });
    renderApp('/admin/respaldos');
    expect(await screen.findByText('La última ejecución falló.')).toBeInTheDocument();
    expect(screen.getByText('Fallido')).toBeInTheDocument();
    const u = userEvent.setup();
    s.manejadores['PATCH /admin/respaldos/destinos'] = () => ({ status: 200, cuerpo: {} });
    await u.type(screen.getByLabelText('Correo que recibe la copia cifrada'), 'copias@demo.test');
    await u.click(screen.getByRole('button', { name: 'Guardar destinos' }));
    await waitFor(() =>
      expect(
        s.llamadas.find((l) => l.clave === 'PATCH /admin/respaldos/destinos')?.cuerpo,
      ).toMatchObject({ correo: 'copias@demo.test' }),
    );
    await u.type(screen.getByLabelText('Motivo del respaldo manual'), 'Antes de desplegar');
    await u.click(screen.getByRole('button', { name: 'Solicitar respaldo' }));
    await waitFor(() =>
      expect(
        s.llamadas.find((l) => l.clave === 'POST /admin/respaldos/solicitudes')?.cuerpo,
      ).toEqual({ motivo: 'Antes de desplegar' }),
    );
  });
});
