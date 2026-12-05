/**
 * REQ-009 · PQRS. Cubre CA-01 a CA-07: radicación e idempotencia, plazos solo con configuración aprobada,
 * asignación sin reiniciar plazo, respuestas con fallo de envío, cierre con evidencia, consulta pública
 * y aislamiento entre copropiedades. Datos ficticios.
 */
import { sumarDiasHabiles } from '@zulu/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { bearer, crearCondominio, crearEntorno, crearUsuario, eventos, iniciarSesion, type Entorno } from './helpers/entorno';

type S = { token: string; id: string };
let e: Entorno;
let A: string;
let B: string;
let admin: S;
let adminB: S;
let asistente: S;
let contadora: S;
let unidadA: string;

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

const cliente = (s: S, c: string) => {
  const con = (r: ReturnType<Entorno['http']['get']>) => r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    getBin: (p: string) =>
      con(e.http.get(`/api/v1${p}`)).buffer(true).parse((res, cb) => {
        const partes: Buffer[] = [];
        res.on('data', (x: Buffer) => partes.push(x));
        res.on('end', () => cb(null, Buffer.concat(partes)));
      }),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
  };
};

let seq = 0;
const datos = (extra: object = {}) => ({
  tipo: 'PETICION', canal: 'WEB', asunto: 'Goteras en zona común', descripcion: 'Hay goteras en el salón social.',
  solicitanteNombre: 'Residente Ficticio', solicitanteCorreo: 'residente@demo.test', claveIdempotencia: `clave-${e.sufijo}-${++seq}`, ...extra,
});
async function radicar(s: S = admin, extra: object = {}, c = A) {
  const r = await cliente(s, c).post('/pqrs/casos', datos(extra));
  if (r.status !== 201) throw new Error(`radicar ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string; numero: number; codigo: string; codigoSeguimiento: string; fechaVencimiento: string | null; mensaje: string };
}
const detalle = (s: S, id: string, c = A) => cliente(s, c).get(`/pqrs/casos/${id}`);

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADORA' | 'ASISTENTE' | 'CONTADORA'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id };
  };
  admin = await mk('pq-admin', A, 'ADMINISTRADORA');
  adminB = await mk('pq-adminb', B, 'ADMINISTRADORA');
  asistente = await mk('pq-asistente', A, 'ASISTENTE');
  contadora = await mk('pq-contadora', A, 'CONTADORA');
  unidadA = (await e.owner.unidadPrivada.create({ data: { condominioId: A, codigo: 'Villa 7', tipo: 'VILLA' } })).id;
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.pqrsRespuesta.deleteMany({ where: enC });
  await e.owner.pqrsActuacion.deleteMany({ where: enC });
  await e.owner.pqrsAsignacion.deleteMany({ where: enC });
  await e.owner.pqrsCaso.deleteMany({ where: enC });
  await e.owner.pqrsPlazoConfig.deleteMany({ where: enC });
  await e.owner.pqrsFestivo.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('REQ-009 · radicación (CA-01, CA-02)', () => {
  it('radica con consecutivo, código de seguimiento y expediente digital del área 08', async () => {
    const a = await radicar(admin, { unidadId: unidadA });
    const b = await radicar(asistente, { tipo: 'QUEJA' });
    expect(a.codigo).toMatch(/^PQRS-\d{4}$/);
    expect(b.numero).toBe(a.numero + 1);
    expect(a.codigoSeguimiento).toMatch(/^[A-F0-9]{10}$/);
    expect(a.mensaje).toBe('Solicitud radicada correctamente');
    const caso = await e.owner.pqrsCaso.findFirstOrThrow({ where: { id: a.id } });
    expect(caso.codigoHash).not.toContain(a.codigoSeguimiento);
    const digital = await e.owner.expedienteDigital.findFirstOrThrow({ where: { id: caso.expedienteDigitalId } });
    expect(digital).toMatchObject({ area: '08', codigo: a.codigo, condominioId: A });
    const d = await detalle(admin, a.id);
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({ estado: 'RADICADA', tipo: 'PETICION', vencimiento: 'SIN_PLAZO' });
    expect(JSON.stringify(d.body)).not.toContain(a.codigoSeguimiento);
  });

  it('exige los campos obligatorios y rechaza datos inválidos', async () => {
    for (const mal of [{ asunto: '' }, { solicitanteNombre: '' }, { tipo: 'OTRA' }, { descripcion: '' }, { claveIdempotencia: 'x' }, { solicitanteCorreo: 'no-correo' }]) {
      expect((await cliente(admin, A).post('/pqrs/casos', datos(mal))).status).toBe(400);
    }
  });

  it('es idempotente y no duplica con la misma clave, ni siquiera en paralelo', async () => {
    const clave = `idem-${e.sufijo}-1`;
    const r = await Promise.all([1, 2, 3].map(() => cliente(admin, A).post('/pqrs/casos', datos({ claveIdempotencia: clave }))));
    expect(r.every((x) => x.status === 201)).toBe(true);
    expect(new Set(r.map((x) => x.body.id)).size).toBe(1);
    expect(await e.owner.pqrsCaso.count({ where: { condominioId: A, claveIdempotencia: clave } })).toBe(1);
  });

  it('el consecutivo no se repite con radicaciones simultáneas', async () => {
    const r = await Promise.all(Array.from({ length: 5 }, () => radicar(admin)));
    expect(new Set(r.map((x) => x.numero)).size).toBe(5);
  });

  it('permite radicar a quien tiene crear, y no a la contadora', async () => {
    expect((await cliente(contadora, A).post('/pqrs/casos', datos())).status).toBe(403);
    expect((await cliente(contadora, A).get('/pqrs/casos')).status).toBe(403);
  });
});

describe('REQ-009 · plazos (CA-03)', () => {
  it('sin configuración aprobada el caso queda sin plazo y solo se calcula con ella', async () => {
    const sin = await radicar(admin, { tipo: 'RECLAMO' });
    expect(sin.fechaVencimiento).toBeNull();
    expect((await cliente(asistente, A).post('/pqrs/plazos', { tipo: 'RECLAMO', dias: 5, diasHabiles: true })).status).toBe(403);
    const cfg = await cliente(admin, A).post('/pqrs/plazos', { tipo: 'RECLAMO', dias: 5, diasHabiles: true });
    expect(cfg.status).toBe(201);
    expect((await cliente(admin, A).post('/pqrs/plazos', { tipo: 'RECLAMO', dias: 0, diasHabiles: true })).status).toBe(400);
    const con = await radicar(admin, { tipo: 'RECLAMO' });
    expect(con.fechaVencimiento).toBe(sumarDiasHabiles(hoy(), 5, []));
    const d = await detalle(admin, con.id);
    expect(d.body).toMatchObject({ plazoDias: 5 });
    const lista = await cliente(admin, A).get('/pqrs/plazos');
    expect((lista.body as { tipo: string; aprobadoPor: string }[]).some((p) => p.tipo === 'RECLAMO' && p.aprobadoPor === admin.id)).toBe(true);
  });

  it('los festivos configurados se saltan al calcular y se auditan', async () => {
    await cliente(admin, A).post('/pqrs/plazos', { tipo: 'SUGERENCIA', dias: 1, diasHabiles: true });
    const manana = sumarDiasHabiles(hoy(), 1, []);
    expect((await cliente(admin, A).post('/pqrs/festivos', { fecha: manana, nombre: 'Festivo de prueba' })).status).toBe(201);
    expect((await cliente(admin, A).post('/pqrs/festivos', { fecha: manana, nombre: 'Repetido' })).status).toBe(409);
    const c = await radicar(admin, { tipo: 'SUGERENCIA' });
    expect(c.fechaVencimiento).toBe(sumarDiasHabiles(hoy(), 1, [manana]));
    expect(c.fechaVencimiento).not.toBe(manana);
    expect((await eventos(e, { accion: 'pqrs.festivo_creado', condominioId: A })).length).toBeGreaterThan(0);
    expect((await eventos(e, { accion: 'pqrs.plazo_configurado', condominioId: A })).length).toBeGreaterThan(0);
  });
});

describe('REQ-009 · asignación (CA-04)', () => {
  it('asigna, reasigna sin reiniciar el plazo y conserva el historial', async () => {
    await cliente(admin, A).post('/pqrs/plazos', { tipo: 'QUEJA', dias: 10, diasHabiles: false });
    const c = await radicar(admin, { tipo: 'QUEJA' });
    const antes = (await detalle(admin, c.id)).body.fechaVencimiento;
    expect(antes).toBeTruthy();
    expect((await cliente(asistente, A).post(`/pqrs/casos/${c.id}/asignar`, { responsableId: asistente.id, motivo: 'Le corresponde' })).status).toBe(403);
    expect((await cliente(admin, A).post(`/pqrs/casos/${c.id}/asignar`, { responsableId: contadora.id, motivo: 'Le corresponde' })).status).toBe(201);
    const r = await cliente(admin, A).post(`/pqrs/casos/${c.id}/asignar`, { responsableId: asistente.id, motivo: 'Reasignación por carga' });
    expect(r.status).toBe(201);
    const d = (await detalle(admin, c.id)).body;
    expect(d.fechaVencimiento).toBe(antes);
    expect(d.responsableId).toBe(asistente.id);
    expect(d.estado).toBe('EN_GESTION');
    expect(d.asignaciones).toHaveLength(2);
    expect(d.asignaciones.filter((x: { fin: string | null }) => x.fin === null)).toHaveLength(1);
    expect((await cliente(admin, A).post(`/pqrs/casos/${c.id}/asignar`, { responsableId: asistente.id, motivo: 'Otra vez' })).status).toBe(409);
    expect((await eventos(e, { accion: 'pqrs.asignada', condominioId: A })).length).toBeGreaterThanOrEqual(2);
  });

  it('rechaza responsables ajenos a la copropiedad', async () => {
    const c = await radicar(admin);
    expect((await cliente(admin, A).post(`/pqrs/casos/${c.id}/asignar`, { responsableId: adminB.id, motivo: 'No es de aquí' })).status).toBe(404);
  });
});

describe('REQ-009 · respuestas y cierre (CA-05, CA-06)', () => {
  it('si el envío falla queda FALLIDA, el caso no se responde y el reintento crea otra versión', async () => {
    const c = await radicar(admin);
    await cliente(admin, A).post(`/pqrs/casos/${c.id}/asignar`, { responsableId: asistente.id, motivo: 'Gestionar' });
    e.mailer.fallar = true;
    const falla = await cliente(asistente, A).post(`/pqrs/casos/${c.id}/respuestas`, { canal: 'CORREO', contenido: 'Estimado residente, ya lo atendimos.' });
    e.mailer.fallar = false;
    expect(falla.status).toBe(201);
    expect(falla.body).toMatchObject({ estado: 'FALLIDA', version: 1, mensaje: 'No se pudo enviar la respuesta' });
    expect((await detalle(admin, c.id)).body.estado).toBe('EN_GESTION');
    const antes = e.mailer.enviados.length;
    const ok = await cliente(asistente, A).post(`/pqrs/casos/${c.id}/respuestas`, { canal: 'CORREO', contenido: 'Estimado residente, ya lo atendimos.' });
    expect(ok.body).toMatchObject({ estado: 'ENVIADA', version: 2 });
    expect(e.mailer.enviados.length).toBe(antes + 1);
    expect(e.mailer.enviados.at(-1)).toMatchObject({ para: 'residente@demo.test' });
    const d = (await detalle(admin, c.id)).body;
    expect(d.estado).toBe('RESPONDIDA');
    expect(d.respuestas.map((r: { version: number }) => r.version)).toEqual([1, 2]);
    expect((await eventos(e, { accion: 'pqrs.respuesta_fallida', condominioId: A })).length).toBeGreaterThan(0);
  });

  it('la respuesta por correo exige correo del solicitante y las físicas exigen evidencia', async () => {
    const sinCorreo = await radicar(admin, { solicitanteCorreo: undefined });
    expect((await cliente(admin, A).post(`/pqrs/casos/${sinCorreo.id}/respuestas`, { canal: 'CORREO', contenido: 'Respuesta de prueba' })).status).toBe(400);
    expect((await cliente(admin, A).post(`/pqrs/casos/${sinCorreo.id}/respuestas`, { canal: 'FISICO', contenido: 'Respuesta de prueba' })).status).toBe(400);
    const ok = await cliente(admin, A).post(`/pqrs/casos/${sinCorreo.id}/respuestas`, { canal: 'FISICO', contenido: 'Respuesta de prueba', evidencia: 'Carta recibida en portería' });
    expect(ok.body).toMatchObject({ estado: 'REGISTRADA' });
  });

  it('el cierre exige responsable, respuesta y evidencia; luego queda inmutable', async () => {
    const c = await radicar(admin);
    const cerrar = (ev?: string) => cliente(admin, A).post(`/pqrs/casos/${c.id}/cerrar`, ev ? { evidencia: ev } : {});
    expect((await cerrar('Carta firmada')).status).toBe(409); // sin respuesta ni responsable
    await cliente(admin, A).post(`/pqrs/casos/${c.id}/respuestas`, { canal: 'PRESENCIAL', contenido: 'Se atendió en oficina', evidencia: 'Acta 12' });
    expect((await cerrar('Carta firmada')).status).toBe(409); // sin responsable
    await cliente(admin, A).post(`/pqrs/casos/${c.id}/asignar`, { responsableId: asistente.id, motivo: 'Cierre' });
    const sin = await cerrar();
    expect(sin.status).toBe(400);
    const ok = await cerrar('Acta de conformidad firmada');
    expect(ok.status).toBe(201);
    const d = (await detalle(admin, c.id)).body;
    expect(d).toMatchObject({ estado: 'CERRADA', evidenciaCierre: 'Acta de conformidad firmada', vencimiento: 'EN_PLAZO' });
    expect((await cerrar('Otra')).status).toBe(409);
    expect((await cliente(admin, A).post(`/pqrs/casos/${c.id}/respuestas`, { canal: 'PRESENCIAL', contenido: 'Respuesta tardía', evidencia: 'Evidencia tardía' })).status).toBe(409);
    expect((await eventos(e, { accion: 'pqrs.cerrada', condominioId: A })).length).toBeGreaterThan(0);
  });

  it('las actuaciones se registran en el historial y no se pueden editar ni borrar', async () => {
    const c = await radicar(admin);
    const r = await cliente(admin, A).post(`/pqrs/casos/${c.id}/actuaciones`, { descripcion: 'Llamé al solicitante' });
    expect(r.status).toBe(201);
    const d = (await detalle(admin, c.id)).body;
    expect(d.actuaciones.map((a: { tipo: string }) => a.tipo)).toContain('NOTA');
    const fila = await e.owner.pqrsActuacion.findFirstOrThrow({ where: { casoId: c.id, tipo: 'NOTA' } });
    await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; DELETE FROM pqrs_actuacion WHERE id = '${fila.id}'`)).rejects.toThrow();
  });

  it('anular exige permiso aprobar y motivo', async () => {
    const c = await radicar(admin);
    expect((await cliente(asistente, A).post(`/pqrs/casos/${c.id}/anular`, { motivo: 'Duplicada' })).status).toBe(403);
    expect((await cliente(admin, A).post(`/pqrs/casos/${c.id}/anular`, {})).status).toBe(400);
    expect((await cliente(admin, A).post(`/pqrs/casos/${c.id}/anular`, { motivo: 'Duplicada' })).status).toBe(201);
    expect((await detalle(admin, c.id)).body.estado).toBe('ANULADA');
  });
});

