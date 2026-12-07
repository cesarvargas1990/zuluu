import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DetalleContrato, FilaContrato } from '@/api/contratos';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';
import { elegirOpcion } from '@/test/combo';

const yo = (rol: 'ADMINISTRADOR' | 'ASISTENTE' | 'OPERACIONES') =>
  yoDe({
    id: 'u1', nombre: 'Ana Gómez', mfa: { requerido: true, configurado: true, verificado: true },
    condominios: [{ condominioId: 'c1', razonSocial: 'Las Palmas', rol }],
  });

const fila: FilaContrato = {
  id: 'k1', numero: 'CT-001', proveedorId: 'p1', proveedor: 'Seguridad Demo SAS', objeto: 'Servicio de vigilancia', valor: '48000000', moneda: 'COP',
  fechaInicio: '2026-01-01', fechaFin: '2026-12-31', estado: 'VIGENTE', estadoEfectivo: 'VIGENTE', supervisor: 'Ana Gómez', version: 1, vencimiento: 'PROXIMO',
};
const detalle: DetalleContrato = {
  id: 'k1', numero: 'CT-001', objeto: 'Servicio de vigilancia', valor: '48000000', moneda: 'COP', estado: 'BORRADOR', estadoEfectivo: 'BORRADOR', version: 1,
  fechaInicio: '2026-01-01', fechaFin: '2026-12-31', fechaPreaviso: null, condicionesPago: 'Mensual', anticipaciones: [60, 30, 15, 7],
  proveedor: { id: 'p1', nombre: 'Seguridad Demo SAS', nit: '900-1', correo: null }, supervisor: { id: 'u1', nombre: 'Ana Gómez' },
  expedienteDigitalId: 'd1', actaCierre: null, excepcionCierre: null, fechaCierre: null, versiones: [],
  obligaciones: [{ id: 'o1', parte: 'PROVEEDOR', descripcion: 'Informe mensual', frecuencia: 'MENSUAL', ocurrencias: [
    { id: 'x1', fechaLimite: '2026-12-20', estado: 'EVIDENCIADA', evidencia: 'Informe recibido', vencimiento: 'PROXIMO' },
  ] }],
  garantias: [], novedades: [{ id: 'n1', tipo: 'OTROSI', fecha: '2026-12-01', motivo: 'Prórroga', estadoAprobacion: 'PENDIENTE', versionResultante: null }], alertas: [], documentos: [],
};

function servidor(rol: 'ADMINISTRADOR' | 'ASISTENTE' | 'OPERACIONES' = 'ADMINISTRADOR') {
  return servidorFalso({
    'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
    'GET /auth/yo': () => ({ status: 200, cuerpo: yo(rol) }),
    'GET /contratos/tablero': () => ({ status: 200, cuerpo: { total: 2, porEstado: {}, vigentes: 1, vencidos: 0, valorVigente: '48000000', porVencer: 1, obligacionesPendientes: 3, obligacionesVencidas: 1, cumplimiento: 40 } }),
    'GET /contratos/agenda': () => ({ status: 200, cuerpo: [{ tipo: 'VENCIMIENTO_CONTRATO', contratoId: 'k1', numero: 'CT-001', referenciaId: 'k1', fecha: '2026-12-31', descripcion: 'Vence el contrato CT-001', vencimiento: 'PROXIMO' }] }),
    'GET /contratos': () => ({ status: 200, cuerpo: [fila] }),
    'GET /contratos/proveedores': () => ({ status: 200, cuerpo: [{ id: 'p1', nombre: 'Seguridad Demo SAS', nit: '900-1', correo: null, telefono: null, activo: true, contratos: 1 }] }),
    'GET /documentos/catalogos': () => ({ status: 200, cuerpo: { propietarios: [], unidades: [], responsables: [{ id: 'u1', nombre: 'Ana Gómez', roles: ['ADMINISTRADOR'] }] } }),
    'GET /contratos/k1': () => ({ status: 200, cuerpo: detalle }),
  });
}

