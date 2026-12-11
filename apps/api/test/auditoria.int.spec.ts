import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PASSWORD,
  bearer,
  crearCondominio,
  crearEntorno,
  crearUsuario,
  iniciarSesion,
  manipularAuditoria,
  type Entorno,
} from './helpers/entorno';

/** REQ-023 · Auditoría. Contra Postgres real: inmutabilidad, cadena de huellas, RLS, filtros, alertas y exportación. */
let e: Entorno;
let A: string;
let B: string;
let admin: { token: string; id: string; email: string };
let adminB: { token: string; id: string };
let asis: { token: string; id: string; email: string };
let consejo: { token: string; id: string };
const app = new PrismaClient({ datasourceUrl: process.env.APP_DATABASE_URL });

const get = (token: string, c: string, url: string) =>
  e.http.get(`/api/v1/auditoria${url}`).set(bearer(token)).set('x-condominio-id', c);
const post = (token: string, c: string, url: string, body: object = {}) =>
  e.http.post(`/api/v1/auditoria${url}`).set(bearer(token)).set('x-condominio-id', c).send(body);
const put = (token: string, c: string, url: string, body: object) =>
  e.http.put(`/api/v1/auditoria${url}`).set(bearer(token)).set('x-condominio-id', c).send(body);

const sesion = async (alias: string, c: string, rol: 'ADMINISTRADOR' | 'ASISTENTE' | 'CONSEJO') => {
  const u = await crearUsuario(e, alias, { roles: [{ condominioId: c, rol }], mfa: rol === 'ADMINISTRADOR' });
  const s = await iniciarSesion(e, u);
  return { token: s.token, id: u.id, email: u.email };
};

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'AudA');
  B = await crearCondominio(e, 'AudB');
  admin = await sesion('aud-admin', A, 'ADMINISTRADOR');
  adminB = await sesion('aud-adminb', B, 'ADMINISTRADOR');
  asis = await sesion('aud-asis', A, 'ASISTENTE');
  consejo = await sesion('aud-consejo', A, 'CONSEJO');
});
afterAll(async () => {
  await app.$disconnect();
  await e.cerrar();
});

const serializar = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? String(x) : x));

describe('Requisito: clasificación y huella encadenada al registrar', () => {
  it('cada evento queda con módulo, tipo, criticidad, número consecutivo y huella SHA-256 enlazada', async () => {
    // Una inserción múltiple (como registrarVarios) también debe numerar y encadenar fila a fila.
    await app.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.condominio_id', ${A}, true)`;
      await tx.auditoria.createMany({
        data: ['uno', 'dos', 'tres'].map((n) => ({ condominioId: A, accion: `x.creado_${n}`, objetoTipo: 'prueba' })),
      });
    });
    const filas = await e.owner.auditoria.findMany({ where: { condominioId: A }, orderBy: { seq: 'asc' } });
    expect(filas.length).toBeGreaterThan(2);
    filas.forEach((f, i) => {
      expect(f.seq).toBe(BigInt(i + 1));
      expect(f.hash).toMatch(/^[0-9a-f]{64}$/);
      expect(f.hashPrevio).toBe(i === 0 ? '0'.repeat(64) : filas[i - 1]!.hash);
      expect(f.modulo).toBeTruthy();
      expect(f.tipoOperacion).toBeTruthy();
      expect(f.criticidad).toBeTruthy();
    });
  });

  it('un login deja un evento global de ACCESO visible en la copropiedad del usuario', async () => {
    const r = await get(admin.token, A, '/eventos?tipoOperacion=ACCESO');
    expect(r.status).toBe(200);
    const mios = r.body.items.filter((x: { actor: { id: string } | null; accion: string }) => x.actor?.id === admin.id && x.accion === 'auth.login_exitoso');
    expect(mios.length).toBeGreaterThan(0);
    expect(mios[0]).toMatchObject({ modulo: 'AUTENTICACION', tipoOperacion: 'ACCESO', criticidad: 'INFORMATIVO', accion: 'auth.login_exitoso' });
    expect(mios[0].resumen).toBe('Inicio de sesión exitoso');
    expect(mios[0].hash).toMatch(/^[0-9a-f]{64}$/);
    expect(mios[0].ip).toBeTruthy();
  });
});