describe('REQ-009 · tablero, listado y exportación', () => {
  it('lista con filtros, clasifica vencimientos y exporta a Excel', async () => {
    const c = await radicar(admin, { tipo: 'SUGERENCIA', asunto: 'Pintar la portería' });
    const lista = await cliente(admin, A).get('/pqrs/casos?buscar=portería');
    expect((lista.body as { id: string }[]).map((x) => x.id)).toEqual([c.id]);
    const porTipo = await cliente(admin, A).get('/pqrs/casos?tipo=SUGERENCIA&estado=RADICADA');
    expect((porTipo.body as { id: string }[]).some((x) => x.id === c.id)).toBe(true);
    const t = await cliente(admin, A).get('/pqrs/tablero');
    expect(t.status).toBe(200);
    expect(t.body.porEstado.RADICADA).toBeGreaterThan(0);
    expect(t.body).toHaveProperty('sinResponsable');
    expect(t.body.vencimientos).toHaveProperty('SIN_PLAZO');
    const x = await cliente(admin, A).getBin('/pqrs/reportes/listado');
    expect(x.status).toBe(200);
    const libro = XLSX.read(x.body as Buffer);
    expect(XLSX.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]!]!).length).toBeGreaterThan(0);
    expect((await cliente(asistente, A).getBin('/pqrs/reportes/listado')).status).toBe(403);
  });
});

