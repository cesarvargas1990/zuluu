/**
 * REQ-020 · Reuniones, transcripciones y actas. Cubre: reuniones por copropiedad con aislamiento y roles, quórum sin inventar,
 * grabación con autorización y cifrada en reposo, transcripción editable con original conservado, proveedores conectables con clave cifrada,
 * sugerencias que requieren validación, compromisos → tareas, acta por plantilla/IA sin marcas pendientes, revisión por otra persona, firmas,
 * publicación inmutable, exportación y auditoría. Datos ficticios.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { bearer, crearCondominio, crearEntorno, crearUsuario, eventos, iniciarSesion, type Entorno } from './helpers/entorno';

type S = { token: string; id: string; email: string };
let e: Entorno;
let A: string;
let B: string;
let admin: S;
let admin2: S;
let adminB: S;
let asistente: S;
let contador: S;
let consejo: S;
const SECRETO_IA = 'sk-ficticia-0123456789-ABCD';

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const enDias = (n: number) => {
  const [a, m, d] = hoy().split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};

const api = (s: S, c = A) => {
  const con = (r: ReturnType<Entorno['http']['get']>) => r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    getBin: (p: string, cab: Record<string, string> = {}) =>
      con(e.http.get(`/api/v1${p}`)).set(cab).buffer(true).parse((res, cb) => {
        const partes: Buffer[] = [];
        res.on('data', (x: Buffer) => partes.push(x));
        res.on('end', () => cb(null, Buffer.concat(partes)));
      }),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
    patch: (p: string, d: object = {}) => con(e.http.patch(`/api/v1${p}`)).send(d),
    put: (p: string, d: object = {}) => con(e.http.put(`/api/v1${p}`)).send(d),
    del: (p: string) => con(e.http.delete(`/api/v1${p}`)),
    subir: (p: string, buf: Buffer, nombre: string, tipo: string, campos: Record<string, string> = {}) => {
      let r = con(e.http.post(`/api/v1${p}`)).attach('archivo', buf, { filename: nombre, contentType: tipo });
      for (const [k, v] of Object.entries(campos)) r = r.field(k, v);
      return r;
    },
  };
};

let seq = 0;
const nueva = async (extra: object = {}, quien: S = asistente) => {
  const r = await api(quien).post('/reuniones', { tipo: 'ASAMBLEA_ORDINARIA', titulo: `Asamblea de prueba ${++seq}`, fechaHora: `${enDias(-1)}T19:00:00-05:00`, lugar: 'Salón comunal', claveIdempotencia: `reu-clave-${Date.now()}-${seq}`, ...extra });
  if (r.status !== 201) throw new Error(`reunión ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string; codigo: string; repetida: boolean };
};
const detalle = async (id: string, s: S = admin) => (await api(s).get(`/reuniones/${id}`)).body;
const esperarTranscripcion = async (id: string) => {
  for (let i = 0; i < 60; i++) {
    const d = await detalle(id);
    const t = (d.transcripciones as { estado: string }[])[0];
    if (t && t.estado !== 'PROCESANDO') return d;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('La transcripción no terminó');
};
const js = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === 'bigint' ? String(v) : v));
const wav = () => Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0, 0, 0]), Buffer.from('WAVEfmt '), Buffer.from('audio ficticio de prueba para la reunión')]);

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADOR' | 'ASISTENTE' | 'CONTADOR' | 'CONSEJO'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id, email: u.email };
  };
  admin = await mk('re-admin', A, 'ADMINISTRADOR');
  admin2 = await mk('re-admin2', A, 'ADMINISTRADOR');
  adminB = await mk('re-adminb', B, 'ADMINISTRADOR');
  asistente = await mk('re-asistente', A, 'ASISTENTE');
  contador = await mk('re-contador', A, 'CONTADOR');
  consejo = await mk('re-consejo', A, 'CONSEJO');
});

afterEach(() => { vi.restoreAllMocks(); });

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.$executeRawUnsafe('ALTER TABLE reu_acta_version DISABLE TRIGGER reu_acta_version_inmutable');
  await e.owner.reuFirma.deleteMany({ where: enC });
  await e.owner.reuActaVersion.deleteMany({ where: enC });
  await e.owner.$executeRawUnsafe('ALTER TABLE reu_acta_version ENABLE TRIGGER reu_acta_version_inmutable');
  await e.owner.reuActa.deleteMany({ where: enC });
  await e.owner.reuSegmentoEdicion.deleteMany({ where: enC });
  await e.owner.reuSegmento.deleteMany({ where: enC });
  await e.owner.reuTranscripcion.deleteMany({ where: enC });
  await e.owner.reuGrabacion.deleteMany({ where: enC });
  await e.owner.reuDecision.deleteMany({ where: enC });
  await e.owner.reuCompromiso.deleteMany({ where: enC });
  await e.owner.reuParticipante.deleteMany({ where: enC });
  await e.owner.reuEvento.deleteMany({ where: enC });
  await e.owner.reuReunion.deleteMany({ where: enC });
  await e.owner.reuProveedor.deleteMany({ where: enC });
  await e.owner.tareaAlerta.deleteMany({ where: enC });
  await e.owner.tareaEvento.deleteMany({ where: enC });
  await e.owner.tarea.deleteMany({ where: enC });
  await e.owner.tareaConfig.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('REQ-020 · reuniones, roles y aislamiento', () => {
  it('registra con consecutivo y expediente confidencial del área 09; reintentar con la misma clave no duplica', async () => {
    const body = { tipo: 'CONSEJO', titulo: 'Consejo de enero', fechaHora: `${enDias(3)}T18:00:00-05:00`, claveIdempotencia: 'reu-idem-0001' };
    const r1 = await api(asistente).post('/reuniones', body);
    expect(r1.status).toBe(201);
    expect(r1.body.codigo).toMatch(/^REU-\d{4}$/);
    const r2 = await api(asistente).post('/reuniones', body);
    expect(r2.body).toMatchObject({ id: r1.body.id, repetida: true });
    expect(await e.owner.reuReunion.count({ where: { condominioId: A, claveIdempotencia: 'reu-idem-0001' } })).toBe(1);
    const d = await detalle(r1.body.id);
    expect(await e.owner.expedienteDigital.findFirstOrThrow({ where: { id: d.expedienteDigitalId } })).toMatchObject({ area: '09', confidencial: true });
    expect((await api(asistente).post('/reuniones', { ...body, claveIdempotencia: 'reu-idem-0002', tipo: 'OTRA' })).status).toBe(400);
  });

  it('solo roles con permiso en el área 09; otra copropiedad no ve la reunión', async () => {
    const { id } = await nueva();
    expect((await api(contador).get('/reuniones')).status).toBe(403);
    expect((await api(consejo).get(`/reuniones/${id}`)).status).toBe(403);
    expect((await api(adminB, B).get(`/reuniones/${id}`)).status).toBe(404);
    expect(((await api(adminB, B).get('/reuniones')).body as unknown[]).length).toBe(0);
    expect(((await api(admin).get('/reuniones')).body as { id: string }[]).some((r) => r.id === id)).toBe(true);
  });

  it('cancelar exige motivo y bloquea las demás operaciones', async () => {
    const { id } = await nueva();
    expect((await api(asistente).post(`/reuniones/${id}/cancelar`, {})).status).toBe(400);
    expect((await api(asistente).post(`/reuniones/${id}/cancelar`, { motivo: 'No hubo quórum' })).status).toBe(201);
    expect((await api(asistente).post(`/reuniones/${id}/participantes`, { nombre: 'Ana', calidad: 'PROPIETARIO' })).status).toBe(409);
  });
});

describe('REQ-020 · participantes y quórum', () => {
  it('suma coeficientes de los presentes y no rellena con cero cuando falta alguno', async () => {
    const { id } = await nueva();
    await api(asistente).post(`/reuniones/${id}/participantes`, { nombre: 'Ana Prueba', calidad: 'PROPIETARIO', coeficiente: 30.5, presente: true });
    await api(asistente).post(`/reuniones/${id}/participantes`, { nombre: 'Luis Prueba', calidad: 'APODERADO', coeficiente: 25, presente: true });
    const sinCoef = await api(asistente).post(`/reuniones/${id}/participantes`, { nombre: 'Rosa Prueba', calidad: 'PROPIETARIO', presente: true });
    expect((await detalle(id)).quorum).toMatchObject({ presentes: 3, porcentaje: null });
    await api(asistente).patch(`/reuniones/${id}/participantes/${sinCoef.body.id}`, { presente: false });
    expect((await detalle(id)).quorum).toMatchObject({ presentes: 2, porcentaje: 55.5 });
    expect((await api(asistente).del(`/reuniones/${id}/participantes/${sinCoef.body.id}`)).status).toBe(200);
  });
});

describe('REQ-020 · grabaciones', () => {
  it('exige autorización, valida formato y contenido, y guarda cifrado con huella; se reproduce por rangos', async () => {
    const { id } = await nueva();
    expect((await api(asistente).subir(`/reuniones/${id}/grabaciones`, wav(), 'reunion.wav', 'audio/wav')).status).toBe(409);
    await api(asistente).patch(`/reuniones/${id}`, { autorizaGrabacion: true, notaAutorizacion: 'Aprobado al inicio de la asamblea' });
    expect((await api(asistente).subir(`/reuniones/${id}/grabaciones`, wav(), 'script.exe', 'application/octet-stream')).status).toBe(400);
    expect((await api(asistente).subir(`/reuniones/${id}/grabaciones`, Buffer.from('no es audio'), 'falso.wav', 'audio/wav')).status).toBe(400);
    const p = await api(asistente).post(`/reuniones/${id}/participantes`, { nombre: 'Disidente', calidad: 'INVITADO', autorizaGrabacion: false });
    expect((await api(asistente).subir(`/reuniones/${id}/grabaciones`, wav(), 'reunion.wav', 'audio/wav')).status).toBe(409);
    await api(asistente).del(`/reuniones/${id}/participantes/${p.body.id}`);
    const buf = wav();
    const ok = await api(asistente).subir(`/reuniones/${id}/grabaciones`, buf, 'reunion.wav', 'audio/wav', { origen: 'CARGA' });
    expect(ok.status).toBe(201);
    expect(ok.body.sha256).toBe(createHash('sha256').update(buf).digest('hex'));
    const g = await e.owner.reuGrabacion.findFirstOrThrow({ where: { id: ok.body.id } });
    const enDisco = readFileSync(join(process.env.DOCUMENTOS_STORAGE_PATH as string, g.rutaPrivada));
    expect(enDisco.includes(Buffer.from('audio ficticio'))).toBe(false);
    const bajar = await api(admin).getBin(`/reuniones/${id}/grabaciones/${g.id}/archivo`);
    expect(bajar.status).toBe(200);
    expect(Buffer.compare(bajar.body as Buffer, buf)).toBe(0);
    const parte = await api(admin).getBin(`/reuniones/${id}/grabaciones/${g.id}/archivo`, { Range: 'bytes=0-3' });
    expect(parte.status).toBe(206);
    expect((parte.body as Buffer).toString()).toBe('RIFF');
    expect((await api(admin).getBin(`/reuniones/${id}/grabaciones/${g.id}/archivo`, { Range: 'bytes=9999-99999' })).status).toBe(416);
    expect((await api(adminB, B).getBin(`/reuniones/${id}/grabaciones/${g.id}/archivo`)).status).toBe(404);
    expect((await eventos(e, { accion: 'reunion.grabacion_consultada', condominioId: A, objetoId: g.id })).length).toBeGreaterThan(0);
    // Alterar el archivo en disco se detecta al reproducir.
    writeFileSync(join(process.env.DOCUMENTOS_STORAGE_PATH as string, g.rutaPrivada), Buffer.concat([enDisco.subarray(0, 40), Buffer.from('x'), enDisco.subarray(41)]));
    expect((await api(admin).getBin(`/reuniones/${id}/grabaciones/${g.id}/archivo`)).status).toBe(400);
  });
});

describe('REQ-020 · transcripción', () => {
  it('sin proveedor se pega el texto; cada corrección conserva el original y queda historial', async () => {
    const { id } = await nueva();
    expect((await api(asistente).post(`/reuniones/${id}/transcripciones`, {})).status).toBe(409);
    const r = await api(asistente).post(`/reuniones/${id}/transcripciones/manual`, { texto: '[00:10] Ana Prueba: Buenas noches a todos\n[01:20] Luis Prueba: Se aprueba el presupuesto\nSin dato de persona' });
    expect(r.status).toBe(201);
    expect(r.body.segmentos).toBe(3);
    const d = await detalle(id);
    const seg = (d.segmentos as { id: string; inicioSeg: number | null; interlocutor: string | null; texto: string }[]);
    expect(seg[0]).toMatchObject({ inicioSeg: 10, interlocutor: 'Ana Prueba' });
    expect(seg[2]).toMatchObject({ inicioSeg: null, interlocutor: null });
    expect((await api(asistente).patch(`/reuniones/${id}/segmentos/${seg[0]?.id}`, { texto: 'Buenas noches, bienvenidos', interlocutor: 'Ana María Prueba' })).status).toBe(200);
    const fila = await e.owner.reuSegmento.findFirstOrThrow({ where: { id: seg[0]?.id } });
    expect(fila).toMatchObject({ texto: 'Buenas noches, bienvenidos', textoOriginal: 'Buenas noches a todos', editado: true, interlocutorOriginal: 'Ana Prueba' });
    expect(await e.owner.reuSegmentoEdicion.count({ where: { segmentoId: fila.id } })).toBe(1);
    await expect(e.owner.$executeRawUnsafe(`DELETE FROM reu_segmento_edicion WHERE segmento_id = '${fila.id}'`)).resolves.toBeDefined();
  });

  it('con proveedor simulado procesa en segundo plano y deja la transcripción lista; solo con aprobar se configura', async () => {
    const { id } = await nueva();
    expect((await api(asistente).put('/reuniones/proveedores/TRANSCRIPCION', { proveedor: 'SIMULADO' })).status).toBe(403);
    expect((await api(admin).put('/reuniones/proveedores/TRANSCRIPCION', { proveedor: 'SIMULADO' })).status).toBe(200);
    await api(asistente).patch(`/reuniones/${id}`, { autorizaGrabacion: true });
    await api(asistente).subir(`/reuniones/${id}/grabaciones`, wav(), 'reunion.wav', 'audio/wav');
    const r = await api(asistente).post(`/reuniones/${id}/transcripciones`, {});
    expect(r.status).toBe(201);
    expect(r.body.estado).toBe('PROCESANDO');
    const d = await esperarTranscripcion(id);
    expect(d.transcripciones[0]).toMatchObject({ estado: 'LISTA', proveedor: 'SIMULADO' });
    expect(d.segmentos[0].texto).toContain('Transcripción de prueba');
    await api(admin).put('/reuniones/proveedores/TRANSCRIPCION', { proveedor: 'MANUAL' });
  });
});

describe('REQ-020 · proveedores conectables y claves', () => {
  it('un proveedor externo exige confirmar el tratamiento y clave; la clave se guarda cifrada y nunca se devuelve ni se audita', async () => {
    const base = { proveedor: 'ANTHROPIC', modelo: 'claude-sonnet-5-5' };
    expect((await api(admin).put('/reuniones/proveedores/REDACCION', { ...base, clave: SECRETO_IA })).status).toBe(409);
    expect((await api(admin).put('/reuniones/proveedores/REDACCION', { ...base, confirmaTratamiento: true })).status).toBe(409);
    expect((await api(admin).put('/reuniones/proveedores/REDACCION', { ...base, clave: SECRETO_IA, confirmaTratamiento: true, endpoint: 'http://api.ficticia.test' })).status).toBe(400);
    expect((await api(admin).put('/reuniones/proveedores/REDACCION', { ...base, clave: SECRETO_IA, confirmaTratamiento: true, endpoint: 'https://10.1.1.1/x' })).status).toBe(400);
    expect((await api(admin).put('/reuniones/proveedores/NADA', base)).status).toBe(400);
    expect((await api(admin).put('/reuniones/proveedores/REDACCION', { ...base, clave: SECRETO_IA, confirmaTratamiento: true })).status).toBe(200);
    const lista = await api(admin).get('/reuniones/proveedores');
    expect(JSON.stringify(lista.body)).not.toContain(SECRETO_IA);
    expect((lista.body as { finalidad: string; tieneClave: boolean; claveUltimos4: string }[]).find((p) => p.finalidad === 'REDACCION')).toMatchObject({ tieneClave: true, claveUltimos4: 'ABCD' });
    const fila = await e.owner.reuProveedor.findFirstOrThrow({ where: { condominioId: A, finalidad: 'REDACCION' } });
    expect(fila.claveCifrada).not.toContain(SECRETO_IA);
    expect(js(await eventos(e, { condominioId: A, accion: 'reunion.proveedor_configurado' }))).not.toContain(SECRETO_IA);
    expect((await eventos(e, { condominioId: A, accion: 'reunion.proveedor_configurado' })).length).toBeGreaterThan(0);
    // Sin enviar clave se conserva la anterior; pasar a un proveedor interno la elimina.
    expect((await api(admin).put('/reuniones/proveedores/REDACCION', { ...base, confirmaTratamiento: true })).status).toBe(200);
    expect((await e.owner.reuProveedor.findFirstOrThrow({ where: { condominioId: A, finalidad: 'REDACCION' } })).claveCifrada).toBe(fila.claveCifrada);
    await api(admin).put('/reuniones/proveedores/REDACCION', { proveedor: 'PLANTILLA' });
    expect((await e.owner.reuProveedor.findFirstOrThrow({ where: { condominioId: A, finalidad: 'REDACCION' } })).claveCifrada).toBeNull();
  });
});

describe('REQ-020 · sugerencias, decisiones y compromisos', () => {
  const preparar = async () => {
    const { id, codigo } = await nueva();
    await api(asistente).post(`/reuniones/${id}/transcripciones/manual`, {
      texto: '[00:30] Ana: Buenas noches\n[05:00] Luis: Se aprueba el presupuesto de 2027\n[06:10] Ana: Votación: 40 votos a favor, 5 en contra y 2 abstenciones\n[09:00] Pedro: Me comprometo a entregar el informe antes del ' + enDias(20).split('-').reverse().join('/'),
    });
    return { id, codigo };
  };

  it('por reglas: nacen SUGERIDAS con su segmento; el compromiso validado crea la tarea una sola vez', async () => {
    const { id } = await preparar();
    const s = await api(asistente).post(`/reuniones/${id}/sugerencias`, { fuente: 'REGLAS' });
    expect(s.status).toBe(201);
    expect(s.body).toMatchObject({ decisiones: 2, compromisos: 1 });
    expect((await api(asistente).post(`/reuniones/${id}/sugerencias`, { fuente: 'REGLAS' })).body).toMatchObject({ decisiones: 0, compromisos: 0 });
    const d = await detalle(id);
    expect((d.decisiones as { estado: string; segmentoId: string | null }[]).every((x) => x.estado === 'SUGERIDA' && x.segmentoId)).toBe(true);
    const votacion = (d.decisiones as { id: string; tipo: string; votosFavor: number }[]).find((x) => x.tipo === 'VOTACION');
    expect(votacion).toMatchObject({ votosFavor: 40 });
    const c = (d.compromisos as { id: string; estado: string; fechaLimite: string }[])[0] as { id: string; estado: string; fechaLimite: string };
    expect(c.estado).toBe('SUGERIDA');
    expect(c.fechaLimite).toBe(enDias(20));
    expect((await api(asistente).post(`/reuniones/${id}/compromisos/${c.id}/validar`, { responsableId: asistente.id, fechaLimite: enDias(-2) })).status).toBe(409);
    expect((await api(asistente).post(`/reuniones/${id}/compromisos/${c.id}/validar`, { fechaLimite: enDias(20) })).status).toBe(400);
    const v = await api(asistente).post(`/reuniones/${id}/compromisos/${c.id}/validar`, { responsableId: admin2.id, fechaLimite: enDias(20) });
    expect(v.status).toBe(201);
    expect(v.body.tarea.codigo).toMatch(/^TAR-\d{4}$/);
    const v2 = await api(asistente).post(`/reuniones/${id}/compromisos/${c.id}/validar`, { responsableId: admin2.id, fechaLimite: enDias(20) });
    expect(v2.body.tarea.id).toBe(v.body.tarea.id);
    expect(await e.owner.tarea.count({ where: { condominioId: A, referencia: `reunion:${c.id}` } })).toBe(1);
    expect((await api(asistente).post(`/reuniones/${id}/compromisos/${c.id}/descartar`)).status).toBe(409);
    expect((await api(asistente).patch(`/reuniones/${id}/decisiones/${votacion?.id}`, { estado: 'VALIDADA' })).status).toBe(200);
    expect((await api(asistente).patch(`/reuniones/${id}/decisiones/${votacion?.id}`, { estado: 'DESCARTADA' })).status).toBe(200);
    expect((await api(asistente).patch(`/reuniones/${id}/decisiones/${votacion?.id}`, { estado: 'VALIDADA' })).status).toBe(409);
  });

  it('con IA: se descarta lo que no apunta a un segmento real y no se llama al proveedor sin configurarlo', async () => {
    const { id } = await preparar();
    expect((await api(asistente).post(`/reuniones/${id}/sugerencias`, { fuente: 'IA' })).status).toBe(409);
    await api(admin).put('/reuniones/proveedores/REDACCION', { proveedor: 'ANTHROPIC', clave: SECRETO_IA, confirmaTratamiento: true });
    const llamadas: { url: string; auth: string | null }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      llamadas.push({ url: String(url), auth: new Headers(init?.headers).get('x-api-key') });
      const texto = JSON.stringify({ decisiones: [{ tipo: 'DECISION', texto: 'Se aprueba el presupuesto', segmento: 2 }, { tipo: 'VOTACION', texto: 'Votación inventada', segmento: 77 }], compromisos: [] });
      return new Response(JSON.stringify({ content: [{ type: 'text', text: texto }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const r = await api(asistente).post(`/reuniones/${id}/sugerencias`, { fuente: 'IA' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ decisiones: 1, compromisos: 0, descartadas: 1 });
    expect(llamadas[0]).toEqual({ url: 'https://api.anthropic.com/v1/messages', auth: SECRETO_IA });
    expect(((await detalle(id)).decisiones as { origen: string; estado: string }[])[0]).toMatchObject({ origen: 'IA', estado: 'SUGERIDA' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('error', { status: 500 }));
    expect((await api(asistente).post(`/reuniones/${id}/sugerencias`, { fuente: 'IA' })).status).toBe(503);
    await api(admin).put('/reuniones/proveedores/REDACCION', { proveedor: 'PLANTILLA' });
  });
});

describe('REQ-020 · acta: borrador, revisión, firmas y publicación', () => {
  it('la plantilla no inventa; no se aprueba con marcas pendientes ni por su propio autor; no se publica sin firmas', async () => {
    const { id } = await nueva();
    await api(asistente).post(`/reuniones/${id}/participantes`, { nombre: 'Ana Prueba', calidad: 'PROPIETARIO', coeficiente: 60, presente: true });
    await api(asistente).post(`/reuniones/${id}/transcripciones/manual`, { texto: '[00:10] Ana Prueba: Buenas noches' });
    await api(asistente).post(`/reuniones/${id}/decisiones`, { tipo: 'VOTACION', texto: 'Cuota extraordinaria' });
    const g = await api(asistente).post(`/reuniones/${id}/acta/generar`, { modo: 'PLANTILLA' });
    expect(g.status).toBe(201);
    const v = (await detalle(id)).acta.versiones[0];
    expect(v).toMatchObject({ estado: 'BORRADOR', origen: 'PLANTILLA', numero: 1 });
    expect(v.contenido).toContain('[PENDIENTE: resultado de la votación]');
    expect(v.contenido).toContain('[PENDIENTE: orden del día]');
    expect(v.marcasPendientes).toBeGreaterThan(0);
    // Regenerar un borrador lo reemplaza (no crea otra versión).
    expect((await api(asistente).post(`/reuniones/${id}/acta/generar`, { modo: 'PLANTILLA' })).body.versionId).toBe(g.body.versionId);
    const firmantes = { firmantes: [{ usuarioId: admin2.id, cargo: 'Presidente de la asamblea' }, { usuarioId: asistente.id, cargo: 'Secretaria' }] };
    const limpio = v.contenido.replace(/\[PENDIENTE: [^\]]+\]/g, 'Sin novedad').replace(/\n+/g, '\n');
    expect((await api(asistente).patch(`/reuniones/${id}/acta/versiones/${v.id}`, { contenido: limpio })).status).toBe(200);
    expect((await api(asistente).post(`/reuniones/${id}/acta/versiones/${v.id}/enviar`, { firmantes: [] })).status).toBe(400);
    expect((await api(asistente).post(`/reuniones/${id}/acta/versiones/${v.id}/enviar`, firmantes)).status).toBe(201);
    expect((await api(asistente).patch(`/reuniones/${id}/acta/versiones/${v.id}`, { contenido: `${limpio} editado` })).status).toBe(409);
    // El autor (asistente) no tiene `aprobar`; el administrador autor sí lo tendría pero no puede revisarse a sí mismo.
    expect((await api(asistente).post(`/reuniones/${id}/acta/versiones/${v.id}/aprobar`)).status).toBe(403);
    expect((await api(admin).post(`/reuniones/${id}/acta/versiones/${v.id}/devolver`, {})).status).toBe(400);
    expect((await api(admin).post(`/reuniones/${id}/acta/versiones/${v.id}/devolver`, { motivo: 'Falta el detalle del quórum' })).status).toBe(201);
    expect((await detalle(id)).acta.versiones[0]).toMatchObject({ estado: 'BORRADOR', motivoDevolucion: 'Falta el detalle del quórum' });
    // Con marcas pendientes no se aprueba.
    await api(asistente).patch(`/reuniones/${id}/acta/versiones/${v.id}`, { contenido: `${limpio}\n[PENDIENTE: dato faltante]` });
    await api(asistente).post(`/reuniones/${id}/acta/versiones/${v.id}/enviar`, firmantes);
    const bloqueada = await api(admin).post(`/reuniones/${id}/acta/versiones/${v.id}/aprobar`);
    expect(bloqueada.status).toBe(409);
    expect(JSON.stringify(bloqueada.body)).toContain('marcas pendientes');
    await api(admin).post(`/reuniones/${id}/acta/versiones/${v.id}/devolver`, { motivo: 'Resolver marca pendiente' });
    await api(asistente).patch(`/reuniones/${id}/acta/versiones/${v.id}`, { contenido: limpio });
    await api(asistente).post(`/reuniones/${id}/acta/versiones/${v.id}/enviar`, firmantes);
    const ap = await api(admin).post(`/reuniones/${id}/acta/versiones/${v.id}/aprobar`);
    expect(ap.status).toBe(201);
    expect(ap.body.huella).toBe(createHash('sha256').update(limpio).digest('hex'));
    // Sin firmas completas no se publica; solo los firmantes firman, una vez.
    expect((await api(admin).post(`/reuniones/${id}/acta/versiones/${v.id}/publicar`)).body.message ?? '').toContain('Faltan firmas');
    expect((await api(admin).post(`/reuniones/${id}/acta/versiones/${v.id}/firmar`)).status).toBe(403);
    expect((await api(admin2).post(`/reuniones/${id}/acta/versiones/${v.id}/firmar`)).status).toBe(201);
    expect((await api(admin2).post(`/reuniones/${id}/acta/versiones/${v.id}/firmar`)).status).toBe(409);
    expect((await api(admin).post(`/reuniones/${id}/acta/versiones/${v.id}/publicar`)).status).toBe(409);
    expect((await api(asistente).post(`/reuniones/${id}/acta/versiones/${v.id}/firmar`)).status).toBe(201);
    // Exportación: PDF y Word del acta aprobada con las firmas.
    const pdf = await api(admin).getBin(`/reuniones/${id}/acta/versiones/${v.id}/exportar?formato=pdf`);
    expect(pdf.status).toBe(200);
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    const word = await api(admin).getBin(`/reuniones/${id}/acta/versiones/${v.id}/exportar?formato=word`);
    expect((word.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    expect((await api(contador).getBin(`/reuniones/${id}/acta/versiones/${v.id}/exportar?formato=pdf`)).status).toBe(403);
    expect((await api(admin).post(`/reuniones/${id}/acta/versiones/${v.id}/publicar`)).status).toBe(201);
    // Publicada: inmutable (API y base de datos); corregir es una versión nueva que reemplaza a la anterior al publicarse.
    expect((await api(asistente).patch(`/reuniones/${id}/acta/versiones/${v.id}`, { contenido: 'cambio de contenido no permitido' })).status).toBe(409);
    await expect(e.owner.$executeRawUnsafe(`UPDATE reu_acta_version SET contenido = 'manipulado' WHERE id = '${v.id}'`)).rejects.toThrow(/no se puede modificar/);
    await expect(e.owner.$executeRawUnsafe(`UPDATE reu_acta_version SET estado = 'BORRADOR' WHERE id = '${v.id}'`)).rejects.toThrow(/cree una nueva versión/);
    const firmaFila = await e.owner.reuFirma.findFirstOrThrow({ where: { versionId: v.id, usuarioId: admin2.id } });
    await expect(e.owner.$executeRawUnsafe(`UPDATE reu_firma SET cargo = 'Otro' WHERE id = '${firmaFila.id}'`)).rejects.toThrow(/firma ya fue registrada/);
    const nueva2 = await api(asistente).post(`/reuniones/${id}/acta/generar`, { modo: 'PLANTILLA' });
    expect(nueva2.status).toBe(201);
    expect(nueva2.body.numero).toBe(2);
    const estados = ((await detalle(id)).acta.versiones as { numero: number; estado: string }[]).map((x) => `${x.numero}:${x.estado}`);
    expect(estados).toEqual(['2:BORRADOR', '1:PUBLICADA']);
    // Buscar en el histórico encuentra por el contenido del acta publicada.
    expect(((await api(admin).get('/reuniones?buscar=Sin%20novedad')).body as { id: string }[]).some((r) => r.id === id)).toBe(true);
    // Auditoría de los pasos y exportación de borradores no permitida.
    for (const a of ['reunion.acta_generada', 'reunion.acta_aprobada', 'reunion.acta_firmada', 'reunion.acta_publicada', 'reunion.acta_exportada_pdf']) {
      expect((await eventos(e, { condominioId: A, accion: a })).length).toBeGreaterThan(0);
    }
    expect((await api(admin).getBin(`/reuniones/${id}/acta/versiones/${nueva2.body.versionId}/exportar?formato=pdf`)).status).toBe(409);
  });

  it('con IA: usa solo los datos entregados al proveedor y su texto queda como borrador por revisar', async () => {
    const { id } = await nueva();
    await api(asistente).post(`/reuniones/${id}/transcripciones/manual`, { texto: '[00:10] Ana Prueba: Buenas noches' });
    expect((await api(asistente).post(`/reuniones/${id}/acta/generar`, { modo: 'IA' })).status).toBe(409);
    await api(admin).put('/reuniones/proveedores/REDACCION', { proveedor: 'ANTHROPIC', clave: SECRETO_IA, confirmaTratamiento: true });
    let cuerpo = '';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => {
      cuerpo = String(init?.body);
      return new Response(JSON.stringify({ content: [{ type: 'text', text: '# ACTA\n[PENDIENTE: quórum]\n- [00:10] Ana Prueba saludó.' }] }), { status: 200 });
    });
    const r = await api(asistente).post(`/reuniones/${id}/acta/generar`, { modo: 'IA' });
    expect(r.status).toBe(201);
    expect(cuerpo).toContain('[1] (00:10) Ana Prueba: Buenas noches');
    expect(cuerpo).toContain('No inventes');
    expect(cuerpo).not.toContain(SECRETO_IA);
    const v = (await detalle(id)).acta.versiones[0];
    expect(v).toMatchObject({ estado: 'BORRADOR', origen: 'IA', proveedor: 'ANTHROPIC' });
    expect(v.marcasPendientes).toBe(1);
    await api(admin).put('/reuniones/proveedores/REDACCION', { proveedor: 'PLANTILLA' });
  });
});

describe('REQ-020 · trazabilidad', () => {
  it('registra usuario y hora en cada operación y no guarda secretos en la bitácora', async () => {
    const ev = await e.owner.reuEvento.findMany({ where: { condominioId: A } });
    expect(ev.length).toBeGreaterThan(20);
    expect(ev.every((x) => x.actorId && x.createdAt)).toBe(true);
    const todo = js(await e.owner.auditoria.findMany({ where: { condominioId: A, accion: { startsWith: 'reunion.' } } }));
    expect(todo).not.toContain(SECRETO_IA);
    expect(readdirSync(process.env.DOCUMENTOS_STORAGE_PATH as string).length).toBeGreaterThan(0);
  });
});
