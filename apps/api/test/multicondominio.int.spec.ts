/** REQ-022: perfil, identidad, inactivación y panel consolidado de copropiedades. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  crearCondominio,
  crearEntorno,
  crearUsuario,
  eventos,
  iniciarSesion,
  type Entorno,
} from './helpers/entorno';

let e: Entorno;
let A: string;
let B: string;
let C: string;
let sa: { token: string };
let adminAB: { token: string };
let asistenteA: { token: string };
let ajeno: { token: string };

const api = (token: string, condominio?: string) => {
  const h = (r: import('supertest').Test) => {
    r.set(bearer(token));
    if (condominio) r.set('X-Condominio-Id', condominio);
    return r;
  };
  return {
    get: (p: string) => h(e.http.get(`/api/v1${p}`)),
    patch: (p: string, d: object) => h(e.http.patch(`/api/v1${p}`)).send(d),
  };
};
const LOGO = 'data:image/png;base64,iVBORw0KGgo=';

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'MA');
  B = await crearCondominio(e, 'MB');
  C = await crearCondominio(e, 'MC');
  sa = await iniciarSesion(e, await crearUsuario(e, 'mc-sa', { superadmin: true, mfa: true }));
  adminAB = await iniciarSesion(
    e,
    await crearUsuario(e, 'mc-admin', {
      roles: [
        { condominioId: A, rol: 'ADMINISTRADOR' },
        { condominioId: B, rol: 'ADMINISTRADOR' },
      ],
      mfa: true,
    }),
  );
  asistenteA = await iniciarSesion(
    e,
    await crearUsuario(e, 'mc-asist', { roles: [{ condominioId: A, rol: 'ASISTENTE' }], mfa: true }),
  );
  ajeno = await iniciarSesion(
    e,
    await crearUsuario(e, 'mc-ajeno', { roles: [{ condominioId: C, rol: 'ADMINISTRADOR' }], mfa: true }),
  );
});
afterAll(async () => {
  await e.owner.condominio.updateMany({ where: { id: { in: e.condominios } }, data: { estado: 'ACTIVO' } });
  await e.cerrar();
});

describe('Perfil de la copropiedad', () => {
  it('el administrador edita datos de contacto e identidad visual y queda auditado sin el logo', async () => {
    const r = await api(adminAB.token, A).patch('/multicondominio/perfil', {
      direccion: 'Km 3 vía Cali',
      ciudad: 'Jamundí',
      representanteLegal: 'Ana Pérez',
      correoContacto: 'admin@demo.test',
      colorPrimario: '#0b2e1a',
      logoData: LOGO,
      membrete: 'Copropiedad A · NIT demo',
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ciudad: 'Jamundí', colorPrimario: '#0b2e1a', logoData: LOGO });
    const ev = await eventos(e, { accion: 'condominio.perfil_actualizado', condominioId: A });
    expect(ev.length).toBeGreaterThan(0);
    expect(JSON.stringify({ antes: ev[0]!.antes, despues: ev[0]!.despues })).not.toContain('iVBORw0KGgo');
  });

  it('valida logo, color y correo; un asistente no edita pero sí consulta', async () => {
    expect((await api(adminAB.token, A).patch('/multicondominio/perfil', { logoData: 'http://x/y.png' })).status).toBe(400);
    expect((await api(adminAB.token, A).patch('/multicondominio/perfil', { colorPrimario: 'verde' })).status).toBe(400);
    expect((await api(adminAB.token, A).patch('/multicondominio/perfil', { correoContacto: 'no-es-correo' })).status).toBe(400);
    expect((await api(asistenteA.token, A).patch('/multicondominio/perfil', { ciudad: 'X' })).status).toBe(403);
    expect((await api(asistenteA.token, A).get('/multicondominio/perfil')).status).toBe(200);
  });

  it('no permite ver ni editar el perfil de otra copropiedad', async () => {
    expect((await api(ajeno.token, A).get('/multicondominio/perfil')).status).toBe(404);
    expect((await api(ajeno.token, A).patch('/multicondominio/perfil', { ciudad: 'X' })).status).toBe(404);
  });
});

describe('Inactivar y reactivar (nunca se elimina)', () => {
  it('solo el superadmin cambia el estado y exige motivo para inactivar', async () => {
    expect((await api(adminAB.token).patch(`/admin/condominios/${B}/estado`, { activo: false, motivo: 'prueba larga' })).status).toBe(403);
    expect((await api(sa.token).patch(`/admin/condominios/${B}/estado`, { activo: false })).status).toBe(400);
    const r = await api(sa.token).patch(`/admin/condominios/${B}/estado`, { activo: false, motivo: 'Contrato terminado' });
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('INACTIVO');
    expect((await api(sa.token).patch(`/admin/condominios/${B}/estado`, { activo: false, motivo: 'otra vez' })).status).toBe(409);
    expect((await eventos(e, { accion: 'condominio.inactivado', condominioId: B })).length).toBe(1);
  });

  it('una copropiedad inactiva bloquea la operación pero conserva sus datos y sigue visible en la lista', async () => {
    expect((await api(adminAB.token, B).get('/multicondominio/perfil')).status).toBe(403);
    expect((await api(adminAB.token, A).get('/multicondominio/perfil')).status).toBe(200);
    const lista = await api(sa.token).get('/admin/condominios');
    expect(lista.body.find((c: { id: string }) => c.id === B)).toMatchObject({ estado: 'INACTIVO' });
    const yo = await api(adminAB.token).get('/auth/yo');
    expect(yo.body.condominios.find((c: { condominioId: string }) => c.condominioId === B)).toMatchObject({ estado: 'INACTIVO' });
  });

  it('reactiva y vuelve a operar', async () => {
    expect((await api(sa.token).patch(`/admin/condominios/${B}/estado`, { activo: true })).status).toBe(200);
    expect((await api(adminAB.token, B).get('/multicondominio/perfil')).status).toBe(200);
  });
});

describe('Panel consolidado', () => {
  it('solo trae las copropiedades del usuario, con indicadores según sus permisos', async () => {
    const r = await api(adminAB.token).get('/multicondominio/panel');
    expect(r.status).toBe(200);
    const ids = r.body.copropiedades.map((c: { condominioId: string }) => c.condominioId);
    expect(ids).toContain(A);
    expect(ids).toContain(B);
    expect(ids).not.toContain(C);
    expect(r.body.copropiedades[0].indicadores).toHaveProperty('unidades');
  });

  it('una copropiedad inactiva aparece sin indicadores y no suma al consolidado', async () => {
    await api(sa.token).patch(`/admin/condominios/${B}/estado`, { activo: false, motivo: 'Suspensión temporal' });
    const r = await api(adminAB.token).get('/multicondominio/panel');
    const b = r.body.copropiedades.find((c: { condominioId: string }) => c.condominioId === B);
    expect(b).toMatchObject({ estado: 'INACTIVO', indicadores: null });
    await api(sa.token).patch(`/admin/condominios/${B}/estado`, { activo: true });
  });

  it('exige sesión', async () => {
    expect((await e.http.get('/api/v1/multicondominio/panel')).status).toBe(401);
  });
});
