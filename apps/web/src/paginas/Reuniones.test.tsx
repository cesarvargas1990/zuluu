import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { elegirOpcion } from '@/test/combo';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const admin = yoDe({ condominios: [{ condominioId: 'c1', razonSocial: 'Condominio Demo Las Palmas', rol: 'ADMINISTRADOR' }] });
const base = {
  'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
  'GET /auth/yo': () => ({ status: 200, cuerpo: admin }),
};
const resumen = { id: 'r1', codigo: 'REU-0001', tipo: 'ASAMBLEA_ORDINARIA', titulo: 'Asamblea 2027', fechaHora: '2027-03-01T19:00:00-05:00', lugar: 'Salón comunal', estado: 'REALIZADA', participantes: 3, grabaciones: 1, actaEstado: 'EN_REVISION' };
const detalle = (acta: object | null) => ({
  ...resumen, ordenDelDia: null, autorizaGrabacion: true, notaAutorizacion: null, expedienteDigitalId: 'e1',
  participantes: [{ id: 'p1', nombre: 'Ana Prueba', calidad: 'PROPIETARIO', coeficiente: null, presente: true, autorizaGrabacion: null }],
  quorum: { presentes: 1, coeficientePresente: null, porcentaje: null }, grabaciones: [], transcripciones: [], transcripcionVigenteId: null, segmentos: [],
  decisiones: [], compromisos: [], acta, eventos: [],
});
const version = (extra: object) => ({
  id: 'v1', numero: 1, estado: 'EN_REVISION', contenido: '# ACTA\n[PENDIENTE: lugar]', origen: 'PLANTILLA', proveedor: 'PLANTILLA', autor: 'Ana Prueba', autorId: 'u1',
  aprobadoPor: null, aprobadoEn: null, motivoDevolucion: null, huella: null, marcasPendientes: 1, firmas: [], ...extra,
});

describe('reuniones', () => {
  it('lista las reuniones con el estado del acta y registra una nueva con clave de idempotencia', async () => {
    const s = servidorFalso({
      ...base,
      'GET /reuniones': () => ({ status: 200, cuerpo: [resumen] }),
      'POST /reuniones': () => ({ status: 201, cuerpo: { id: 'r2', codigo: 'REU-0002' } }),
      'GET /reuniones/r2': () => ({ status: 200, cuerpo: { ...detalle(null), id: 'r2', codigo: 'REU-0002', titulo: 'Consejo de abril', estado: 'PROGRAMADA' } }),
    });
    renderApp('/reuniones');
    expect(await screen.findByText('Asamblea 2027')).toBeInTheDocument();
    expect(screen.getByText('En revisión')).toBeInTheDocument();
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: 'Nueva reunión' }));
    await elegirOpcion(u, screen.getByLabelText('Tipo', { selector: '#tipo-nueva' }), 'CONSEJO');
    await u.type(screen.getByLabelText('Título'), 'Consejo de abril');
    await u.type(screen.getByLabelText('Fecha y hora (Bogotá)'), '2027-04-10T18:30');
    await u.click(screen.getByRole('button', { name: 'Registrar reunión' }));
    await waitFor(() => expect(s.llamadas.find((l) => l.clave === 'POST /reuniones')?.cuerpo).toMatchObject({ tipo: 'CONSEJO', titulo: 'Consejo de abril', fechaHora: '2027-04-10T18:30:00-05:00', claveIdempotencia: expect.stringMatching(/^reu-/) }));
    expect(await screen.findByRole('heading', { name: /REU-0002 · Consejo de abril/ })).toBeInTheDocument();
  });

  it('el quórum no se inventa y quien elaboró el borrador no puede aprobarlo', async () => {
    servidorFalso({ ...base, 'GET /reuniones/r1': () => ({ status: 200, cuerpo: detalle({ id: 'a1', versiones: [version({})] }) }) });
    renderApp('/reuniones/r1');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('tab', { name: /Participantes/ }));
    expect(await screen.findByText('Sin calcular: faltan asistentes o coeficientes')).toBeInTheDocument();
    await u.click(screen.getByRole('tab', { name: 'Acta' }));
    expect(await screen.findByText(/Quedan 1 marcas/)).toBeInTheDocument();
    expect(screen.getByText(/debe revisarlo otra persona/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aprobar acta' })).toBeDisabled();
  });

  it('un acta aprobada se publica solo con todas las firmas y se puede exportar', async () => {
    const firmas = [{ id: 'f1', usuarioId: 'u9', nombre: 'Luis Prueba', cargo: 'Presidente', firmadoEn: '2027-03-02T15:00:00Z', huella: 'abc123abc123' }, { id: 'f2', usuarioId: 'u8', nombre: 'Rosa Prueba', cargo: 'Secretaria', firmadoEn: null, huella: null }];
    servidorFalso({ ...base, 'GET /reuniones/r1': () => ({ status: 200, cuerpo: detalle({ id: 'a1', versiones: [version({ estado: 'APROBADA', marcasPendientes: 0, contenido: '# ACTA', autorId: 'u7', aprobadoPor: 'Carlos Prueba', aprobadoEn: '2027-03-02T14:00:00Z', huella: 'h'.repeat(64), firmas })] }) }) });
    renderApp('/reuniones/r1');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('tab', { name: 'Acta' }));
    expect(await screen.findByRole('button', { name: 'Publicar acta oficial' })).toBeDisabled();
    expect(screen.getByText('Pendiente de firma')).toBeInTheDocument();
    expect(screen.getByText(/1 de 2/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Descargar Word' })).toBeInTheDocument();
  });
});

describe('proveedores de transcripción e IA', () => {
  const proveedores = [
    { finalidad: 'TRANSCRIPCION', proveedor: 'MANUAL', endpoint: null, modelo: null, activo: true, tieneClave: false, claveUltimos4: null, externo: false, opciones: ['MANUAL', 'OPENAI_COMPATIBLE', 'SIMULADO'], cifradoDisponible: true },
    { finalidad: 'REDACCION', proveedor: 'ANTHROPIC', endpoint: null, modelo: 'claude-sonnet-5-5', activo: true, tieneClave: true, claveUltimos4: 'ABCD', externo: true, opciones: ['PLANTILLA', 'ANTHROPIC', 'OPENAI_COMPATIBLE'], cifradoDisponible: true },
  ];
  it('muestra la clave solo enmascarada y envía la confirmación de tratamiento', async () => {
    const s = servidorFalso({
      ...base,
      'GET /reuniones/proveedores': () => ({ status: 200, cuerpo: proveedores }),
      'PUT /reuniones/proveedores/REDACCION': () => ({ status: 200, cuerpo: { mensaje: 'Proveedor guardado' } }),
    });
    renderApp('/reuniones/configuracion');
    const campo = await screen.findByLabelText('Clave de acceso (API key)');
    expect(campo).toHaveAttribute('placeholder', 'Guardada (termina en ABCD)');
    expect((campo as HTMLInputElement).value).toBe('');
    const u = userEvent.setup();
    await u.type(campo, 'sk-ficticia-9999');
    await u.click(screen.getByLabelText(/Confirmo que los titulares autorizaron/));
    await u.click(screen.getAllByRole('button', { name: 'Guardar proveedor' })[1] as HTMLElement);
    await waitFor(() => expect(s.llamadas.find((l) => l.clave === 'PUT /reuniones/proveedores/REDACCION')?.cuerpo).toMatchObject({ proveedor: 'ANTHROPIC', clave: 'sk-ficticia-9999', confirmaTratamiento: true }));
    expect(await screen.findByText('Proveedor guardado.')).toBeInTheDocument();
  });
});
