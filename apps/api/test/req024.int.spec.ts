/** REQ-024: panel de respaldos (superadmin) y datos personales aislados por copropiedad. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service';
import { RespaldosService } from '../src/respaldos/respaldos.service';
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
let sa: string;
let adminA: string;
let adminB: string;
let consejo: string;

const pedir = (token: string, condominio?: string) => {
  const h = { ...bearer(token), ...(condominio ? { 'x-condominio-id': condominio } : {}) };
  return {
    get: (p: string) => e.http.get(`/api/v1${p}`).set(h),
    post: (p: string, d: object = {}) => e.http.post(`/api/v1${p}`).set(h).send(d),
    patch: (p: string, d: object) => e.http.patch(`/api/v1${p}`).set(h).send(d),
  };
};

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const login = async (alias: string, o: Parameters<typeof crearUsuario>[2]) =>
    (await iniciarSesion(e, await crearUsuario(e, alias, o))).token;
  sa = await login('r24-sa', { superadmin: true, mfa: true });
  adminA = await login('r24-a', { roles: [{ condominioId: A, rol: 'ADMINISTRADOR' }], mfa: true });
  adminB = await login('r24-b', { roles: [{ condominioId: B, rol: 'ADMINISTRADOR' }], mfa: true });
  consejo = await login('r24-consejo', { roles: [{ condominioId: A, rol: 'CONSEJO' }] });
});

afterAll(async () => {
  const where = { condominioId: { in: e.condominios } };
  await e.owner.solicitudTitular.deleteMany({ where });
  await e.owner.autorizacionDatos.deleteMany({ where });
  await e.owner.textoDatos.deleteMany({ where });
  await e.owner.solicitudRespaldo.deleteMany({ where: { solicitadoPor: { in: e.usuarios } } });
  await e.cerrar();
});

describe('panel de respaldos', () => {
  it('solo el superadmin lo consulta', async () => {
    expect((await pedir(adminA).get('/admin/respaldos')).status).toBe(403);
    const r = await pedir(sa).get('/admin/respaldos');
    expect(r.status).toBe(200);
    expect(r.body.politica).toMatchObject({
      frecuenciaHoras: 24,
      diarios: 7,
      semanales: 4,
      mensuales: 12,
    });
  });

  it('cambia la política con auditoría y la valida', async () => {
    const nueva = { frecuenciaHoras: 12, diarios: 7, semanales: 4, mensuales: 12 };
    expect((await pedir(sa).patch('/admin/respaldos/politica', nueva)).status).toBe(200);
    expect(
      (await pedir(sa).patch('/admin/respaldos/politica', { ...nueva, diarios: 0 })).status,
    ).toBe(400);
    expect(await eventos(e, { accion: 'respaldo.politica_cambiada' })).not.toHaveLength(0);
    await pedir(sa).patch('/admin/respaldos/politica', { ...nueva, frecuenciaHoras: 24 });
  });

  it('registra una solicitud manual con motivo y no admite dos pendientes', async () => {
    expect((await pedir(sa).post('/admin/respaldos/solicitudes', {})).status).toBe(400);
    expect(
      (await pedir(sa).post('/admin/respaldos/solicitudes', { motivo: 'Antes de desplegar' }))
        .status,
    ).toBe(201);
    expect(
      (await pedir(sa).post('/admin/respaldos/solicitudes', { motivo: 'Otra vez' })).status,
    ).toBe(409);
  });

  it('avisa por correo al superadmin, una sola vez al día', async () => {
    const servicio = e.app.get(RespaldosService);
    await e.owner.parametroSistema.update({
      where: { clave: 'respaldo_ultima_alerta' },
      data: { valor: {} },
    });
    const alertas = () =>
      e.mailer.enviados.filter((c) => c.para === `r24-sa.${e.sufijo}@prueba.test`).length;
    await servicio.avisar();
    await servicio.avisar();
    expect(alertas()).toBe(1);
  });

  it('la aplicación no puede escribir ni borrar el historial', async () => {
    await expect(e.app.get(PrismaService).respaldoEjecucion.deleteMany()).rejects.toThrow();
  });
});

describe('destinos externos y textos legales', () => {
  it('el superadmin configura correo, S3 y monitor; se validan', async () => {
    const destinos = {
      correo: 'copias@demo.test',
      s3Uri: 's3://ficticio/zulu',
      s3Endpoint: '',
      latidoUrl: 'https://monitor.example/ping/abc',
    };
    expect((await pedir(adminA).patch('/admin/respaldos/destinos', destinos)).status).toBe(403);
    const r = await pedir(sa).patch('/admin/respaldos/destinos', destinos);
    expect(r.status).toBe(200);
    expect(r.body.destinos).toEqual(destinos);
    for (const malo of [
      { correo: 'no-es-correo' },
      { s3Uri: 'http://x' },
      { latidoUrl: 'http://interno' },
    ])
      expect(
        (await pedir(sa).patch('/admin/respaldos/destinos', { ...destinos, ...malo })).status,
      ).toBe(400);
    await pedir(sa).patch('/admin/respaldos/destinos', {
      correo: '',
      s3Uri: '',
      s3Endpoint: '',
      latidoUrl: '',
    });
  });

  it('textos: borrador por defecto, versiones nuevas sin borrar y aislados por copropiedad', async () => {
    const borrador = await pedir(adminA, A).get('/datos-personales/textos');
    expect(borrador.body).toMatchObject({ version: 'borrador', aprobadoPor: null });
    expect(borrador.body.politica).toContain('Ley 1581');
    const nuevo = {
      version: 'v1',
      politica: 'Política ficticia aprobada para pruebas. '.repeat(3),
      autorizacion: 'Autorizo el tratamiento de mis datos (texto ficticio).',
      aprobadoPor: 'Asamblea ficticia',
    };
    expect((await pedir(adminA, A).post('/datos-personales/textos', nuevo)).status).toBe(201);
    expect((await pedir(adminA, A).post('/datos-personales/textos', nuevo)).status).toBe(409);
    expect((await pedir(adminA, A).get('/datos-personales/textos')).body.version).toBe('v1');
    expect((await pedir(adminB, B).get('/datos-personales/textos')).body.version).toBe('borrador');
    expect((await pedir(consejo, A).post('/datos-personales/textos', nuevo)).status).toBe(403);
  });

  it('textos: variables resueltas, ajenas rechazadas y no se aprueba con datos por completar', async () => {
    const base = {
      version: 'v2',
      politica: '# Política\n\nResponsable: {{copropiedad.nombre}}, NIT {{copropiedad.nit}}. Texto ficticio.',
      autorizacion: 'Autorizo a {{copropiedad.nombre}} (texto ficticio).',
    };
    const actual = await pedir(adminA, A).get('/datos-personales/textos');
    const nombre = actual.body.valores['copropiedad.nombre'];
    expect(nombre).toBeTruthy();
    const ajena = { ...base, autorizacion: 'Autorizo a {{propietario.nombre}} (ficticio).' };
    expect((await pedir(adminA, A).post('/datos-personales/textos', ajena)).status).toBe(400);
    const incompleto = { ...base, autorizacion: 'Desde [completar fecha] (texto ficticio).', aprobadoPor: 'Asamblea ficticia' };
    expect((await pedir(adminA, A).post('/datos-personales/textos', incompleto)).status).toBe(400);
    const r = await pedir(adminA, A).post('/datos-personales/textos', { ...base, aprobadoPor: 'Asamblea ficticia' });
    expect(r.status).toBe(201);
    expect(r.body.politica).toContain('{{copropiedad.nombre}}');
    expect(r.body.politicaFinal).toContain(nombre);
    expect(r.body.politicaFinal).not.toContain('{{');
  });
});

describe('datos personales', () => {
  const autorizacion = {
    titular: 'Persona Ficticia',
    documento: '000111',
    finalidad: 'Administración de la copropiedad',
    versionPolitica: 'v1',
    canal: 'PRESENCIAL',
  };
  const solicitud = {
    titular: 'Persona Ficticia',
    documento: '000111',
    tipo: 'CONSULTA',
    detalle: 'Pide copia de sus datos',
    fechaRecibida: '2026-12-14',
  };

  it('registra y revoca una autorización, sin borrarla', async () => {
    const c = await pedir(adminA, A).post('/datos-personales/autorizaciones', autorizacion);
    expect(c.status).toBe(201);
    const r = await pedir(adminA, A).post(`/datos-personales/autorizaciones/${c.body.id}/revocar`);
    expect(r.status).toBe(201);
    expect(r.body.revocadaEn).not.toBeNull();
    expect(
      (await pedir(adminA, A).post(`/datos-personales/autorizaciones/${c.body.id}/revocar`)).status,
    ).toBe(409);
  });

  it('calcula el plazo, prorroga una vez y cierra con respuesta', async () => {
    const c = await pedir(adminA, A).post('/datos-personales/solicitudes', solicitud);
    expect(c.status).toBe(201);
    expect(c.body.fechaLimite).toBe('2026-12-28');
    const p = await pedir(adminA, A).patch(`/datos-personales/solicitudes/${c.body.id}`, {
      estado: 'EN_TRAMITE',
      prorrogar: true,
    });
    expect(p.body.fechaLimite).toBe('2027-01-04');
    expect(
      (
        await pedir(adminA, A).patch(`/datos-personales/solicitudes/${c.body.id}`, {
          estado: 'ATENDIDA',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await pedir(adminA, A).patch(`/datos-personales/solicitudes/${c.body.id}`, {
          estado: 'ATENDIDA',
          respuesta: 'Se entregó copia',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await pedir(adminA, A).patch(`/datos-personales/solicitudes/${c.body.id}`, {
          estado: 'EN_TRAMITE',
        })
      ).status,
    ).toBe(409);
    expect(
      await eventos(e, { accion: 'datos.solicitud_actualizada', objetoId: c.body.id }),
    ).toHaveLength(2);
  });

  it('B no ve ni modifica lo de A; CONSEJO no accede', async () => {
    const c = await pedir(adminA, A).post('/datos-personales/solicitudes', solicitud);
    const lista = await pedir(adminB, B).get('/datos-personales/solicitudes');
    expect(lista.body).toEqual([]);
    expect(
      (
        await pedir(adminB, B).patch(`/datos-personales/solicitudes/${c.body.id}`, {
          estado: 'EN_TRAMITE',
        })
      ).status,
    ).toBe(404);
    expect((await pedir(consejo, A).get('/datos-personales/solicitudes')).status).toBe(403);
  });
});
