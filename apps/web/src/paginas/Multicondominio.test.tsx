import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { CondominioAdmin } from '@/api/admin';
import type { Panel, PerfilCopropiedad } from '@/api/multicondominio';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const sesion = (rol: 'ADMINISTRADOR' | 'ASISTENTE', extra = {}) => ({
  'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
  'GET /auth/yo': () => ({
    status: 200,
    cuerpo: yoDe({
      condominios: [{ condominioId: 'c1', razonSocial: 'Villa Uno', rol }],
      mfa: { requerido: false, configurado: true, verificado: true },
      ...extra,
    }),
  }),
});

const perfil: PerfilCopropiedad = {
  id: 'c1',
  razonSocial: 'Villa Uno',
  nit: '900111222',
  estado: 'ACTIVO',
  direccion: 'Km 3',
  ciudad: 'Jamundí',
  representanteLegal: null,
  telefono: null,
  correoContacto: null,
  colorPrimario: null,
  logoData: null,
  membrete: null,
  inactivadoEn: null,
  inactivadoMotivo: null,
};

describe('Perfil de la copropiedad', () => {
  it('el administrador guarda los datos y ve el aviso', async () => {
    let enviado: unknown;
    servidorFalso({
      ...sesion('ADMINISTRADOR'),
      'GET /multicondominio/perfil': () => ({ status: 200, cuerpo: perfil }),
      'PATCH /multicondominio/perfil': (c) => {
        enviado = c;
        return { status: 200, cuerpo: { ...perfil, ...(c as object) } };
      },
    });
    renderApp('/copropiedad');
    const u = userEvent.setup();
    const ciudad = await screen.findByLabelText('Ciudad');
    await u.clear(ciudad);
    await u.type(ciudad, 'Cali');
    await u.click(screen.getByRole('button', { name: 'Guardar perfil' }));
    expect(await screen.findByText('Perfil actualizado.')).toBeInTheDocument();
    expect(enviado).toMatchObject({ ciudad: 'Cali', direccion: 'Km 3' });
  });

  it('un asistente solo consulta: campos bloqueados y sin botón de guardar', async () => {
    servidorFalso({
      ...sesion('ASISTENTE'),
      'GET /multicondominio/perfil': () => ({ status: 200, cuerpo: perfil }),
    });
    renderApp('/copropiedad');
    expect(await screen.findByLabelText('Ciudad')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Guardar perfil' })).not.toBeInTheDocument();
    expect(screen.getByText(/Solo el administrador/)).toBeInTheDocument();
  });
});

describe('Panel de copropiedades', () => {
  it('muestra «—» donde no hay permiso y no suma copropiedades inactivas', async () => {
    const panel: Panel = {
      generadoEn: '2026-12-11T00:00:00Z',
      consolidado: { unidades: 40, pqrsAbiertas: 3, tareasVencidas: null, ordenesAbiertas: 1 },
      copropiedades: [
        {
          condominioId: 'c1', razonSocial: 'Villa Uno', grupoNombre: 'Majagua', estado: 'ACTIVO',
          roles: ['ADMINISTRADOR'], logoData: null, colorPrimario: null,
          indicadores: { unidades: 40, pqrsAbiertas: 3, tareasVencidas: null, ordenesAbiertas: 1 },
        },
        {
          condominioId: 'c2', razonSocial: 'Villa Dos', grupoNombre: null, estado: 'INACTIVO',
          roles: ['ASISTENTE'], logoData: null, colorPrimario: null, indicadores: null,
        },
      ],
    };
    servidorFalso({ ...sesion('ADMINISTRADOR'), 'GET /multicondominio/panel': () => ({ status: 200, cuerpo: panel }) });
    const { router } = renderApp('/panel-copropiedades');
    const fila = (await screen.findByText('Villa Dos')).closest('tr')!;
    expect(within(fila).getByText('Inactiva')).toBeInTheDocument();
    expect(within(fila).queryByRole('button', { name: 'Trabajar aquí' })).not.toBeInTheDocument();
    expect(within(fila).getAllByText('—')).toHaveLength(4);
    const uno = within(screen.getByRole('table')).getByText('Villa Uno').closest('tr')!;
    expect(within(uno).getByText('40')).toBeInTheDocument();
    expect(within(uno).getByRole('button', { name: 'Trabajar aquí' })).toBeInTheDocument();
    // Accesos directos: tarjeta y cifra llevan al módulo; sin permiso no hay enlace.
    expect(screen.getByRole('link', { name: 'Ir a PQRS' })).toHaveAttribute('href', '/pqrs');
    expect(screen.getByRole('link', { name: 'Ir a Propietarios y unidades' })).toHaveAttribute('href', '/propietarios');
    expect(screen.queryByRole('link', { name: 'Ir a Tareas y alertas' })).not.toBeInTheDocument();
    expect(within(uno).getByRole('link', { name: 'Órdenes de mantenimiento abiertas de Villa Uno: 1' })).toHaveAttribute('href', '/mantenimiento');
    // Entrar a trabajar lleva al Inicio de esa copropiedad.
    await userEvent.click(within(uno).getByRole('button', { name: 'Trabajar aquí' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});

describe('Inactivar copropiedades (superadmin)', () => {
  it('exige motivo, inactiva y permite reactivar', async () => {
    const lista: CondominioAdmin[] = [
      { id: 'c1', razonSocial: 'Villa Uno', nit: '900', creadoEn: '2026-11-10T00:00:00Z', estado: 'ACTIVO' },
    ];
    let cuerpo: unknown;
    servidorFalso({
      ...sesion('ADMINISTRADOR', { esSuperadmin: true, condominios: [] }),
      'GET /admin/condominios': () => ({ status: 200, cuerpo: lista }),
      'GET /admin/grupos': () => ({ status: 200, cuerpo: [] }),
      'PATCH /admin/condominios/c1/estado': (c) => {
        cuerpo = c;
        lista[0]!.estado = (c as { activo: boolean }).activo ? 'ACTIVO' : 'INACTIVO';
        return { status: 200, cuerpo: { id: 'c1', estado: lista[0]!.estado } };
      },
    });
    renderApp('/admin/condominios');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Inactivar Villa Uno' }));
    await u.click(screen.getByRole('button', { name: 'Inactivar copropiedad' }));
    expect(await screen.findByText('Escriba el motivo de la inactivación.')).toBeInTheDocument();
    await u.type(screen.getByLabelText('Motivo'), 'Contrato terminado');
    await u.click(screen.getByRole('button', { name: 'Inactivar copropiedad' }));
    expect(await screen.findByRole('button', { name: 'Reactivar Villa Uno' })).toBeInTheDocument();
    expect(cuerpo).toMatchObject({ activo: false, motivo: 'Contrato terminado' });
  });
});
