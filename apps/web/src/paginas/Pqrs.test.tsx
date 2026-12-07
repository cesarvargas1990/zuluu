import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DetallePqrs, FilaPqrs } from '@/api/pqrs';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';
import { elegirOpcion } from '@/test/combo';

const yo = (rol: 'ADMINISTRADOR' | 'CONTADOR') =>
  yoDe({
    id: 'u1', nombre: 'Ana Gómez', mfa: { requerido: true, configurado: true, verificado: true },
    condominios: [{ condominioId: 'c1', razonSocial: 'Las Palmas', rol }],
  });

const fila: FilaPqrs = {
  id: 'p1', numero: 1, codigo: 'PQRS-0001', tipo: 'QUEJA', canal: 'WEB', asunto: 'Ruido en la piscina', estado: 'RADICADA', prioridad: 'MEDIA',
  solicitante: 'Residente Ficticio', unidad: 'Villa 7', fechaRadicacion: '2026-12-01', fechaVencimiento: null, responsableId: null, responsable: null, vencimiento: 'SIN_PLAZO',
};
const detalle: DetallePqrs = {
  id: 'p1', codigo: 'PQRS-0001', tipo: 'QUEJA', canal: 'WEB', asunto: 'Ruido en la piscina', descripcion: 'Hay ruido después de las 10 pm.', estado: 'EN_GESTION', prioridad: 'MEDIA',
  solicitanteNombre: 'Residente Ficticio', solicitanteCorreo: 'residente@demo.test', solicitanteTelefono: null, unidad: 'Villa 7',
  fechaRadicacion: '2026-12-01', fechaVencimiento: '2026-12-08', plazoDias: 5, vencimiento: 'PROXIMO', responsableId: 'u1', responsable: 'Ana Gómez',
  evidenciaCierre: null, fechaCierre: null, expedienteDigitalId: 'd1', asignaciones: [],
  actuaciones: [{ id: 'a1', tipo: 'RADICACION', descripcion: 'Solicitud radicada por canal WEB.', createdAt: '2026-12-01T10:00:00.000Z' }],
  respuestas: [{ id: 'r1', version: 1, canal: 'CORREO', contenido: 'Intento de respuesta', estado: 'FALLIDA', evidencia: null, detalle: 'El servidor de correo no aceptó el mensaje.', createdAt: '2026-12-02T10:00:00.000Z' }],
};

function servidor(rol: 'ADMINISTRADOR' | 'CONTADOR' = 'ADMINISTRADOR') {
  return servidorFalso({
    'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
    'GET /auth/yo': () => ({ status: 200, cuerpo: yo(rol) }),
    'GET /pqrs/tablero': () => ({ status: 200, cuerpo: { total: 4, porEstado: {}, vencimientos: { SIN_PLAZO: 1, VENCIDO: 2, PROXIMO: 1, EN_PLAZO: 0 }, sinResponsable: 3 } }),
    'GET /pqrs/casos': () => ({ status: 200, cuerpo: [fila] }),
    'GET /pqrs/plazos': () => ({ status: 200, cuerpo: [] }),
    'GET /pqrs/festivos': () => ({ status: 200, cuerpo: [] }),
    'GET /documentos/catalogos': () => ({ status: 200, cuerpo: { propietarios: [], unidades: [], responsables: [{ id: 'u1', nombre: 'Ana Gómez', roles: ['ADMINISTRADOR'] }] } }),
    'GET /pqrs/casos/p1': () => ({ status: 200, cuerpo: detalle }),
  });
}

beforeEach(() => localStorage.clear());