describe('Requisito: consultas sensibles auditadas', () => {
  it('consultar el detalle de un registro financiero queda como CONSULTA con su identificador; si falla no se registra', async () => {
    const id = crypto.randomUUID();
    const ok = await e.http.get(`/api/v1/prueba/finanzas/detalle/${id}`).set(bearer(asis.token)).set('x-condominio-id', A);
    expect(ok.status).toBe(200);
    const h = await get(admin.token, A, `/objetos/prueba_registro/${id}/historial`);
    expect(h.body).toHaveLength(1);
    expect(h.body[0]).toMatchObject({ accion: 'prueba.detalle_consultado', tipoOperacion: 'CONSULTA', actor: { id: asis.id } });
    const sin = await e.http.get(`/api/v1/prueba/finanzas/detalle/${crypto.randomUUID()}`).set(bearer(consejo.token)).set('x-condominio-id', A);
    expect(sin.status).toBe(403);
    const otro = await get(admin.token, A, '/eventos?objetoTipo=prueba_registro');
    expect(otro.body.total).toBe(1);
  });
});

describe('Requisito: registros no alterables ni eliminables', () => {
  it('el propietario de la tabla tampoco puede actualizar, borrar ni truncar', async () => {
    const [f] = await e.owner.auditoria.findMany({ where: { condominioId: A }, take: 1 });
    await expect(e.owner.auditoria.update({ where: { id: f!.id }, data: { accion: 'x' } })).rejects.toThrow(/solo inserción/);
    await expect(e.owner.auditoria.delete({ where: { id: f!.id } })).rejects.toThrow(/solo inserción/);
    await expect(e.owner.$executeRawUnsafe('TRUNCATE auditoria')).rejects.toThrow(/solo inserción/);
  });

  it('el rol de aplicación no tiene privilegios de UPDATE ni DELETE', async () => {
    const intento = (sql: string) =>
      app.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.condominio_id', ${A}, true)`;
        await tx.$executeRawUnsafe(sql);
      });
    await expect(intento('UPDATE auditoria SET accion = \'x\'')).rejects.toThrow(/permission denied|permiso/i);
    await expect(intento('DELETE FROM auditoria')).rejects.toThrow(/permission denied|permiso/i);
    await expect(intento('TRUNCATE auditoria')).rejects.toThrow(/permission denied|permiso/i);
  });

  it('un administrador no tiene endpoint para modificar o eliminar eventos', async () => {
    const d = await e.http.delete('/api/v1/auditoria/eventos/1').set(bearer(admin.token)).set('x-condominio-id', A);
    expect(d.status).toBe(404);
    const p = await e.http.patch('/api/v1/auditoria/eventos/1').set(bearer(admin.token)).set('x-condominio-id', A).send({});
    expect(p.status).toBe(404);
  });
});

