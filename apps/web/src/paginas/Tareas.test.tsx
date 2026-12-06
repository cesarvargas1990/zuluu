import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DetalleTarea, FilaTarea } from '@/api/tareas';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const yo = (rol: 'ADMINISTRADORA' | 'OPERACIONES' | 'ASISTENTE') =>
  yoDe({
    id: 'u1', nombre: 'Ana Administradora', mfa: { requerido: true, configurado: true, verificado: true },
    condominios: [{ condominioId: 'c1', razonSocial: 'Las Palmas', rol }],
  });

const fila = (extra: Partial<FilaTarea> = {}): FilaTarea => ({
  id: 't1', codigo: 'TAR-0001', titulo: 'Renovar póliza de zonas comunes', categoria: 'ADMINISTRATIVA', origen: 'CONTRATOS', referencia: 'CT-9', prioridad: 'ALTA', estado: 'EN_CURSO', avance: 40,
  inicio: '2026-12-01', vencimiento: '2026-12-09', vencimientoOriginal: '2026-12-05', reprogramada: true, responsableId: 'u1', responsable: 'Ana Administradora', supervisorId: null, supervisor: null,
  semaforo: 'ROJO', cerradoEn: null, serieId: null, ...extra,
});
const detalle = (extra: Partial<DetalleTarea> = {}): DetalleTarea => ({
  ...fila(), descripcion: 'Solicitar tres cotizaciones', requiereEvidencia: true, requiereValidacion: false, evidencias: 0, expedienteDigitalId: 'd1',
  puede: { actualizar: true, cerrar: true, reasignar: true, reabrir: false },
  eventos: [{ id: 'e1', accion: 'REPROGRAMADA', actor: 'Ana Administradora', anterior: { vencimiento: '2026-12-05' }, nuevo: { vencimiento: '2026-12-09' }, motivo: 'Espera de cotización', fecha: '2026-12-02T10:00:00Z' }],
  alertas: [{ id: 'a1', tipo: 'ASIGNACION', destinatario: 'Ana Administradora', estado: 'ENVIADA', intentos: 1, detalle: null }], ...extra,
});

function servidor(rol: 'ADMINISTRADORA' | 'OPERACIONES' | 'ASISTENTE' = 'ADMINISTRADORA', det = detalle()) {
  return servidorFalso({
    'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
    'GET /auth/yo': () => ({ status: 200, cuerpo: yo(rol) }),
    'GET /tareas/tablero': () => ({ status: 200, cuerpo: { total: 3, semaforos: { ROJO: 1, AMARILLO: 1, VERDE: 1, AZUL: 0, GRIS: 0 }, porEstado: {}, mias: 2, cierreOportuno: 80, finalizadas: 5, config: { umbralSemaforo: 3, diasEscalamiento: 1, requiereValidacion: false, requiereEvidencia: false } } }),
    'GET /tareas': () => ({ status: 200, cuerpo: [fila()] }),
    'GET /tareas/alertas': () => ({ status: 200, cuerpo: [{ id: 'a1', tipo: 'VENCIDA', tareaId: 't1', codigo: 'TAR-0001', titulo: 'Renovar póliza', vencimiento: '2026-12-09', destinatario: 'Ana Administradora', estado: 'FALLIDA', intentos: 2, detalle: null }] }),
    'GET /tareas/series': () => ({ status: 200, cuerpo: [] }),
    'GET /documentos/catalogos': () => ({ status: 200, cuerpo: { propietarios: [], unidades: [], responsables: [{ id: 'u1', nombre: 'Ana Administradora', roles: [] }] } }),
    'GET /tareas/t1': () => ({ status: 200, cuerpo: det }),
  });
}
const calendarioVacio = { desde: '', hasta: '', dias: [] };

beforeEach(() => localStorage.clear());

describe('Tareas y alertas', () => {
  it('muestra los indicadores y la bandeja con semáforo en texto y la fecha original', async () => {
    const s = servidor();
    s.manejadores[`GET /tareas/calendario?desde=${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())}&hasta=${new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)}`] = () => ({ status: 200, cuerpo: calendarioVacio });
    renderApp('/tareas');
    const f = (await screen.findByText('Renovar póliza de zonas comunes')).closest('tr')!;
    expect(within(f).getByText('Vencida')).toBeInTheDocument();
    expect(within(f).getByText('En curso')).toBeInTheDocument();
    expect(within(f).getByText('Original 2026-12-05')).toBeInTheDocument();
    expect(screen.getByText('Mis tareas abiertas')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tareas y alertas' })).toBeInTheDocument();
  });

  it('el centro de alertas muestra el fallo con su número de intentos', async () => {
    servidor();
    renderApp('/tareas');
    await userEvent.click(await screen.findByRole('tab', { name: 'Centro de alertas' }));
    expect(await screen.findByText('Fallida (2)')).toBeInTheDocument();
  });

  it('el responsable sin permisos de área ve la sección y no puede crear ni procesar alertas', async () => {
    servidor('OPERACIONES');
    renderApp('/tareas');
    expect(await screen.findByRole('button', { name: /Nueva tarea/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('tab', { name: 'Centro de alertas' }));
    expect(screen.getByRole('button', { name: 'Procesar alertas' })).toBeDisabled();
  });

  it('el detalle permite reprogramar solo con motivo y muestra el historial', async () => {
    servidor();
    renderApp('/tareas/t1');
    expect(await screen.findByRole('heading', { name: /TAR-0001/ })).toBeInTheDocument();
    expect(screen.getByText('Espera de cotización')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reprogramar' }));
    expect(screen.getByRole('textbox', { name: 'Motivo del cambio' })).toBeRequired();
    expect(screen.getByLabelText('Nueva fecha límite')).toBeInTheDocument();
  });

  it('una tarea finalizada ofrece reabrir y oculta el registro de avance', async () => {
    servidor('ADMINISTRADORA', detalle({ estado: 'FINALIZADA', semaforo: 'AZUL', puede: { actualizar: false, cerrar: true, reasignar: false, reabrir: true } }));
    renderApp('/tareas/t1');
    expect(await screen.findByRole('button', { name: 'Reabrir' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Registrar avance' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Finalizada').length).toBeGreaterThan(0);
  });
});