describe('PQRS', () => {
  it('quien no tiene el rol ve "No tiene acceso" y no el enlace', async () => {
    servidor('CONTADOR');
    renderApp('/pqrs');
    expect(await screen.findByRole('heading', { name: 'No tiene acceso a esta sección' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'PQRS' })).not.toBeInTheDocument();
  });

  it('muestra indicadores y la lista con "Sin plazo definido" en texto', async () => {
    servidor();
    renderApp('/pqrs');
    const celda = (await screen.findByText('Ruido en la piscina')).closest('tr')!;
    expect(within(celda).getByText('Sin plazo definido')).toBeInTheDocument();
    expect(within(celda).getByText('Sin asignar')).toBeInTheDocument();
    expect(screen.getByText('Próximas a vencer')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'PQRS' })).toBeInTheDocument();
  });

  it('radica una solicitud con clave de idempotencia y muestra el código de seguimiento una vez', async () => {
    const s = servidor();
    s.manejadores['POST /pqrs/casos'] = () => ({ status: 201, cuerpo: { id: 'p2', codigo: 'PQRS-0002', codigoSeguimiento: 'ABC1234567', mensaje: 'Solicitud radicada correctamente' } });
    renderApp('/pqrs');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nueva solicitud' }));
    await elegirOpcion(u, await screen.findByLabelText('Tipo'), 'RECLAMO');
    await u.type(screen.getByLabelText('Nombre del solicitante'), 'Residente Ficticio');
    await u.type(screen.getByLabelText('Asunto'), 'Cobro duplicado');
    await u.type(screen.getByLabelText('Descripción'), 'Me cobraron dos veces.');
    await u.click(screen.getByRole('button', { name: 'Radicar solicitud' }));
    expect(await screen.findByText(/Solicitud radicada correctamente/)).toBeInTheDocument();
    expect(screen.getByText('ABC1234567')).toBeInTheDocument();
    const cuerpo = s.llamadas.find((l) => l.clave === 'POST /pqrs/casos')?.cuerpo as Record<string, unknown>;
    expect(cuerpo).toMatchObject({ tipo: 'RECLAMO', asunto: 'Cobro duplicado', solicitanteNombre: 'Residente Ficticio' });
    expect(String(cuerpo.claveIdempotencia).length).toBeGreaterThanOrEqual(8);
  });

  it('el detalle avisa que está próxima a vencer y muestra la respuesta fallida sin cerrar', async () => {
    servidor();
    renderApp('/pqrs/p1');
    expect(await screen.findByRole('heading', { name: /PQRS-0001 · Ruido en la piscina/ })).toBeInTheDocument();
    expect(screen.getByText('La solicitud está próxima a vencer.')).toBeInTheDocument();
    expect(screen.getByText('Fallida')).toBeInTheDocument();
    expect(screen.getByText('El servidor de correo no aceptó el mensaje.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cerrar solicitud' })).not.toBeInTheDocument();
  });

  it('si el envío de la respuesta falla muestra "No se pudo enviar la respuesta"', async () => {
    const s = servidor();
    s.manejadores['POST /pqrs/casos/p1/respuestas'] = () => ({ status: 201, cuerpo: { estado: 'FALLIDA', version: 2, mensaje: 'No se pudo enviar la respuesta' } });
    renderApp('/pqrs/p1');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Respuesta'), 'Ya atendimos su solicitud.');
    await u.click(screen.getByRole('button', { name: 'Enviar respuesta' }));
    expect(await screen.findByText('No se pudo enviar la respuesta')).toBeInTheDocument();
  });

  it('asigna el caso con los datos capturados antes de limpiar el formulario', async () => {
    const s = servidor();
    s.manejadores['GET /pqrs/casos/p1'] = () => ({
      status: 200,
      cuerpo: { ...detalle, estado: 'RADICADA', responsableId: null, responsable: null },
    });
    s.manejadores['POST /pqrs/casos/p1/asignar'] = () => ({ status: 201, cuerpo: { id: 'asig-1' } });
    renderApp('/pqrs/p1');
    const u = userEvent.setup();
    await screen.findByRole('heading', { name: /PQRS-0001 · Ruido en la piscina/ });
    await elegirOpcion(u, screen.getByLabelText('Responsable', { exact: true }), 'u1');
    await u.type(screen.getByLabelText('Motivo', { exact: true }), 'Asignación de prueba');
    await u.click(screen.getByRole('button', { name: 'Asignar' }));

    const cuerpo = s.llamadas.find((l) => l.clave === 'POST /pqrs/casos/p1/asignar')?.cuerpo;
    expect(cuerpo).toEqual({ responsableId: 'u1', motivo: 'Asignación de prueba' });
  });
});