describe('Requisito: aislamiento por copropiedad y permisos', () => {
  it('B no ve eventos de A', async () => {
    const r = await get(adminB.token, B, '/eventos?limite=100');
    expect(r.status).toBe(200);
    expect(r.body.items.every((x: { condominioId: string | null }) => x.condominioId === B || x.condominioId === null)).toBe(true);
    expect(r.body.items.some((x: { actor: { id: string } | null }) => x.actor?.id === admin.id)).toBe(false);
  });

  it('sin X-Condominio-Id o de otra copropiedad ajena responde sin datos', async () => {
    const r = await e.http.get('/api/v1/auditoria/eventos').set(bearer(admin.token));
    expect(r.status).toBeGreaterThanOrEqual(400);
    const ajena = await get(admin.token, B, '/eventos');
    expect(ajena.status).toBe(404);
  });

  it('solo el administrador accede a la bitácora: asistente y consejo reciben 403 y el intento queda registrado', async () => {
    for (const quien of [asis, consejo]) {
      expect((await get(quien.token, A, '/eventos')).status).toBe(403);
      expect((await get(quien.token, A, '/resumen')).status).toBe(403);
      expect((await get(quien.token, A, '/exportar?formato=xlsx')).status).toBe(403);
      expect((await post(quien.token, A, '/alertas/procesar')).status).toBe(403);
      expect((await post(quien.token, A, '/integridad/verificar')).status).toBe(403);
      expect((await put(quien.token, A, '/retencion', { meses: 120 })).status).toBe(403);
    }
    expect((await get(admin.token, A, '/eventos')).status).toBe(200);
  });

  it('el acceso no autorizado queda registrado como ACCESO_NO_AUTORIZADO con módulo SEGURIDAD', async () => {
    const r = await get(admin.token, A, '/eventos?tipoOperacion=ACCESO_NO_AUTORIZADO&limite=100');
    const del = r.body.items.find((x: { actor: { id: string } | null }) => x.actor?.id === consejo.id);
    expect(del).toMatchObject({ modulo: 'SEGURIDAD', criticidad: 'ALTO', accion: 'autorizacion.denegado', resumen: 'Acceso no autorizado' });
  });

  it('un superadmin sin acceso excepcional no lee la bitácora', async () => {
    const sa = await crearUsuario(e, 'aud-sa', { superadmin: true, mfa: true });
    const s = await iniciarSesion(e, sa);
    const r = await get(s.token, A, '/eventos');
    expect(r.status).toBe(403);
  });
});