beforeEach(() => localStorage.clear());

describe('Contratos de proveedores', () => {
  it('quien no tiene el rol ve "No tiene acceso" y no el enlace', async () => {
    servidor('OPERACIONES');
    renderApp('/contratos');
    expect(await screen.findByRole('heading', { name: 'No tiene acceso a esta sección' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Contratos de proveedores' })).not.toBeInTheDocument();
  });

  it('muestra indicadores y la bandeja con el vencimiento en texto', async () => {
    servidor();
    renderApp('/contratos');
    const fila = (await screen.findByText('Servicio de vigilancia')).closest('tr')!;
    expect(within(fila).getByText('Próximo a vencer')).toBeInTheDocument();
    expect(within(fila).getByText('Vigente')).toBeInTheDocument();
    expect(screen.getByText('Obligaciones pendientes')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contratos de proveedores' })).toBeInTheDocument();
  });

  it('registra un contrato con los datos del formulario y abre su ficha', async () => {
    const s = servidor();
    s.manejadores['POST /contratos'] = () => ({ status: 201, cuerpo: { id: 'k1', numero: 'CT-002', mensaje: 'Contrato registrado' } });
    renderApp('/contratos');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nuevo contrato' }));
    await u.type(screen.getByLabelText('Número contractual'), 'CT-002');
    await elegirOpcion(u, await screen.findByLabelText('Proveedor'), 'p1');
    await u.type(screen.getByLabelText('Objeto'), 'Mantenimiento de zonas comunes');
    await u.type(screen.getByLabelText('Valor (COP)'), '12.000.000');
    await u.type(screen.getByLabelText('Inicio'), '2026-07-01');
    await u.type(screen.getByLabelText('Fin'), '2027-06-30');
    await u.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByRole('heading', { name: /CT-001 · Seguridad Demo SAS/ })).toBeInTheDocument();
    expect(s.llamadas.find((l) => l.clave === 'POST /contratos')?.cuerpo).toEqual({
      numero: 'CT-002', proveedorId: 'p1', objeto: 'Mantenimiento de zonas comunes', valor: '12.000.000', fechaInicio: '2026-07-01', fechaFin: '2027-06-30',
    });
  });

  it('la ficha avisa que falta el contrato firmado y permite aprobar el cumplimiento a quien puede', async () => {
    const s = servidor();
    s.manejadores['POST /contratos/ocurrencias/x1/aprobar'] = () => ({ status: 201, cuerpo: { id: 'x1', estado: 'CUMPLIDA' } });
    renderApp('/contratos/k1');
    expect(await screen.findByText(/Adjunte contrato firmado/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activar contrato' })).toBeInTheDocument();
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Aprobar cumplimiento' }));
    expect(s.llamadas.some((l) => l.clave === 'POST /contratos/ocurrencias/x1/aprobar')).toBe(true);
  });

  it('el asistente no puede aprobar: el botón está deshabilitado con el mensaje de permisos', async () => {
    servidor('ASISTENTE');
    renderApp('/contratos/k1');
    const boton = await screen.findByRole('button', { name: 'Aprobar cumplimiento' });
    expect(boton).toBeDisabled();
    expect(boton).toHaveAttribute('title', 'No tiene permisos para aprobar');
    expect(screen.queryByRole('button', { name: 'Activar contrato' })).not.toBeInTheDocument();
  });

  it('un error de activación se muestra al usuario', async () => {
    const s = servidor();
    s.manejadores['POST /contratos/k1/activar'] = () => ({ status: 409, cuerpo: { message: 'Adjunte contrato firmado' } });
    renderApp('/contratos/k1');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Activar contrato' }));
    expect((await screen.findAllByText(/Adjunte contrato firmado/)).length).toBeGreaterThan(0);
  });
});
