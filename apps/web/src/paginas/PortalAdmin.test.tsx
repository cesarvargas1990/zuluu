import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { elegirOpcion } from '@/test/combo';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const unidad = (id: string, codigo: string, nombres: string[]) => ({ id, codigo, tipo: 'VILLA', activa: true, titularidades: nombres.map((nombre, i) => ({ id: `${id}-${i}`, tipo: 'TITULAR', estado: 'PENDIENTE_VALIDAR', propietario: { id: `${id}-p${i}`, nombre } })) });

describe('Administración del portal', () => {
  it('muestra el nombre del propietario junto a la unidad', async () => {
    servidorFalso({
      'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
      'GET /auth/yo': () => ({ status: 200, cuerpo: yoDe({ condominios: [{ condominioId: 'c1', razonSocial: 'Villa Uno', rol: 'ADMINISTRADOR' }], mfa: { requerido: false, configurado: true, verificado: true } }) }),
      'GET /portal-admin/accesos': () => ({ status: 200, cuerpo: [] }),
      'GET /unidades?buscar=&estado=activas': () => ({ status: 200, cuerpo: [unidad('u1', '101-1', ['Persona Ficticia Uno', 'Persona Ficticia Dos']), unidad('u2', '101-2', [])] }),
    });
    renderApp('/portal-admin');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: /Dar acceso al portal/ }));
    const campo = await screen.findByLabelText('Unidad');
    await elegirOpcion(u, campo, 'u1');
    expect(campo).toHaveValue('101-1 · Persona Ficticia Uno, Persona Ficticia Dos');
  });

  it('al elegir la unidad llena titular, nombre y correo; otro perfil los limpia', async () => {
    const conTitular = { ...unidad('u1', '101-1', []), titularidades: [{ id: 't1', tipo: 'TITULAR', estado: 'VALIDADO', propietario: { id: 'p1', nombre: 'Persona Ficticia', correo: 'persona@demo.test' } }] };
    servidorFalso({
      'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
      'GET /auth/yo': () => ({ status: 200, cuerpo: yoDe({ condominios: [{ condominioId: 'c1', razonSocial: 'Villa Uno', rol: 'ADMINISTRADOR' }], mfa: { requerido: false, configurado: true, verificado: true } }) }),
      'GET /portal-admin/accesos': () => ({ status: 200, cuerpo: [] }),
      'GET /unidades?buscar=&estado=activas': () => ({ status: 200, cuerpo: [conTitular] }),
    });
    renderApp('/portal-admin');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: /Dar acceso al portal/ }));
    await elegirOpcion(u, await screen.findByLabelText('Unidad'), 'u1');
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('Persona Ficticia');
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('persona@demo.test');
    expect(screen.getByLabelText('Titular de la unidad')).toHaveValue('Persona Ficticia');
    await elegirOpcion(u, screen.getByLabelText('Perfil'), 'ARRENDATARIO');
    expect(screen.getByLabelText('Nombre completo')).toHaveValue('');
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('');
  });

  it('la pestaña Visitantes permite autorizar y rechazar solicitudes', async () => {
    const enviados: unknown[] = [];
    servidorFalso({
      'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
      'GET /auth/yo': () => ({ status: 200, cuerpo: yoDe({ condominios: [{ condominioId: 'c1', razonSocial: 'Villa Uno', rol: 'ADMINISTRADOR' }], mfa: { requerido: false, configurado: true, verificado: true } }) }),
      'GET /portal-admin/accesos': () => ({ status: 200, cuerpo: [] }),
      'GET /unidades?buscar=&estado=activas': () => ({ status: 200, cuerpo: [unidad('u1', '101-1', [])] }),
      'GET /portal-admin/visitantes': () => ({ status: 200, cuerpo: [{ id: 'v1', unidad: '101-1', nombre: 'Carlos Visita', documento: '123', placa: 'ABC123', fechaVisita: '2026-12-20', motivo: null, estado: 'SOLICITADA', motivoDecision: null, registradoPor: 'Persona Ficticia', registradoPorEmail: 'persona@demo.test', registradoEn: '2026-12-18T15:00:00Z' }] }),
      'POST /portal-admin/visitantes/v1/resolver': (c) => { enviados.push(c); return { status: 201, cuerpo: { id: 'v1', estado: 'AUTORIZADA' } }; },
    });
    renderApp('/portal-admin');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('tab', { name: 'Visitantes' }));
    expect(await screen.findByText('Carlos Visita')).toBeInTheDocument();
    expect(screen.getByText(/persona@demo.test/)).toBeInTheDocument();
    expect(screen.getByText('1 pendiente de decisión.')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Autorizar la visita de Carlos Visita' }));
    await waitFor(() => expect(enviados).toEqual([{ decision: 'AUTORIZAR' }]));
  });
});
