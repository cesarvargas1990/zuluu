import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configurarCliente } from './cliente';
import { reservasApi } from './reservas';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () =>
    new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fetchMock);
  configurarCliente({
    obtenerToken: () => 'token-prueba',
    obtenerCondominio: () => 'condominio-prueba',
    renovar: async () => false,
    alTerminarSesion: () => {},
  });
});

describe('reservasApi zonas', () => {
  it('envía capacidad, duraciones y anticipaciones como números al crear y editar', async () => {
    const datosZona = {
      nombre: 'Salón de prueba',
      capacidad: '20',
      duracionMinMin: '60',
      duracionMaxMin: '240',
      anticipacionMinDias: '0',
      anticipacionMaxDias: '365',
      tarifa: '0',
      deposito: '0',
    };

    await reservasApi.crearZona(datosZona);
    await reservasApi.actualizarZona('zona-1', { capacidad: '25', duracionMaxMin: '300' });

    const cuerpoCrear = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const cuerpoEditar = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(cuerpoCrear).toMatchObject({
      capacidad: 20,
      duracionMinMin: 60,
      duracionMaxMin: 240,
      anticipacionMinDias: 0,
      anticipacionMaxDias: 365,
    });
    expect(cuerpoEditar).toEqual({ capacidad: 25, duracionMaxMin: 300 });
  });

  it('envía asistentes como número y la aceptación como booleano al radicar', async () => {
    await reservasApi.radicar({
      zonaId: 'zona-1',
      solicitante: 'Residente de prueba',
      fecha: '2026-12-10',
      horaInicio: '10:00',
      horaFin: '11:00',
      asistentes: '5',
      aceptoCondiciones: 'on',
    });

    const cuerpo = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(cuerpo).toMatchObject({ asistentes: 5, aceptoCondiciones: true });
  });
});
