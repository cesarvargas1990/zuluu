/** P-DOC-2 · aislamiento documental entre copropiedades y perfiles restringidos. */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, crearCondominio, crearEntorno, crearUsuario, iniciarSesion, type Entorno } from './helpers/entorno';

type Sesion = { token: string; id: string };
let e: Entorno;
let A: string;
let B: string;
let adminA: Sesion;
let adminB: Sesion;
let operaciones: Sesion;
let consejo: Sesion;
let asesor: Sesion;
let expedienteA: string;
let documentoA: string;
let versionA: string;
const pdf = Buffer.from('%PDF-1.4\nArchivo ficticio de aislamiento\n%%EOF\n');
const cliente = (s: Sesion, c: string) => {
  const con = (r: ReturnType<Entorno['http']['get']>) => r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    bin: (p: string) => con(e.http.get(`/api/v1${p}`)).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = []; res.on('data', (chunk: Buffer) => chunks.push(chunk)); res.on('end', () => cb(null, Buffer.concat(chunks)));
    }),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
    subir: (p: string) => con(e.http.post(`/api/v1${p}`)).field('nombre', 'Soporte ficticio').field('categoria', 'Prueba').attach('archivo', pdf, { filename: 'soporte.pdf', contentType: 'application/pdf' }),
  };
};

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'Documentos aislamiento A');
  B = await crearCondominio(e, 'Documentos aislamiento B');
  const mk = async (alias: string, c: string, rol: 'ADMINISTRADORA' | 'OPERACIONES' | 'CONSEJO' | 'ASESOR_JURIDICO'): Promise<Sesion> => {
    const u = await crearUsuario(e, `doc-ais-${alias}`, { roles: [{ condominioId: c, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id };
  };
  adminA = await mk('admin-a', A, 'ADMINISTRADORA');
  adminB = await mk('admin-b', B, 'ADMINISTRADORA');
  operaciones = await mk('operaciones', A, 'OPERACIONES');
  consejo = await mk('consejo', A, 'CONSEJO');
  asesor = await mk('asesor', A, 'ASESOR_JURIDICO');
  const exp = await cliente(adminA, A).post('/documentos/expedientes', { area: '05', codigo: `DOC-${e.sufijo}`, titulo: 'Expediente ficticio de mantenimiento', confidencial: true });
  if (exp.status !== 201) throw new Error(`expediente ${exp.status}: ${JSON.stringify(exp.body)}`);
  expedienteA = exp.body.id as string;
  const doc = await cliente(adminA, A).subir(`/documentos/expedientes/${expedienteA}/documentos`);
  if (doc.status !== 201) throw new Error(`documento ${doc.status}: ${JSON.stringify(doc.body)}`);
  documentoA = doc.body.id as string;
  const fila = await e.owner.versionDocumento.findFirstOrThrow({ where: { condominioId: A, documentoId: documentoA } });
  versionA = fila.id;
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.owner.auditoria.deleteMany({ where: enC });
  await e.cerrar();
});

describe('P-DOC-2 · acceso documental', () => {
  it('un usuario de B no ve ni descarga el expediente de A', async () => {
    expect((await cliente(adminB, B).get(`/documentos/expedientes/${expedienteA}`)).status).toBe(404);
    expect((await cliente(adminB, B).bin(`/documentos/expedientes/${expedienteA}/documentos/${documentoA}/versiones/${versionA}`)).status).toBe(404);
    expect((await cliente(adminB, B).get('/documentos')).body).toEqual([]);
  });

  it('operaciones solo consulta expedientes del área 05 y no accede al área 04', async () => {
    const permitido = await cliente(adminA, A).post('/documentos/expedientes', { area: '05', codigo: `OP-${e.sufijo}`, titulo: 'Expediente área operativa' });
    const restringido = await cliente(adminA, A).post('/documentos/expedientes', { area: '04', codigo: `JUR-${e.sufijo}`, titulo: 'Expediente jurídico confidencial' });
    expect(permitido.status).toBe(201);
    expect(restringido.status).toBe(201);
    expect((await cliente(operaciones, A).get(`/documentos/expedientes/${permitido.body.id}`)).status).toBe(200);
    expect((await cliente(operaciones, A).get(`/documentos/expedientes/${restringido.body.id}`)).status).toBe(403);
  });

  it('Consejo ve y descarga solo los expedientes compartidos mediante acceso_documento', async () => {
    const exp = await cliente(adminA, A).post('/documentos/expedientes', { area: '06', codigo: `CON-${e.sufijo}`, titulo: 'Expediente compartible con Consejo' });
    const doc = await cliente(adminA, A).subir(`/documentos/expedientes/${exp.body.id}/documentos`);
    const ver = await e.owner.versionDocumento.findFirstOrThrow({ where: { condominioId: A, documentoId: doc.body.id } });
    expect((await cliente(consejo, A).get(`/documentos/expedientes/${exp.body.id}`)).status).toBe(403);
    await cliente(adminA, A).post(`/documentos/expedientes/${exp.body.id}/compartir`, { usuarioId: consejo.id, puedeDescargar: false });
    expect((await cliente(consejo, A).get(`/documentos/expedientes/${exp.body.id}`)).status).toBe(200);
    expect((await cliente(consejo, A).bin(`/documentos/expedientes/${exp.body.id}/documentos/${doc.body.id}/versiones/${ver.id}`)).status).toBe(403);
  });

  it('el asesor jurídico necesita permiso del área 04 y acceso_documento para consultar', async () => {
    const exp = await cliente(adminA, A).post('/documentos/expedientes', { area: '04', codigo: `ASE-${e.sufijo}`, titulo: 'Expediente reservado de asesoría', confidencial: true });
    expect(exp.status).toBe(201);
    expect((await cliente(asesor, A).get(`/documentos/expedientes/${exp.body.id}`)).status).toBe(403);
    await cliente(adminA, A).post(`/documentos/expedientes/${exp.body.id}/compartir`, { usuarioId: asesor.id, puedeDescargar: true });
    expect((await cliente(asesor, A).get(`/documentos/expedientes/${exp.body.id}`)).status).toBe(200);
  });

  it('zulu_app sin app.condominio_id no obtiene filas de expediente, documento ni versión', async () => {
    const filas = await e.owner.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL ROLE zulu_app');
      const expedientes = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM expediente_digital WHERE id = ${expedienteA}::uuid`;
      const documentos = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM documento_digital WHERE id = ${documentoA}::uuid`;
      const versiones = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM version_documento WHERE id = ${versionA}::uuid`;
      return { expedientes, documentos, versiones };
    });
    expect(filas).toEqual({ expedientes: [], documentos: [], versiones: [] });
    await expect(e.owner.versionDocumento.findFirstOrThrow({ where: { id: versionA } })).resolves.toMatchObject({ sha256: createHash('sha256').update(pdf).digest('hex') });
  });
});

describe('carga desde el formulario web', () => {
  it('acepta radicado y fecha vacíos, como los envía el navegador, y los guarda sin valor', async () => {
    const r = await e.http
      .post(`/api/v1/documentos/expedientes/${expedienteA}/documentos`)
      .set(bearer(adminA.token))
      .set('x-condominio-id', A)
      .field('nombre', 'Cotización sin fecha')
      .field('categoria', 'Soporte')
      .field('radicado', '')
      .field('fechaDocumento', '')
      .attach('archivo', pdf, { filename: 'cotizacion.pdf', contentType: 'application/pdf' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ radicado: null, fechaDocumento: null });
  });
});