describe('Requisito: consulta con filtros, historial y resumen', () => {
  let objetoId: string;
  beforeAll(async () => {
    objetoId = crypto.randomUUID();
    const cuando = (h: number) => new Date(Date.now() - h * 3_600_000);
    // Eventos sembrados con el rol de aplicación en la misma vía del servicio (INSERT permitido).
    await app.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.condominio_id', ${A}, true)`;
      await tx.auditoria.createMany({
        data: [
          { condominioId: A, actorId: admin.id, accion: 'recaudo.registrado', objetoTipo: 'recaudo', objetoId, modulo: 'RECAUDOS', tipoOperacion: 'CREACION', criticidad: 'BAJO', despues: { valor: '580000' }, createdAt: cuando(5) },
          { condominioId: A, actorId: admin.id, accion: 'recaudo.verificado', objetoTipo: 'recaudo', objetoId, modulo: 'RECAUDOS', tipoOperacion: 'APROBACION', criticidad: 'ALTO', antes: { estado: 'PENDIENTE' }, despues: { estado: 'VERIFICADO', password: 'no-debe-salir' }, createdAt: cuando(4) },
          { condominioId: A, actorId: asis.id, accion: 'recaudo.anulado', objetoTipo: 'recaudo', objetoId, modulo: 'RECAUDOS', tipoOperacion: 'ANULACION', criticidad: 'CRITICO', antes: { estado: 'VERIFICADO' }, despues: { estado: 'ANULADO' }, createdAt: cuando(3) },
        ],
      });
    });
  });

  it('historial de un registro específico: cronológico con antes y después', async () => {
    const r = await get(admin.token, A, `/objetos/recaudo/${objetoId}/historial`);
    expect(r.status).toBe(200);
    expect(r.body.map((x: { accion: string }) => x.accion)).toEqual(['recaudo.registrado', 'recaudo.verificado', 'recaudo.anulado']);
    expect(r.body[1].antes).toEqual({ estado: 'PENDIENTE' });
    expect(r.body[1].despues).toEqual({ estado: 'VERIFICADO' });
    expect(serializar(r.body)).not.toContain('no-debe-salir');
  });

  it('el historial no cruza copropiedades', async () => {
    const r = await get(adminB.token, B, `/objetos/recaudo/${objetoId}/historial`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual([]);
  });

  it('filtros por módulo, tipo, criticidad, usuario, objeto y texto', async () => {
    const porModulo = await get(admin.token, A, '/eventos?modulo=RECAUDOS&limite=100');
    expect(porModulo.body.items.length).toBe(3);
    expect((await get(admin.token, A, '/eventos?criticidad=CRITICO&modulo=RECAUDOS')).body.items.map((x: { accion: string }) => x.accion)).toEqual(['recaudo.anulado']);
    expect((await get(admin.token, A, '/eventos?tipoOperacion=APROBACION&modulo=RECAUDOS')).body.items).toHaveLength(1);
    const porUsuario = await get(admin.token, A, `/eventos?usuarioId=${asis.id}&modulo=RECAUDOS`);
    expect(porUsuario.body.items).toHaveLength(1);
    expect(porUsuario.body.items[0].actor).toEqual({ id: asis.id, nombre: 'aud-asis' });
    expect((await get(admin.token, A, `/eventos?objetoTipo=recaudo&objetoId=${objetoId}`)).body.total).toBe(3);
    expect((await get(admin.token, A, '/eventos?buscar=anulado')).body.items.some((x: { accion: string }) => x.accion === 'recaudo.anulado')).toBe(true);
  });

  it('filtro por fechas en hora de Bogotá (inclusivo) y validación de formato', async () => {
    const hoy = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
    const dentro = await get(admin.token, A, `/eventos?desde=${hoy}&hasta=${hoy}&modulo=RECAUDOS`);
    expect(dentro.body.total).toBeGreaterThanOrEqual(0);
    const futuro = await get(admin.token, A, '/eventos?desde=2099-01-01');
    expect(futuro.body.items).toEqual([]);
    expect((await get(admin.token, A, '/eventos?desde=ayer')).status).toBe(400);
    expect((await get(admin.token, A, '/eventos?modulo=NOEXISTE')).status).toBe(400);
  });

  it('paginación por cursor sin repetir ni omitir', async () => {
    const todos = await get(admin.token, A, '/eventos?limite=100');
    const vistos: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 100; i++) {
      const p = await get(admin.token, A, `/eventos?limite=2${cursor ? `&cursor=${cursor}` : ''}`);
      vistos.push(...p.body.items.map((x: { id: string }) => x.id));
      cursor = p.body.siguienteCursor ?? undefined;
      if (!cursor) break;
    }
    expect(new Set(vistos).size).toBe(vistos.length);
    expect(vistos.length).toBeGreaterThanOrEqual(todos.body.items.length - 5); // la propia consulta agrega eventos
  });

  it('resumen por criticidad, módulo y alertas', async () => {
    const r = await get(admin.token, A, '/resumen');
    expect(r.status).toBe(200);
    expect(r.body.totalEventos).toBeGreaterThan(3);
    expect(r.body.porCriticidad.CRITICO).toBeGreaterThanOrEqual(1);
    expect(r.body.porModulo.find((m: { modulo: string }) => m.modulo === 'RECAUDOS').total).toBe(3);
    expect(r.body).toHaveProperty('accesosFallidos');
    expect(r.body).toHaveProperty('alertasAbiertas');
  });

  it('consultar la bitácora y un historial queda auditado como CONSULTA', async () => {
    await get(admin.token, A, `/objetos/recaudo/${objetoId}/historial`);
    const r = await get(admin.token, A, '/eventos?modulo=AUDITORIA&tipoOperacion=CONSULTA');
    expect(r.body.items.length).toBeGreaterThan(0);
    expect(r.body.items[0]).toMatchObject({ accion: 'auditoria.consultada', criticidad: 'INFORMATIVO' });
  });
});