describe('REQ-009 · consulta pública y aislamiento (CA-07)', () => {
  it('consulta con radicado y código sin exponer datos personales; falla con 404 genérico', async () => {
    const c = await radicar(admin);
    await cliente(admin, A).post(`/pqrs/casos/${c.id}/respuestas`, { canal: 'PRESENCIAL', contenido: 'Resuelto en oficina', evidencia: 'Acta 99' });
    const ok = await e.http.get(`/api/v1/publico/pqrs/${A}/${c.codigo}?codigo=${c.codigoSeguimiento}`);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ codigo: c.codigo, estado: 'RESPONDIDA' });
    expect(JSON.stringify(ok.body)).not.toMatch(/Residente Ficticio|residente@demo\.test|Acta 99|claveIdempotencia/);
    const mala = await e.http.get(`/api/v1/publico/pqrs/${A}/${c.codigo}?codigo=ABCDEF1234`);
    const otra = await e.http.get(`/api/v1/publico/pqrs/${A}/PQRS-9999?codigo=${c.codigoSeguimiento}`);
    const otraCopro = await e.http.get(`/api/v1/publico/pqrs/${B}/${c.codigo}?codigo=${c.codigoSeguimiento}`);
    for (const r of [mala, otra, otraCopro]) expect(r.status).toBe(404);
    expect(mala.body).toEqual(otra.body);
    expect((await e.http.get(`/api/v1/publico/pqrs/${A}/${c.codigo}`)).status).toBe(400);
  });

  it('otra copropiedad no ve ni modifica los casos', async () => {
    const c = await radicar(admin);
    expect((await detalle(adminB, c.id, B)).status).toBe(404);
    expect((await detalle(adminB, c.id, A)).status).toBe(404);
    expect((await cliente(adminB, B).post(`/pqrs/casos/${c.id}/anular`, { motivo: 'Intento ajeno' })).status).toBe(404);
    const listaB = await cliente(adminB, B).get('/pqrs/casos');
    expect((listaB.body as { id: string }[]).some((x) => x.id === c.id)).toBe(false);
    const cB = await radicar(adminB, {}, B);
    expect(cB.numero).toBe(1);
    expect((await detalle(admin, cB.id, A)).status).toBe(404);
  });
});
