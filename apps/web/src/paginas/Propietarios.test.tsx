import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { elegirOpcion } from '@/test/combo';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const fila = (n: number, extra: Record<string, unknown> = {}) => ({ fila: n, unidadDesconocida: true, datos: { nombre: `Persona ${n}`, unidad: `10${n}-1`, tipoUnidad: '' }, alertas: ['Código nuevo: indique tipoUnidad VILLA o LOTE para crearlo automáticamente'], ...extra });
const vacia = () => ({ status: 200, cuerpo: [] });

describe('Importación de propietarios', () => {
  it('muestra quién preparó y permite decidir si las unidades nuevas sin tipo son villa o lote', async () => {
    servidorFalso({
      'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
      'GET /auth/yo': () => ({ status: 200, cuerpo: yoDe({ condominios: [{ condominioId: 'c1', razonSocial: 'Villa Uno', rol: 'ADMINISTRADOR' }], mfa: { requerido: false, configurado: true, verificado: true } }) }),
      'GET /propietarios?buscar=&estado=todos': vacia,
      'GET /unidades?buscar=&estado=todas': vacia,
      'GET /titularidades': vacia,
      'GET /importaciones/pendientes': () => ({ status: 200, cuerpo: [{ id: 'i1', archivo: 'lista.xlsx', resumen: { total: 2, conAlertas: 2, sinAlertas: 0 }, creadaPor: 'Ana Ejemplo', creadaEn: '2026-12-13T10:00:00Z' }] }),
      'GET /importaciones/i1': () => ({ status: 200, cuerpo: { id: 'i1', archivo: 'lista.xlsx', estado: 'PENDIENTE_REVISION', creadaPor: 'u', creadaEn: '2026-12-13T10:00:00Z', filas: [fila(2), fila(3)], resumen: { total: 2, conAlertas: 2, sinAlertas: 0 } } }),
    });
    renderApp('/propietarios');
    const u = userEvent.setup();
    expect(await screen.findByText('Ana Ejemplo')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Revisar' }));
    const aprobar = await screen.findByRole('button', { name: 'Aprobar e importar' });
    expect(aprobar).toBeDisabled();
    await elegirOpcion(u, screen.getByLabelText(/2 unidades nuevas no dicen/), 'VILLA');
    expect(aprobar).toBeEnabled();
    expect(screen.getByText(/Se aplicarán 2 filas; 0 quedarán pendientes/)).toBeInTheDocument();
  });

  it('muestra el dato actual y el nuevo, y permite no actualizar', async () => {
    const cambia = { fila: 2, datos: { nombre: 'Persona 2', unidad: '102-1' }, alertas: [], cambios: [{ campo: 'numeroDocumento', antes: '', despues: '123' }], sinCambios: false };
    const igual = { fila: 3, datos: { nombre: 'Persona 3', unidad: '103-1' }, alertas: [], cambios: [], sinCambios: true };
    servidorFalso({
      'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
      'GET /auth/yo': () => ({ status: 200, cuerpo: yoDe({ condominios: [{ condominioId: 'c1', razonSocial: 'Villa Uno', rol: 'ADMINISTRADOR' }], mfa: { requerido: false, configurado: true, verificado: true } }) }),
      'GET /propietarios?buscar=&estado=todos': vacia,
      'GET /unidades?buscar=&estado=todas': vacia,
      'GET /titularidades': vacia,
      'GET /importaciones/pendientes': () => ({ status: 200, cuerpo: [{ id: 'i1', archivo: 'lista.xlsx', resumen: { total: 2, conAlertas: 0, sinAlertas: 2 }, creadaPor: 'Ana Ejemplo', creadaEn: '2026-12-13T10:00:00Z' }] }),
      'GET /importaciones/i1': () => ({ status: 200, cuerpo: { id: 'i1', archivo: 'lista.xlsx', estado: 'PENDIENTE_REVISION', creadaPor: 'u', creadaEn: '2026-12-13T10:00:00Z', filas: [cambia, igual], resumen: { total: 2, conAlertas: 0, sinAlertas: 2 } } }),
    });
    renderApp('/propietarios');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Revisar' }));
    expect(await screen.findByText('Número de documento: (vacío) → 123')).toBeInTheDocument();
    expect(screen.getByText('Ya está registrado')).toBeInTheDocument();
    const aprobar = screen.getByRole('button', { name: 'Aprobar e importar' });
    expect(aprobar).toBeEnabled();
    await u.click(screen.getByLabelText(/Actualizar los datos de propietarios/));
    expect(aprobar).toBeDisabled();
  });
});