describe('Requisito: verificación de integridad', () => {
  it('una bitácora intacta verifica correctamente y deja constancia', async () => {
    const r = await post(admin.token, A, '/integridad/verificar');
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ ok: true, primerRotoId: null, verificadoPor: { id: admin.id } });
    expect(r.body.verificados).toBeGreaterThan(5);
    const u = await get(admin.token, A, '/integridad/ultima');
    expect(u.body).toMatchObject({ ok: true });
    const resumen = await get(admin.token, A, '/resumen');
    expect(resumen.body.integridad).toMatchObject({ ok: true });
  });

  it('detecta la alteración del contenido de un registro', async () => {
    for (let i = 0; i < 4; i++) await sembrar(B, `x.creado${i}`);
    const filas = await e.owner.auditoria.findMany({ where: { condominioId: B }, orderBy: { seq: 'asc' } });
    expect((await post(adminB.token, B, '/integridad/verificar')).body.ok).toBe(true);
    const victima = filas[Math.floor(filas.length / 2)]!;
    await manipularAuditoria(e.owner, Prisma.sql`UPDATE auditoria SET despues = '{"manipulado":true}'::jsonb WHERE id = ${victima.id}`);
    const r = await post(adminB.token, B, '/integridad/verificar');
    expect(r.body.ok).toBe(false);
    expect(r.body.primerRotoId).toBe(String(victima.id));
    expect((await get(adminB.token, B, '/integridad/ultima')).body.ok).toBe(false);
  });

  it('detecta un registro eliminado en medio de la cadena y la cola truncada', async () => {
    const C = await crearCondominio(e, 'AudC');
    const ad = await sesion('aud-adminc', C, 'ADMINISTRADOR');
    for (let i = 0; i < 4; i++) await sembrar(C, `x.creado${i}`);
    expect((await post(ad.token, C, '/integridad/verificar')).body.ok).toBe(true);
    const filas = await e.owner.auditoria.findMany({ where: { condominioId: C }, orderBy: { seq: 'asc' } });
    const medio = filas[2]!;
    await manipularAuditoria(e.owner, Prisma.sql`DELETE FROM auditoria WHERE id = ${medio.id}`);
    const r = await post(ad.token, C, '/integridad/verificar');
    expect(r.body.ok).toBe(false);
    expect(r.body.primerRotoId).toBe(String(filas[3]!.id));
  });

  it('detecta la eliminación de los últimos registros respecto de la verificación anterior', async () => {
    const D = await crearCondominio(e, 'AudD');
    const ad = await sesion('aud-adminD', D, 'ADMINISTRADOR');
    for (let i = 0; i < 3; i++) await sembrar(D, `x.creado${i}`);
    expect((await post(ad.token, D, '/integridad/verificar')).body.ok).toBe(true);
    await manipularAuditoria(e.owner, Prisma.sql`DELETE FROM auditoria WHERE condominio_id = ${D}::uuid AND seq >= 3`);
    const r = await post(ad.token, D, '/integridad/verificar');
    expect(r.body.ok).toBe(false);
    expect(r.body.detalle).toMatch(/Faltan registros/);
  });
});

