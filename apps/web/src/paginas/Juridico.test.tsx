import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DetalleJuridico, FilaExpediente } from '@/api/juridico';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';
import { elegirOpcion } from '@/test/combo';

const yo = (rol: 'ADMINISTRADOR' | 'CONTADOR') =>
  yoDe({
    id: 'u1',
    nombre: 'Ana Gómez',
    mfa: { requerido: true, configurado: true, verificado: true },
    condominios: [{ condominioId: 'c1', razonSocial: 'Las Palmas', rol }],
  });

const fila: FilaExpediente = {
  id: 'e1', numero: 1, codigo: 'JUR-0001', tipo: 'COBRO', asunto: 'Mora de la Villa 12', estado: 'ABIERTO', prioridad: 'ALTA',
  fechaApertura: '2026-12-01', radicado: null, autoridad: null, unidad: 'Villa 12', propietario: null,
  abogadoVigente: { id: 'a1', nombre: 'Abogada Uno' }, obligacionesAbiertas: 1, obligacionesVencidas: 1,
};
const detalle: DetalleJuridico = {
  expediente: {
    id: 'e1', codigo: 'JUR-0001', numero: 1, tipo: 'COBRO', asunto: 'Mora de la Villa 12', descripcion: null, prioridad: 'ALTA', estado: 'EN_GESTION',
    partes: null, origen: null, autoridad: null, radicado: null, fechaApertura: '2026-12-01', fechaCierre: null, resultadoCierre: null,
    expedienteDigitalId: 'd1', unidad: { id: 'u', codigo: 'Villa 12' }, propietario: null, responsable: null,
  },
  asignaciones: [{ id: 's1', inicio: '2026-12-01', fin: null, motivo: 'Asignación inicial', abogado: { id: 'a1', nombre: 'Abogada Uno', tipo: 'INTERNO' } }],
  actuaciones: [{ id: 'c1', tipo: 'AUDIENCIA', fecha: '2026-12-03', descripcion: 'Audiencia de conciliación', radicado: 'R-9', autorId: 'u1', autor: 'Ana Gómez' }],
  obligaciones: [{ id: 'o1', titulo: 'Contestar requerimiento', descripcion: null, responsable: null, fechaLimite: '2026-12-01', confirmada: false, prioridad: 'MEDIA', estado: 'ABIERTA', evidenciaCumplimiento: null, estadoVencimiento: 'VENCIDA' }],
  cartera: { id: 'ob', numeroVisible: 'OBL-00001', concepto: 'CUOTA_ADMINISTRACION', periodo: '2026-09', valor: '550000.00' },
};

function servidor(rol: 'ADMINISTRADOR' | 'CONTADOR' = 'ADMINISTRADOR') {
  return servidorFalso({
    'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
    'GET /auth/yo': () => ({ status: 200, cuerpo: yo(rol) }),
    'GET /juridico/tablero': () => ({ status: 200, cuerpo: { total: 3, porEstado: { ABIERTO: 2, EN_GESTION: 1, SUSPENDIDO: 0, CERRADO: 0, ARCHIVADO: 0 }, porTipo: {}, porAbogado: [{ abogadoId: 'a1', nombre: 'Abogada Uno', activos: 3 }], vencidas: 1, proximas: 2 } }),
    'GET /juridico/agenda?dias=7': () => ({ status: 200, cuerpo: [{ id: 'o1', titulo: 'Contestar requerimiento', fechaLimite: '2026-12-01', estadoVencimiento: 'VENCIDA', confirmada: false, prioridad: 'MEDIA', responsable: null, expedienteId: 'e1', codigo: 'JUR-0001', asunto: 'Mora' }] }),
    'GET /juridico/expedientes': () => ({ status: 200, cuerpo: [fila] }),
    'GET /juridico/abogados': () => ({ status: 200, cuerpo: [{ id: 'a1', nombre: 'Abogada Uno', identificacion: 'ID-1', tarjetaProfesional: null, tipo: 'INTERNO', correo: null, telefono: null, usuarioId: 'u9', activo: true, asignacionesVigentes: 3 }] }),
    'GET /documentos/catalogos': () => ({ status: 200, cuerpo: { propietarios: [], unidades: [], responsables: [] } }),
    'GET /juridico/expedientes/e1': () => ({ status: 200, cuerpo: detalle }),
  });
}

beforeEach(() => localStorage.clear());

