import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configurarCliente } from './cliente';
import { reglamentoApi } from './reglamento';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response('{}', { status: 201, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  configurarCliente({
    obtenerToken: () => 'token-prueba',
    obtenerCondominio: () => 'condominio-prueba',
    renovar: async () => false,
    alTerminarSesion: () => {},
  });
});

describe('reglamentoApi', () => {
  it('omite campos opcionales vacíos al radicar un caso', async () => {
    await reglamentoApi.radicar({
      unidadId: '',
      involucrados: 'Residente de prueba',
      hechos: 'Hechos ficticios suficientemente largos.',
      fechaHechos: '2026-12-06',
      articuloId: 'articulo-prueba',
    });

    const cuerpo = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(cuerpo).toEqual({
      involucrados: 'Residente de prueba',
      hechos: 'Hechos ficticios suficientemente largos.',
      fechaHechos: '2026-12-06',
      articuloId: 'articulo-prueba',
    });
  });
});