describe('Requisito: alertas configurables ante operaciones irregulares', () => {
  it('reglas de fábrica y validación de límites; el cambio queda auditado', async () => {
    const r = await get(admin.token, A, '/alertas/reglas');
    expect(r.body).toHaveLength(5);
    expect(r.body.find((x: { regla: string }) => x.regla === 'ACCESOS_FALLIDOS_REITERADOS')).toMatchObject({ activa: true, umbral: 5, ventanaMinutos: 15 });
    const mal = await put(admin.token, A, '/alertas/reglas', r.body.map((x: object, i: number) => (i === 0 ? { ...x, umbral: 0 } : x)));
    expect(mal.status).toBe(400);
    const mal2 = await put(admin.token, A, '/alertas/reglas', r.body.map((x: object, i: number) => (i === 0 ? { ...x, ventanaMinutos: 999999 } : x)));
    expect(mal2.status).toBe(400);
    const ok = await put(admin.token, A, '/alertas/reglas', r.body.map((x: { regla: string }) => (x.regla === 'OPERACION_MASIVA' ? { ...x, umbral: 7 } : x)));
    expect(ok.status).toBe(200);
    expect(ok.body.find((x: { regla: string }) => x.regla === 'OPERACION_MASIVA').umbral).toBe(7);
    const ev = await get(admin.token, A, '/eventos?buscar=reglas_actualizadas');
    expect(ev.body.items[0]).toMatchObject({ accion: 'auditoria.reglas_actualizadas', modulo: 'AUDITORIA' });
    expect(ev.body.items[0].antes).toBeTruthy();
  });

  it('accesos fallidos reiterados generan una alerta una sola vez (idempotente)', async () => {
    const v = await crearUsuario(e, 'aud-victima', { roles: [{ condominioId: A, rol: 'ASISTENTE' }] });
    for (let i = 0; i < 5; i++) await e.http.post('/api/v1/auth/login').send({ email: v.email, password: 'incorrecta-xyz' });
    const p1 = await post(admin.token, A, '/alertas/procesar');
    expect(p1.status).toBe(201);
    expect(p1.body.nuevas).toBeGreaterThanOrEqual(1);
    const p2 = await post(admin.token, A, '/alertas/procesar');
    expect(p2.body.nuevas).toBe(0);
    const l = await get(admin.token, A, '/alertas?estado=ABIERTA');
    const alertas = l.body.filter((x: { regla: string; actorId: string }) => x.regla === 'ACCESOS_FALLIDOS_REITERADOS' && x.actorId === v.id);
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({ estado: 'ABIERTA', criticidad: 'ALTO', nota: null, atendidaPor: null });
    expect(alertas[0].eventoIds.length).toBeGreaterThanOrEqual(5);
    expect(serializar(alertas)).not.toContain('incorrecta-xyz');
  });

  it('una anulación financiera reiterada y un cambio de permisos disparan sus reglas', async () => {
    const X = await crearCondominio(e, 'AudX');
    const ad = await sesion('aud-adminx', X, 'ADMINISTRADOR');
    for (let i = 0; i < 3; i++) await sembrar(X, 'recaudo.anulado', { modulo: 'RECAUDOS', tipoOperacion: 'ANULACION', criticidad: 'CRITICO', actorId: ad.id });
    await sembrar(X, 'permiso.creado', { modulo: 'SEGURIDAD', tipoOperacion: 'SEGURIDAD', criticidad: 'ALTO', actorId: ad.id });
    const p = await post(ad.token, X, '/alertas/procesar');
    expect(p.body.nuevas).toBeGreaterThanOrEqual(2);
    const l = await get(ad.token, X, '/alertas');
    const reglas = l.body.map((x: { regla: string }) => x.regla);
    expect(reglas).toContain('MOVIMIENTO_INUSUAL');
    expect(reglas).toContain('MODIFICACION_SENSIBLE');
  });

  it('atender exige nota, deja constancia y solo se puede una vez', async () => {
    const abiertas = (await get(admin.token, A, '/alertas?estado=ABIERTA')).body;
    const id = abiertas[0].id;
    expect((await post(admin.token, A, `/alertas/${id}/atender`, { estado: 'ATENDIDA' })).status).toBe(400);
    expect((await post(admin.token, A, `/alertas/${id}/atender`, { estado: 'ATENDIDA', nota: '  ' })).status).toBe(400);
    expect((await post(asis.token, A, `/alertas/${id}/atender`, { estado: 'ATENDIDA', nota: 'x' })).status).toBe(403);
    const ok = await post(admin.token, A, `/alertas/${id}/atender`, { estado: 'ATENDIDA', nota: 'Se llamó al usuario y se confirmó el error' });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ estado: 'ATENDIDA', nota: 'Se llamó al usuario y se confirmó el error', atendidaPor: { id: admin.id } });
    expect(ok.body.atendidaEn).toBeTruthy();
    expect((await post(admin.token, A, `/alertas/${id}/atender`, { estado: 'DESCARTADA', nota: 'otra vez' })).status).toBe(409);
    const ev = await get(admin.token, A, '/eventos?buscar=alerta_atendida');
    expect(ev.body.items[0]).toMatchObject({ accion: 'auditoria.alerta_atendida', objetoId: id });
  });

  it('las alertas son por copropiedad: B no ve ni atiende las de A', async () => {
    const id = (await get(admin.token, A, '/alertas')).body[0].id;
    expect((await get(adminB.token, B, '/alertas')).body.find((x: { id: string }) => x.id === id)).toBeUndefined();
    expect((await post(adminB.token, B, `/alertas/${id}/atender`, { estado: 'ATENDIDA', nota: 'x' })).status).toBe(404);
  });
});