describe('Gestión jurídica', () => {
  it('quien no tiene el rol no ve el enlace y la URL directa muestra "No tiene acceso"', async () => {
    servidor('CONTADOR');
    renderApp('/juridico');
    expect(await screen.findByRole('heading', { name: 'No tiene acceso a esta sección' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Gestión jurídica' })).not.toBeInTheDocument();
  });

  it('muestra indicadores y la agenda con el vencimiento en texto', async () => {
    servidor();
    renderApp('/juridico');
    expect(await screen.findByRole('heading', { name: 'Agenda de vencimientos' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Gestión jurídica' })).toBeInTheDocument();
    const fila = (await screen.findByText('Contestar requerimiento')).closest('tr')!;
    expect(within(fila).getByText('Vencida')).toBeInTheDocument();
    expect(within(fila).getByText('Fecha por confirmar')).toBeInTheDocument();
    expect(screen.getByText('Compromisos vencidos')).toBeInTheDocument();
  });

  it('lista expedientes, filtra por estado y crea uno nuevo', async () => {
    const s = servidor();
    s.manejadores['GET /juridico/expedientes?estado=CERRADO'] = () => ({ status: 200, cuerpo: [] });
    s.manejadores['POST /juridico/expedientes'] = () => ({ status: 201, cuerpo: { id: 'e2', codigo: 'JUR-0002' } });
    renderApp('/juridico');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('tab', { name: 'Expedientes' }));
    const enlaces = await screen.findAllByRole('link', { name: 'JUR-0001' });
    const enTabla = enlaces.find((l) => l.closest('tr')?.textContent?.includes('Abogada Uno'));
    expect(enTabla).toBeDefined();
    await elegirOpcion(u, screen.getByLabelText('Filtrar por estado'), 'CERRADO');
    expect(await screen.findByRole('heading', { name: 'No hay expedientes' })).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Nuevo expediente' }));
    await elegirOpcion(u, await screen.findByLabelText('Tipo'), 'CONVIVENCIA');
    await u.type(screen.getByLabelText('Asunto'), 'Ruido nocturno');
    await u.click(screen.getByRole('button', { name: 'Crear expediente' }));
    await screen.findByRole('tab', { name: 'Expedientes' });
    expect(s.llamadas.find((l) => l.clave === 'POST /juridico/expedientes')?.cuerpo).toEqual({
      tipo: 'CONVIVENCIA', asunto: 'Ruido nocturno', prioridad: 'MEDIA',
    });
  });

  it('el detalle muestra la actuación con su autor y la cartera como referencia', async () => {
    servidor();
    renderApp('/juridico/e1');
    expect(await screen.findByRole('heading', { name: /JUR-0001 · Mora de la Villa 12/ })).toBeInTheDocument();
    const fila = (await screen.findByText('Audiencia de conciliación')).closest('tr')!;
    expect(within(fila).getByText('Ana Gómez')).toBeInTheDocument();
    expect(within(fila).getByText('Audiencia')).toBeInTheDocument();
    expect(screen.getByText(/OBL-00001/)).toBeInTheDocument();
  });

  it('cerrar con compromisos abiertos exige tratamiento de pendientes y envía motivo y resultado', async () => {
    const s = servidor();
    s.manejadores['POST /juridico/expedientes/e1/estado'] = () => ({ status: 201, cuerpo: { id: 'e1', estado: 'CERRADO' } });
    renderApp('/juridico/e1');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('tab', { name: 'Asignación y estado' }));
    await elegirOpcion(u, await screen.findByLabelText('Nuevo estado'), 'CERRADO');
    expect(await screen.findByLabelText('Tratamiento de pendientes')).toBeInTheDocument();
    await u.type(screen.getByLabelText('Motivo', { selector: '#g-motivo' }), 'Cobro resuelto');
    await u.type(screen.getByLabelText('Resultado del cierre'), 'Pago total');
    await u.type(screen.getByLabelText('Tratamiento de pendientes'), 'Se cancela por pago');
    await u.click(screen.getByRole('button', { name: 'Aplicar' }));
    await screen.findByRole('tab', { name: 'Asignación y estado' });
    expect(s.llamadas.find((l) => l.clave === 'POST /juridico/expedientes/e1/estado')?.cuerpo).toEqual({
      estado: 'CERRADO', motivo: 'Cobro resuelto', resultado: 'Pago total', tratamientoPendientes: 'Se cancela por pago',
    });
  });
});
