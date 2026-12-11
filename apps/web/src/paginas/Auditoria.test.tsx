import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  AlertaAuditoriaDto,
  EventoAuditoriaDto,
  PoliticaRetencionDto,
  ReglaAlertaDto,
  ResultadoIntegridadDto,
  ResumenAuditoriaDto,
} from '@zulu/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { elegirOpcion } from '@/test/combo';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';
import { rangoPorDefecto } from './auditoriaFormato';

const rango = rangoPorDefecto();
const RESUMEN_URL = `GET /auditoria/resumen?desde=${rango.desde}&hasta=${rango.hasta}`;

const evento = (extra: Partial<EventoAuditoriaDto> = {}): EventoAuditoriaDto => ({
  id: 'e1',
  fecha: '2026-12-10T15:30:00.000Z',
  actor: { id: 'u1', nombre: 'Ana Prueba' },
  condominioId: 'c1',
  modulo: 'RECAUDOS',
  tipoOperacion: 'MODIFICACION',
  criticidad: 'ALTO',
  accion: 'recaudo.verificado',
  resumen: 'Se verificó el pago PAG-0001',
  objetoTipo: 'recaudo',
  objetoId: 'r1',
  ip: '10.0.0.1',
  antes: { estado: 'PENDIENTE', valor: '580000' },
  despues: { estado: 'VERIFICADO', valor: '580000' },
  hash: 'ab12cd34',
  ...extra,
});

const resumen: ResumenAuditoriaDto = {
  desde: rango.desde,
  hasta: rango.hasta,
  totalEventos: 120,
  porCriticidad: { INFORMATIVO: 80, BAJO: 20, MEDIO: 10, ALTO: 7, CRITICO: 3 },
  porModulo: [
    { modulo: 'RECAUDOS', total: 60 },
    { modulo: 'CARTERA', total: 30 },
  ],
  accesosFallidos: 5,
  alertasAbiertas: 2,
  integridad: null,
};

const alerta = (extra: Partial<AlertaAuditoriaDto> = {}): AlertaAuditoriaDto => ({
  id: 'a1',
  fecha: '2026-12-10T15:00:00.000Z',
  regla: 'ACCESOS_FALLIDOS_REITERADOS',
  criticidad: 'ALTO',
  estado: 'ABIERTA',
  descripcion: '5 intentos fallidos de acceso en 10 minutos',
  actorId: null,
  eventoIds: ['e1'],
  atendidaPor: null,
  atendidaEn: null,
  nota: null,
  ...extra,
});

const reglas: ReglaAlertaDto[] = [
  { regla: 'ACCESOS_FALLIDOS_REITERADOS', activa: true, criticidad: 'ALTO', umbral: 5, ventanaMinutos: 10 },
  { regla: 'OPERACION_MASIVA', activa: false, criticidad: 'MEDIO', umbral: 50, ventanaMinutos: 60 },
];

const retencion: PoliticaRetencionDto = {
  meses: 60,
  mesesMinimoLegal: 36,
  actualizadaEn: null,
  actualizadaPor: null,
};

const yo = (rol: 'ADMINISTRADOR' | 'CONTADOR' = 'ADMINISTRADOR') =>
  yoDe({
    nombre: 'Ana Prueba',
    mfa: { requerido: true, configurado: true, verificado: true },
    condominios: [{ condominioId: 'c1', razonSocial: 'Las Palmas', rol }],
  });