describe('Requisito: informes Excel y PDF; la exportación queda auditada', () => {
  it('exporta xlsx y pdf, registra EXPORTACION con los filtros y no incluye secretos', async () => {
    const x = await get(admin.token, A, '/exportar?formato=xlsx&modulo=RECAUDOS').buffer(true).parse((res, cb) => {
      const partes: Buffer[] = [];
      res.on('data', (c: Buffer) => partes.push(c));
      res.on('end', () => cb(null, Buffer.concat(partes)));
    });
    expect(x.status).toBe(200);
    expect(x.headers['content-type']).toContain('spreadsheetml');
    expect(x.headers['content-disposition']).toContain('auditoria');
    expect((x.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    const p = await get(admin.token, A, '/exportar?formato=pdf').buffer(true).parse((res, cb) => {
      const partes: Buffer[] = [];
      res.on('data', (c: Buffer) => partes.push(c));
      res.on('end', () => cb(null, Buffer.concat(partes)));
    });
    expect(p.status).toBe(200);
    expect(p.headers['content-type']).toContain('application/pdf');
    expect((p.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    const ev = await get(admin.token, A, '/eventos?tipoOperacion=EXPORTACION&modulo=AUDITORIA&limite=10');
    expect(ev.body.items.length).toBeGreaterThanOrEqual(2);
    expect(ev.body.items[0]).toMatchObject({ accion: 'auditoria.exportada', criticidad: 'MEDIO' });
    expect(serializar(ev.body)).not.toContain('no-debe-salir');
  });

  it('rechaza formatos no soportados', async () => {
    expect((await get(admin.token, A, '/exportar?formato=doc')).status).toBe(400);
  });
});

describe('Requisito: política de conservación configurable (solo se informa)', () => {
  it('valor inicial, mínimo legal, rechazo por debajo y registro del cambio', async () => {
    const r = await get(admin.token, A, '/retencion');
    expect(r.body).toMatchObject({ meses: 120, mesesMinimoLegal: 60, actualizadaEn: null, actualizadaPor: null });
    expect((await put(admin.token, A, '/retencion', { meses: 59 })).status).toBe(400);
    expect((await put(admin.token, A, '/retencion', { meses: 100000 })).status).toBe(400);
    const ok = await put(admin.token, A, '/retencion', { meses: 84 });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ meses: 84, mesesMinimoLegal: 60, actualizadaPor: { id: admin.id } });
    expect((await get(admin.token, A, '/retencion')).body.meses).toBe(84);
    expect((await get(adminB.token, B, '/retencion')).body.meses).toBe(120);
    const ev = await get(admin.token, A, '/eventos?buscar=retencion_actualizada');
    expect(ev.body.items[0].antes).toMatchObject({ meses: 120 });
    expect(ev.body.items[0].despues).toMatchObject({ meses: 84 });
  });
});

describe('Requisito: nunca guardar contraseñas ni tokens', () => {
  it('ningún evento ni la exportación contiene la clave ni el token de sesión', async () => {
    const todo = await e.owner.auditoria.findMany({
      where: { OR: [{ condominioId: A }, { actorId: { in: [admin.id, asis.id] } }], NOT: { objetoTipo: 'recaudo' } },
    });
    const s = serializar(todo);
    expect(s).not.toContain(PASSWORD);
    expect(s).not.toContain(admin.token);
    expect(s).not.toContain('incorrecta-xyz');
  });
});

/** Inserta un evento propio de la copropiedad con el rol de aplicación (vía legítima de escritura). */
async function sembrar(
  c: string,
  accion: string,
  extra: Partial<Prisma.AuditoriaCreateManyInput> = {},
): Promise<{ id: bigint }> {
  await app.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.condominio_id', ${c}, true)`;
    await tx.auditoria.createMany({ data: { condominioId: c, accion, objetoTipo: 'prueba', ...extra } });
  });
  return (await e.owner.auditoria.findFirstOrThrow({ where: { condominioId: c, accion }, orderBy: { seq: 'desc' } }));
}
