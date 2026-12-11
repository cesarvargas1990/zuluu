import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, borrarAuditoria, crearCondominio, crearEntorno, crearUsuario, eventos, iniciarSesion, type Entorno } from './helpers/entorno';

type S = { token: string; id: string; email: string };
type Proceso = { id: string; codigo: string; titulo: string };
let e: Entorno;
let A: string;
let B: string;
let admin: S;
let adminB: S;
let asistente: S;
let operaciones: S;
let consejo: S;
let contador: S;

const cliente = (s: S, c: string) => {
  const con = (r: ReturnType<Entorno['http']['get']>) => r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
    patch: (p: string, d: object = {}) => con(e.http.patch(`/api/v1${p}`)).send(d),
    upload: (p: string, name: string, data: Buffer) => con(e.http.post(`/api/v1${p}`)).field('tipo', 'Soporte de prueba').attach('archivo', data, { filename: name, contentType: 'application/pdf' }),
  };
};

const listar = async (s: S, c: string) => {
  const r = await cliente(s, c).get('/ambiental');
  if (r.status !== 200) throw new Error(`listar ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as (Proceso & { accionesPermitidas: string[] })[];
};
const proceso = async (s: S, c: string, codigo: string) => {
  const row = (await listar(s, c)).find((p) => p.codigo === codigo);
  if (!row) throw new Error(`No aparece ${codigo} en ${c}`);
  return row;
};

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'Majagua prueba A');
  B = await crearCondominio(e, 'Majagua prueba B');
  const asegurarNombre = async (id: string, sufijo: string) => e.owner.condominio.update({ where: { id }, data: { razonSocial: `Majagua Ambiental Ficticia ${sufijo} ${e.sufijo}` } });
  await asegurarNombre(A, 'A');
  await asegurarNombre(B, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADOR' | 'ASISTENTE' | 'OPERACIONES' | 'CONSEJO' | 'CONTADOR'): Promise<S> => {
    const u = await crearUsuario(e, `amb-${alias}`, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id, email: u.email };
  };
  admin = await mk('admin', A, 'ADMINISTRADOR');
  adminB = await mk('admin-b', B, 'ADMINISTRADOR');
  asistente = await mk('asistente', A, 'ASISTENTE');
  operaciones = await mk('operaciones', A, 'OPERACIONES');
  consejo = await mk('consejo', A, 'CONSEJO');
  contador = await mk('contador', A, 'CONTADOR');
});

afterAll(async () => {
  if (!e) return;
  const where = { condominioId: { in: e.condominios } };
  await borrarAuditoria(e.owner, where);
  await e.owner.movimientoFinancieroAmbiental.deleteMany({ where });
  await e.owner.relacionProcesoAmbiental.deleteMany({ where });
  await e.owner.relacionDocumentoAmbiental.deleteMany({ where });
  await e.owner.documentoAmbiental.deleteMany({ where });
  await e.owner.obligacionAmbiental.deleteMany({ where });
  await e.owner.actuacionAmbiental.deleteMany({ where });
  await e.owner.procesoAmbiental.deleteMany({ where });
  await e.cerrar();
});

describe('P-AMB-1 · aislamiento y expedientes base', () => {
  it('crea y mantiene separados los seis expedientes de cada copropiedad', async () => {
    const [listaA, listaB] = await Promise.all([listar(admin, A), listar(adminB, B)]);
    expect(listaA.map((p) => p.codigo)).toEqual(['AG-001', 'AG-002', 'AG-003', 'AG-004', 'AG-005', 'AG-006']);
    expect(listaB.map((p) => p.codigo)).toEqual(['AG-001', 'AG-002', 'AG-003', 'AG-004', 'AG-005', 'AG-006']);
    expect(new Set(listaA.map((p) => p.id)).size).toBe(6);
    expect(new Set(listaB.map((p) => p.id)).size).toBe(6);
    expect(listaA.map((p) => p.id).some((id) => listaB.some((p) => p.id === id))).toBe(false);
    expect(await e.owner.procesoAmbiental.count({ where: { condominioId: A } })).toBe(6);
    expect(await e.owner.procesoAmbiental.count({ where: { condominioId: B } })).toBe(6);
    expect((await cliente(adminB, B).get(`/ambiental/${listaA[0]!.id}`)).status).toBe(404);
  });

  it('aplica permisos por rol del área 06 en lectura, creación, edición y aprobación', async () => {
    const p = await proceso(admin, A, 'AG-001');
    expect((await cliente(contador, A).get(`/ambiental/${p.id}`)).status).toBe(403);
    expect((await cliente(operaciones, A).get(`/ambiental/${p.id}`)).status).toBe(200);
    const denegada = await cliente(contador, A).post(`/ambiental/${p.id}/actuaciones`, { asunto: 'Prueba', tipo: 'OTRO', descripcion: 'Dato ficticio', estado: 'RECIBIDO' });
    expect(denegada.status, JSON.stringify(denegada.body)).toBe(403);
    expect((await cliente(consejo, A).get(`/ambiental/${p.id}`)).status).toBe(200);
    expect((await cliente(consejo, A).patch(`/ambiental/${p.id}`, { objeto: 'Sin permiso de edición' })).status).toBe(403);
    expect((await cliente(asistente, A).patch(`/ambiental/${p.id}`, { objeto: 'Edición ficticia' })).status).toBe(200);
    expect((await cliente(asistente, A).patch(`/ambiental/${p.id}/estado`, { estadoJuridico: 'RADICADO' })).status).toBe(403);
    expect((await cliente(admin, A).patch(`/ambiental/${p.id}/estado`, { estadoJuridico: 'RADICADO' })).status).toBe(200);
  });

  it('registra actuaciones, plazos y adjuntos, valida el vencimiento y audita los cambios', async () => {
    const p = await proceso(admin, A, 'AG-005');
    const actuacion = await cliente(asistente, A).post(`/ambiental/${p.id}/actuaciones`, { asunto: 'Notificación ficticia', tipo: 'NOTIFICACION', entidad: 'Autoridad Demo', descripcion: 'Notificación de prueba sin efecto real.', fechaNotificacion: '2026-12-01', estado: 'RECIBIDO' });
    expect(actuacion.status).toBe(201);
    const obligacion = await cliente(asistente, A).post(`/ambiental/${p.id}/obligaciones`, { titulo: 'Entregar informe ficticio', fechaNotificacion: '2026-12-01', notificacionValidada: true, plazoDias: 15, fechaVencimiento: '2026-12-16', vencimientoValidado: true });
    expect(obligacion.status).toBe(201);
    expect(obligacion.body).toMatchObject({ estado: 'ABIERTA', notificacionValidada: true, vencimientoValidado: true, plazoDias: 15 });
    const archivo = Buffer.from('%PDF-1.4 soporte ambiental ficticio');
    const adjunto = await cliente(asistente, A).upload(`/ambiental/${p.id}/documentos`, 'soporte-ficticio.pdf', archivo);
    expect(adjunto.status).toBe(201);
    expect(adjunto.body.sha256).toBeTruthy();
    const detalle = await cliente(admin, A).get(`/ambiental/${p.id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.body.actuaciones.some((a: { id: string }) => a.id === actuacion.body.id)).toBe(true);
    expect(detalle.body.obligaciones.some((o: { id: string }) => o.id === obligacion.body.id)).toBe(true);
    expect(detalle.body.documentos.some((d: { id: string; sha256: string }) => d.id === adjunto.body.id && d.sha256 === adjunto.body.sha256)).toBe(true);
    const auditoria = await eventos(e, { condominioId: A });
    expect(auditoria.map((a) => a.accion)).toEqual(expect.arrayContaining(['ambiental.actuacion_registrada', 'ambiental.obligacion_creada', 'ambiental.documento_cargado']));
    const eventosDeFlujo = auditoria.filter((a) => ['ambiental.actuacion_registrada', 'ambiental.obligacion_creada', 'ambiental.documento_cargado'].includes(a.accion));
    expect(eventosDeFlujo.length).toBe(3);
    expect(eventosDeFlujo.every((a) => a.actorId === asistente.id)).toBe(true);
  });

  it('vuelve a abrir el expediente después de editar su ficha (bitácora con id BigInt)', async () => {
    const p = await proceso(admin, A, 'AG-003');
    expect((await cliente(admin, A).patch(`/ambiental/${p.id}`, { proximoPaso: 'Paso ficticio' })).status).toBe(200);
    const detalle = await cliente(admin, A).get(`/ambiental/${p.id}`);
    expect(detalle.status).toBe(200);
    expect(typeof detalle.body.auditoria[0].id).toBe('string');
  });
});