type Manejadores = Parameters<typeof servidorFalso>[0];
function servidor(rol: 'ADMINISTRADOR' | 'CONTADOR' = 'ADMINISTRADOR', extra: Manejadores = {}) {
  return servidorFalso({
    'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
    'GET /auth/yo': () => ({ status: 200, cuerpo: yo(rol) }),
    'GET /membresias': () => ({
      status: 200,
      cuerpo: [
        {
          id: 'm1',
          condominioId: 'c1',
          rol: 'ADMINISTRADOR',
          activo: true,
          createdAt: '',
          usuario: { id: 'u1', email: 'a@x.test', nombre: 'Ana Prueba', activo: true },
          permisos: [],
        },
      ],
    }),
    [RESUMEN_URL]: () => ({ status: 200, cuerpo: resumen }),
    'GET /auditoria/eventos?limite=25': () => ({
      status: 200,
      cuerpo: { items: [evento()], siguienteCursor: null, total: 1 },
    }),
    'GET /auditoria/alertas?estado=ABIERTA': () => ({ status: 200, cuerpo: [alerta()] }),
    'GET /auditoria/alertas/reglas': () => ({ status: 200, cuerpo: reglas }),
    'GET /auditoria/integridad/ultima': () => ({ status: 404, cuerpo: { message: 'Sin verificaciones' } }),
    'GET /auditoria/retencion': () => ({ status: 200, cuerpo: retencion }),
    ...extra,
  });
}

async function irAPestana(nombre: string) {
  await userEvent.click(await screen.findByRole('tab', { name: nombre }));
}

beforeEach(() => {
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  HTMLAnchorElement.prototype.click = vi.fn();
});

describe('Auditoría · Resumen', () => {
  it('muestra los indicadores por criticidad con texto, alertas abiertas y accesos fallidos', async () => {
    servidor();
    renderApp('/auditoria');
    expect(await screen.findByRole('heading', { level: 1, name: 'Auditoría' })).toBeInTheDocument();
    const crit = await screen.findByRole('region', { name: 'Eventos por criticidad' });
    expect(within(crit).getByText('Crítico')).toBeInTheDocument();
    expect(within(crit).getByText('80')).toBeInTheDocument();
    expect(screen.getByText('Alertas abiertas')).toBeInTheDocument();
    expect(screen.getByText('Accesos fallidos')).toBeInTheDocument();
    expect(screen.getByText('Sin verificar')).toBeInTheDocument();
    expect(screen.getByText('Recaudos')).toBeInTheDocument();
  });

  it('muestra error con reintento cuando el resumen falla', async () => {
    servidor('ADMINISTRADOR', { [RESUMEN_URL]: () => ({ status: 500, cuerpo: { message: 'Fallo interno' } }) });
    renderApp('/auditoria');
    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo interno');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('un 403 explica que falta permiso', async () => {
    servidor('ADMINISTRADOR', { [RESUMEN_URL]: () => ({ status: 403, cuerpo: { message: 'x' } }) });
    renderApp('/auditoria');
    expect(await screen.findByRole('alert')).toHaveTextContent('No tiene permiso');
  });
});

describe('Auditoría · Eventos', () => {
  it('lista los eventos con criticidad en texto y los filtros arman la query exacta', async () => {
    const s = servidor('ADMINISTRADOR', {
      'GET /auditoria/eventos?usuarioId=u1&modulo=CARTERA&tipoOperacion=MODIFICACION&criticidad=ALTO&desde=2026-12-01&hasta=2026-12-10&buscar=pago&limite=25':
        () => ({ status: 200, cuerpo: { items: [], siguienteCursor: null, total: 0 } }),
    });
    renderApp('/auditoria');
    await irAPestana('Eventos');
    const fila = (await screen.findByText('Se verificó el pago PAG-0001')).closest('tr')!;
    expect(within(fila).getByText('Alto')).toBeInTheDocument();
    expect(within(fila).getByText('Ana Prueba')).toBeInTheDocument();

    await elegirOpcion(userEvent, await screen.findByLabelText('Usuario'), 'u1');
    await elegirOpcion(userEvent, screen.getByLabelText('Módulo'), 'CARTERA');
    await elegirOpcion(userEvent, screen.getByLabelText('Tipo de operación'), 'MODIFICACION');
    await elegirOpcion(userEvent, screen.getByLabelText('Criticidad'), 'ALTO');
    await userEvent.type(screen.getByLabelText('Desde'), '2026-12-01');
    await userEvent.type(screen.getByLabelText('Hasta'), '2026-12-10');
    await userEvent.type(screen.getByLabelText('Buscar'), 'pago');
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));

    await waitFor(() =>
      expect(
        s.llamadas.some(
          (l) =>
            l.clave ===
            'GET /auditoria/eventos?usuarioId=u1&modulo=CARTERA&tipoOperacion=MODIFICACION&criticidad=ALTO&desde=2026-12-01&hasta=2026-12-10&buscar=pago&limite=25',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText('Sin eventos')).toBeInTheDocument();
  });

  it('«Cargar más» pide la página siguiente con el cursor', async () => {
    const s = servidor('ADMINISTRADOR', {
      'GET /auditoria/eventos?limite=25': () => ({
        status: 200,
        cuerpo: { items: [evento()], siguienteCursor: 'cur1', total: 2 },
      }),
      'GET /auditoria/eventos?limite=25&cursor=cur1': () => ({
        status: 200,
        cuerpo: {
          items: [evento({ id: 'e2', resumen: 'Se anuló el pago PAG-0002' })],
          siguienteCursor: null,
          total: 2,
        },
      }),
    });
    renderApp('/auditoria');
    await irAPestana('Eventos');
    await screen.findByText('Se verificó el pago PAG-0001');
    await userEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    expect(await screen.findByText('Se anuló el pago PAG-0002')).toBeInTheDocument();
    expect(screen.getByText('Se verificó el pago PAG-0001')).toBeInTheDocument();
    expect(s.llamadas.some((l) => l.clave === 'GET /auditoria/eventos?limite=25&cursor=cur1')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('el detalle muestra solo los campos que cambiaron, antes y después', async () => {
    servidor();
    renderApp('/auditoria');
    await irAPestana('Eventos');
    await userEvent.click(await screen.findByRole('button', { name: 'Ver detalle de recaudo.verificado' }));
    const detalle = await screen.findByRole('region', { name: 'Detalle del evento' });
    expect(within(detalle).getByText('estado')).toBeInTheDocument();
    expect(within(detalle).getByText('PENDIENTE')).toBeInTheDocument();
    expect(within(detalle).getByText('VERIFICADO')).toBeInTheDocument();
    expect(within(detalle).queryByText('valor')).not.toBeInTheDocument();
    expect(within(detalle).getByText('ab12cd34')).toBeInTheDocument();
  });

  it('«Ver historial del registro» consulta el historial del objeto', async () => {
    const s = servidor('ADMINISTRADOR', {
      'GET /auditoria/objetos/recaudo/r1/historial': () => ({
        status: 200,
        cuerpo: [evento({ id: 'e0', accion: 'recaudo.creado', resumen: 'Se registró el pago PAG-0001', antes: null, despues: { estado: 'PENDIENTE' } }), evento()],
      }),
    });
    renderApp('/auditoria');
    await irAPestana('Eventos');
    await userEvent.click(await screen.findByRole('button', { name: 'Ver detalle de recaudo.verificado' }));
    await userEvent.click(screen.getByRole('button', { name: 'Ver historial del registro' }));
    const dlg = await screen.findByRole('dialog', { name: /Historial del registro/ });
    expect(await within(dlg).findByText('Se registró el pago PAG-0001')).toBeInTheDocument();
    expect(s.llamadas.some((l) => l.clave === 'GET /auditoria/objetos/recaudo/r1/historial')).toBe(true);
  });

  it('exportar pide el formato con los filtros vigentes', async () => {
    const s = servidor('ADMINISTRADOR', {
      'GET /auditoria/exportar?formato=xlsx': () => ({ status: 200, cuerpo: {} }),
      'GET /auditoria/exportar?formato=pdf&criticidad=CRITICO': () => ({ status: 200, cuerpo: {} }),
    });
    renderApp('/auditoria');
    await irAPestana('Eventos');
    await screen.findByText('Se verificó el pago PAG-0001');
    await userEvent.click(screen.getByRole('button', { name: 'Exportar Excel' }));
    await waitFor(() =>
      expect(s.llamadas.some((l) => l.clave === 'GET /auditoria/exportar?formato=xlsx')).toBe(true),
    );
    await elegirOpcion(userEvent, screen.getByLabelText('Criticidad'), 'CRITICO');
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
    await userEvent.click(screen.getByRole('button', { name: 'Exportar PDF' }));
    await waitFor(() =>
      expect(
        s.llamadas.some((l) => l.clave === 'GET /auditoria/exportar?formato=pdf&criticidad=CRITICO'),
      ).toBe(true),
    );
  });

  it('sin permiso de exportar oculta los botones de exportación', async () => {
    servidor('CONTADOR');
    renderApp('/auditoria');
    await irAPestana('Eventos');
    await screen.findByText('Se verificó el pago PAG-0001');
    expect(screen.queryByRole('button', { name: 'Exportar Excel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Exportar PDF' })).not.toBeInTheDocument();
  });

  it('estado de error con reintento y estado vacío', async () => {
    servidor('ADMINISTRADOR', {
      'GET /auditoria/eventos?limite=25': () => ({ status: 500, cuerpo: { message: 'Fallo interno' } }),
    });
    renderApp('/auditoria');
    await irAPestana('Eventos');
    expect(await screen.findByText('Fallo interno')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});

describe('Auditoría · Alertas', () => {
  it('atender exige una nota y envía estado y nota', async () => {
    const s = servidor('ADMINISTRADOR', {
      'POST /auditoria/alertas/a1/atender': () => ({ status: 201, cuerpo: alerta({ estado: 'ATENDIDA' }) }),
    });
    renderApp('/auditoria');
    await irAPestana('Alertas');
    expect(await screen.findByText('5 intentos fallidos de acceso en 10 minutos')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Atender' }));
    const dlg = await screen.findByRole('dialog');
    const confirmar = within(dlg).getByRole('button', { name: 'Confirmar atención' });
    expect(confirmar).toBeDisabled();
    await userEvent.type(within(dlg).getByLabelText('Nota de atención'), '   ');
    expect(confirmar).toBeDisabled();
    await userEvent.type(within(dlg).getByLabelText('Nota de atención'), 'Se llamó al usuario');
    expect(confirmar).toBeEnabled();
    await userEvent.click(confirmar);
    await waitFor(() =>
      expect(s.llamadas.find((l) => l.clave === 'POST /auditoria/alertas/a1/atender')?.cuerpo).toEqual({
        estado: 'ATENDIDA',
        nota: 'Se llamó al usuario',
      }),
    );
  });

  it('descartar envía DESCARTADA', async () => {
    const s = servidor('ADMINISTRADOR', {
      'POST /auditoria/alertas/a1/atender': () => ({ status: 201, cuerpo: alerta({ estado: 'DESCARTADA' }) }),
    });
    renderApp('/auditoria');
    await irAPestana('Alertas');
    await userEvent.click(await screen.findByRole('button', { name: 'Descartar' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByLabelText('Nota de atención'), 'Falsa alarma');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Confirmar descarte' }));
    await waitFor(() =>
      expect(s.llamadas.find((l) => l.clave === 'POST /auditoria/alertas/a1/atender')?.cuerpo).toEqual({
        estado: 'DESCARTADA',
        nota: 'Falsa alarma',
      }),
    );
  });

  it('ejecutar detección y guardar reglas', async () => {
    const s = servidor('ADMINISTRADOR', {
      'POST /auditoria/alertas/procesar': () => ({ status: 201, cuerpo: { nuevas: 1 } }),
      'PUT /auditoria/alertas/reglas': () => ({ status: 200, cuerpo: reglas }),
    });
    renderApp('/auditoria');
    await irAPestana('Alertas');
    await userEvent.click(await screen.findByRole('button', { name: 'Ejecutar detección' }));
    await waitFor(() => expect(s.llamadas.some((l) => l.clave === 'POST /auditoria/alertas/procesar')).toBe(true));
    const umbral = await screen.findByLabelText('Umbral de Accesos fallidos reiterados');
    await userEvent.clear(umbral);
    await userEvent.type(umbral, '8');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar reglas' }));
    await waitFor(() => {
      const cuerpo = s.llamadas.find((l) => l.clave === 'PUT /auditoria/alertas/reglas')?.cuerpo as ReglaAlertaDto[];
      expect(cuerpo[0]).toMatchObject({ regla: 'ACCESOS_FALLIDOS_REITERADOS', umbral: 8, activa: true });
    });
  });

  it('sin permiso «aprobar» no hay acciones sobre alertas ni reglas editables', async () => {
    servidor('CONTADOR');
    renderApp('/auditoria');
    await irAPestana('Alertas');
    await screen.findByText('5 intentos fallidos de acceso en 10 minutos');
    expect(screen.queryByRole('button', { name: 'Atender' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Descartar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ejecutar detección' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar reglas' })).not.toBeInTheDocument();
  });

  it('estado vacío cuando no hay alertas', async () => {
    servidor('ADMINISTRADOR', { 'GET /auditoria/alertas?estado=ABIERTA': () => ({ status: 200, cuerpo: [] }) });
    renderApp('/auditoria');
    await irAPestana('Alertas');
    expect(await screen.findByText('Sin alertas')).toBeInTheDocument();
  });
});

describe('Auditoría · Integridad y conservación', () => {
  const integro: ResultadoIntegridadDto = {
    ok: true,
    verificados: 1200,
    primerRotoId: null,
    verificadoEn: '2026-12-10T15:00:00.000Z',
    verificadoPor: { id: 'u1', nombre: 'Ana Prueba' },
  };

  it('sin verificaciones previas lo dice y permite verificar (íntegro)', async () => {
    servidor('ADMINISTRADOR', { 'POST /auditoria/integridad/verificar': () => ({ status: 201, cuerpo: integro }) });
    renderApp('/auditoria');
    await irAPestana('Integridad y conservación');
    expect(await screen.findByText('Aún no se ha verificado la integridad.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Verificar integridad' }));
    const estado = await screen.findByRole('status');
    expect(estado).toHaveTextContent('Registros íntegros');
    expect(estado).toHaveTextContent('1.200');
  });

  it('cuando está roto indica el primer registro alterado', async () => {
    servidor('ADMINISTRADOR', {
      'GET /auditoria/integridad/ultima': () => ({
        status: 200,
        cuerpo: { ...integro, ok: false, primerRotoId: 'ev-77' },
      }),
    });
    renderApp('/auditoria');
    await irAPestana('Integridad y conservación');
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Integridad comprometida');
    expect(alerta).toHaveTextContent('ev-77');
  });

  it('la política de retención valida el mínimo legal y guarda', async () => {
    const s = servidor('ADMINISTRADOR', {
      'PUT /auditoria/retencion': () => ({ status: 200, cuerpo: { ...retencion, meses: 72 } }),
    });
    renderApp('/auditoria');
    await irAPestana('Integridad y conservación');
    const campo = await screen.findByLabelText('Meses de conservación');
    expect(screen.getByText(/mínimo legal.*36/i)).toBeInTheDocument();
    await userEvent.clear(campo);
    await userEvent.type(campo, '12');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar política' }));
    expect(await screen.findByText(/no puede ser menor a 36/i)).toBeInTheDocument();
    expect(s.llamadas.some((l) => l.clave === 'PUT /auditoria/retencion')).toBe(false);
    await userEvent.clear(campo);
    await userEvent.type(campo, '72');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar política' }));
    await waitFor(() =>
      expect(s.llamadas.find((l) => l.clave === 'PUT /auditoria/retencion')?.cuerpo).toEqual({ meses: 72 }),
    );
  });

  it('sin permiso «aprobar» no se puede verificar ni cambiar la retención', async () => {
    servidor('CONTADOR');
    renderApp('/auditoria');
    await irAPestana('Integridad y conservación');
    await screen.findByLabelText('Meses de conservación');
    expect(screen.queryByRole('button', { name: 'Verificar integridad' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar política' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Meses de conservación')).toBeDisabled();
  });
});
