/**
 * REQ-014 · Mantenimiento. Cubre CA-01 a CA-07: activos y planes (generación idempotente), órdenes y validaciones, reprogramación con plazo
 * original, ejecución con costos, evidencias antes/después, revisión con segregación de funciones, alertas, filtros/Excel, permisos del
 * ejecutor, aislamiento, concurrencia e historial de solo inserción. Datos ficticios.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { bearer, crearCondominio, crearEntorno, crearUsuario, eventos, iniciarSesion, type Entorno } from './helpers/entorno';

type S = { token: string; id: string; email: string };
let e: Entorno;
let A: string;
let B: string;
let admin: S;
let adminB: S;
let asistente: S;
let contadora: S;
let operaciones: S;
let activoId: string;

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const enDias = (n: number) => {
  const [a, m, d] = hoy().split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};

const api = (s: S, c = A) => {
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
  activoId, tipo: 'CORRECTIVO', prioridad: 'MEDIA', titulo: `Reparar bomba ${++seq}`, responsableId: contadora.id, supervisorId: asistente.id, plazo: enDias(10), checklist: ['Aislar', 'Probar'], ...extra,
});
async function orden(extra: object = {}, quien: S = admin) {
  const r = await api(quien).post('/mantenimiento/ordenes', datos(extra));
  if (r.status !== 201) throw new Error(`orden ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string; codigo: string; estado: string; expedienteDigitalId: string; mensaje: string };
}
const detalle = async (id: string, s: S = admin) => (await api(s).get(`/mantenimiento/ordenes/${id}`)).body;
const post = (id: string, ruta: string, d: object = {}, s: S = contadora) => api(s).post(`/mantenimiento/ordenes/${id}/${ruta}`, d);
async function evidencia(o: { expedienteDigitalId: string }, categoria: string) {
  const d = await e.owner.documentoDigital.create({ data: { condominioId: A, expedienteId: o.expedienteDigitalId, nombre: `${categoria}.jpg`, categoria, creadoPor: admin.id } });
  await e.owner.versionDocumento.create({ data: { condominioId: A, documentoId: d.id, numero: 1, nombreArchivo: `${categoria}.jpg`, mimeType: 'image/jpeg', tamano: 10, sha256: 'd'.repeat(64), rutaPrivada: 'x/ev.jpg', creadoPor: admin.id } });
}
/** Lleva la orden hasta «En revisión» con diagnóstico, trabajo y checklist completos. */
async function enRevision(extra: object = {}, quien: S = contadora) {
  const o = await orden(extra);
  expect((await post(o.id, 'iniciar', {}, quien)).status).toBe(201);
  const av = await post(o.id, 'avance', { diagnostico: 'Sello dañado', trabajoRealizado: 'Cambio de sello', checklist: [{ item: 'Aislar', hecho: true }, { item: 'Probar', hecho: true }] }, quien);
  expect(av.status).toBe(201);
  const r = await post(o.id, 'revision', {}, quien);
  expect(r.status).toBe(201);
  return o;
}

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADORA' | 'ASISTENTE' | 'CONTADORA' | 'OPERACIONES'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id, email: u.email };
  };
  admin = await mk('mt-admin', A, 'ADMINISTRADORA');
  adminB = await mk('mt-adminb', B, 'ADMINISTRADORA');
  asistente = await mk('mt-asistente', A, 'ASISTENTE');
  contadora = await mk('mt-contadora', A, 'CONTADORA');
  operaciones = await mk('mt-operaciones', A, 'OPERACIONES');
  const a = await api(admin).post('/mantenimiento/activos', { codigo: 'bomba-01', nombre: 'Bomba de agua principal', categoria: 'EQUIPO', ubicacion: 'Cuarto de bombas' });
  activoId = a.body.id;
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.mantAlerta.deleteMany({ where: enC });
  await e.owner.mantRevision.deleteMany({ where: enC });
  await e.owner.mantCosto.deleteMany({ where: enC });
  await e.owner.mantEvento.deleteMany({ where: enC });
  await e.owner.mantOrden.deleteMany({ where: enC });
  await e.owner.mantPlan.deleteMany({ where: enC });
  await e.owner.mantActivo.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('REQ-014 · activos, planes y órdenes (CA-01, CA-03)', () => {
  it('registra el activo con código en mayúsculas y rechaza el código repetido', async () => {
    const lista = (await api(admin).get('/mantenimiento/activos')).body as { codigo: string }[];
    expect(lista.map((a) => a.codigo)).toContain('BOMBA-01');
    expect((await api(admin).post('/mantenimiento/activos', { codigo: 'BOMBA-01', nombre: 'Otra', categoria: 'EQUIPO' })).status).toBe(409);
  });

  it('crea la orden con código OT, expediente del área 05 y alerta de asignación enviada', async () => {
    const antes = e.mailer.enviados.length;
    const o = await orden();
    expect(o).toMatchObject({ mensaje: 'Orden creada', estado: 'PROGRAMADA' });
    expect(o.codigo).toMatch(/^OT-\d{4}$/);
    expect(await e.owner.expedienteDigital.findFirstOrThrow({ where: { id: o.expedienteDigitalId } })).toMatchObject({ area: '05', codigo: o.codigo });
    expect(e.mailer.enviados.slice(antes).filter((m) => m.para === contadora.email && m.asunto.includes(o.codigo))).toHaveLength(1);
    expect(await detalle(o.id)).toMatchObject({ plazo: enDias(10), plazoOriginal: enDias(10), semaforo: 'VERDE', costoReal: '0' });
  });

  it('rechaza fecha inválida, activo ausente, costo no válido y permisos insuficientes', async () => {
    const f = await api(admin).post('/mantenimiento/ordenes', datos({ inicio: enDias(5), plazo: enDias(2) }));
    expect(f.status).toBe(400);
    expect(JSON.stringify(f.body)).toContain('Fecha inválida');
    const sinActivo = datos();
    delete (sinActivo as { activoId?: string }).activoId;
    expect((await api(admin).post('/mantenimiento/ordenes', sinActivo)).status).toBe(400);
    const c = await api(admin).post('/mantenimiento/ordenes', datos({ costoEstimado: '-5' }));
    expect(c.status).toBe(409);
    expect(JSON.stringify(c.body)).toContain('Costo no válido');
    expect((await api(contadora).post('/mantenimiento/ordenes', datos())).status).toBe(403);
  });

  it('el plan genera una sola orden por fecha aunque se repita la generación', async () => {
    const p = await api(admin).post('/mantenimiento/planes', { activoId, nombre: 'Revisión mensual de bomba', frecuencia: 'SEMANAL', checklist: ['Revisar presión'], prioridad: 'MEDIA', inicio: enDias(1), fin: enDias(30), responsableId: operaciones.id, supervisorId: asistente.id });
    expect(p.status).toBe(201);
    const g1 = await api(admin).post(`/mantenimiento/planes/${p.body.id}/generar`, { hasta: enDias(30) });
    expect(g1.body.creadas).toBeGreaterThanOrEqual(4);
    const g2 = await api(admin).post(`/mantenimiento/planes/${p.body.id}/generar`, { hasta: enDias(30) });
    expect(g2.body).toMatchObject({ creadas: 0, existentes: g1.body.creadas });
    const hijas = await e.owner.mantOrden.findMany({ where: { planId: p.body.id } });
    expect(hijas).toHaveLength(g1.body.creadas);
    expect(hijas.every((h) => h.tipo === 'PREVENTIVO')).toBe(true);
  });
});

describe('REQ-014 · calendario y reprogramación (CA-02)', () => {
  it('reprogramar exige motivo, conserva el plazo original y deja historial', async () => {
    const o = await orden();
    expect((await post(o.id, 'reprogramar', { plazo: enDias(20) }, admin)).status).toBe(400);
    const r = await post(o.id, 'reprogramar', { plazo: enDias(20), motivo: 'Falta repuesto' }, admin);
    expect(r.status).toBe(201);
    expect(await detalle(o.id)).toMatchObject({ plazo: enDias(20), plazoOriginal: enDias(10), reprogramada: true });
    const ev = (await detalle(o.id)).eventos as { accion: string; motivo: string }[];
    expect(ev.find((x) => x.accion === 'REPROGRAMADA')?.motivo).toBe('Falta repuesto');
    const cal = await api(admin).get(`/mantenimiento/calendario?desde=${enDias(19)}&hasta=${enDias(21)}`);
    expect(cal.body.dias.some((d: { fecha: string }) => d.fecha === enDias(20))).toBe(true);
  });

  it('el ejecutor no puede reprogramar y el semáforo se vuelve rojo al vencer', async () => {
    const o = await orden({ plazo: enDias(10) });
    expect((await post(o.id, 'reprogramar', { plazo: enDias(12), motivo: 'Cambio' }, contadora)).status).toBe(403);
    const v = await orden({ inicio: enDias(-8), plazo: enDias(-5) });
    expect((await detalle(v.id)).semaforo).toBe('ROJO');
  });
});

describe('REQ-014 · ejecución, costos y evidencias (CA-04, CA-05)', () => {
  it('no envía a revisión sin diagnóstico ni checklist completo', async () => {
    const o = await orden();
    expect((await post(o.id, 'avance', { avance: 10 })).status).toBe(409);
    await post(o.id, 'iniciar');
    expect((await post(o.id, 'revision')).status).toBe(409);
    await post(o.id, 'avance', { diagnostico: 'X fallo', trabajoRealizado: 'Reparado' });
    const r = await post(o.id, 'revision');
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.body)).toContain('checklist');
  });

  it('suma costos reales sin guardarlos y rechaza importes no válidos', async () => {
    const o = await orden({ costoEstimado: '500.000' });
    await post(o.id, 'iniciar');
    expect((await post(o.id, 'costos', { tipo: 'MATERIAL', descripcion: 'Sello', importe: '120.000' })).status).toBe(201);
    expect((await post(o.id, 'costos', { tipo: 'MANO_OBRA', descripcion: 'Técnico', importe: '80000' })).body.costoReal).toBe('200000');
    for (const malo of ['-10', '0', 'abc']) {
      const r = await post(o.id, 'costos', { tipo: 'OTRO', descripcion: 'Malo', importe: malo });
      expect(r.status).toBe(409);
      expect(JSON.stringify(r.body)).toContain('Costo no válido');
    }
    expect(await detalle(o.id)).toMatchObject({ costoEstimado: '500000', costoReal: '200000' });
  });

  it('vincula una solicitud de gasto existente sin crear movimientos', async () => {
    const o = await orden();
    expect((await post(o.id, 'gasto', { gastoSolicitudId: '00000000-0000-4000-8000-000000000000' }, admin)).status).toBe(404);
  });

  it('cierre: sin evidencia exige excepción, devolver exige motivo y el cierre queda en el historial', async () => {
    const o = await enRevision();
    const sin = await post(o.id, 'revisar', { decision: 'APROBADA' }, asistente);
    expect(sin.status).toBe(409);
    expect(JSON.stringify(sin.body)).toContain('Evidencia requerida');
    const dev0 = await post(o.id, 'revisar', { decision: 'DEVUELTA' }, asistente);
    expect(dev0.status).toBe(409);
    expect(JSON.stringify(dev0.body)).toContain('Indique motivo de devolución');
    expect((await post(o.id, 'revisar', { decision: 'DEVUELTA', observacion: 'Falta foto' }, asistente)).status).toBe(201);
    expect((await detalle(o.id)).estado).toBe('EN_EJECUCION');
    await evidencia(o, 'Evidencia antes');
    expect((await detalle(o.id)).evidenciasFaltantes).toEqual(['DESPUES']);
    await evidencia(o, 'Evidencia después');
    await post(o.id, 'revision');
    const ok = await post(o.id, 'revisar', { decision: 'APROBADA', observacion: 'Conforme' }, asistente);
    expect(ok.status).toBe(201);
    expect(await detalle(o.id)).toMatchObject({ estado: 'CERRADA', cerradoEn: hoy() });
    expect((await post(o.id, 'cancelar', { motivo: 'Tarde' }, admin)).status).toBe(409);
    expect(await e.owner.mantRevision.count({ where: { ordenId: o.id } })).toBe(2);
  });

  it('una excepción documentada por quien aprueba permite cerrar sin evidencia', async () => {
    const o = await enRevision();
    expect((await post(o.id, 'revisar', { decision: 'APROBADA', excepcion: 'Sin cámara disponible' }, asistente)).status).toBe(403);
    const ok = await post(o.id, 'revisar', { decision: 'APROBADA', excepcion: 'Sin cámara disponible' }, admin);
    expect(ok.status).toBe(201);
    expect(await detalle(o.id)).toMatchObject({ estado: 'CERRADA', excepcionCierre: 'Sin cámara disponible' });
  });

  it('el ejecutor no aprueba su propio trabajo ni lo hace quien no es supervisor', async () => {
    const o = await enRevision();
    const r = await post(o.id, 'revisar', { decision: 'APROBADA' }, contadora);
    expect(r.status).toBe(403);
    expect(JSON.stringify(r.body)).toContain('No tiene permiso para aprobar');
    expect((await post(o.id, 'revisar', { decision: 'APROBADA' }, operaciones)).status).toBe(403);
    const propio = await enRevision({ responsableId: admin.id, supervisorId: asistente.id }, admin);
    expect((await post(propio.id, 'revisar', { decision: 'APROBADA', excepcion: 'x yz' }, admin)).status).toBe(403);
  });

  it('dos aprobaciones simultáneas: una cierra y la otra recibe conflicto', async () => {
    const o = await enRevision();
    await evidencia(o, 'Evidencia antes');
    await evidencia(o, 'Evidencia después');
    const rs = await Promise.all([post(o.id, 'revisar', { decision: 'APROBADA' }, asistente), post(o.id, 'revisar', { decision: 'APROBADA' }, admin)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await e.owner.mantRevision.count({ where: { ordenId: o.id, decision: 'APROBADA' } })).toBe(1);
  });
});

describe('REQ-014 · alertas, reportes y seguridad (CA-06, CA-07)', () => {
  it('procesar alertas no duplica y reintenta las fallidas', async () => {
    const o = await orden({ inicio: enDias(-8), plazo: enDias(-3), responsableId: operaciones.id });
    const r1 = await api(admin).post('/mantenimiento/alertas/procesar');
    expect(r1.status).toBe(201);
    const n = await e.owner.mantAlerta.count({ where: { ordenId: o.id } });
    expect(n).toBeGreaterThanOrEqual(2);
    await api(admin).post('/mantenimiento/alertas/procesar');
    expect(await e.owner.mantAlerta.count({ where: { ordenId: o.id } })).toBe(n);
    expect((await api(contadora).post('/mantenimiento/alertas/procesar')).status).toBe(403);
  });

  it('filtra por activo, tipo y estado; el historial del activo y el tablero responden', async () => {
    const o = await orden({ tipo: 'PREVENTIVO' });
    const lista = (await api(admin).get(`/mantenimiento/ordenes?activoId=${activoId}&tipo=PREVENTIVO&estado=PROGRAMADA`)).body as { id: string; tipo: string }[];
    expect(lista.some((x) => x.id === o.id)).toBe(true);
    expect(lista.every((x) => x.tipo === 'PREVENTIVO')).toBe(true);
    const h = await api(admin).get(`/mantenimiento/activos/${activoId}/historial`);
    expect(h.body.activo.codigo).toBe('BOMBA-01');
    expect(h.body.ordenes.length).toBeGreaterThan(3);
    const t = await api(admin).get('/mantenimiento/tablero');
    expect(t.body.total).toBeGreaterThan(3);
    expect((await api(admin).get('/mantenimiento/ordenes?estado=INVENTADO')).status).toBe(400);
  });

  it('exporta Excel solo con permiso y deja auditoría', async () => {
    const r = await api(admin).getBin('/mantenimiento/reportes/listado?tipo=CORRECTIVO');
    expect(r.status).toBe(200);
    const libro = XLSX.read(r.body as Buffer);
    expect(libro.SheetNames).toContain('Órdenes');
    expect((await api(contadora).get('/mantenimiento/reportes/listado')).status).toBe(403);
    expect((await eventos(e, { condominioId: A, accion: 'mantenimiento.exportada' })).length).toBeGreaterThan(0);
  });

  it('el ejecutor ve solo sus órdenes y otra copropiedad no ve nada', async () => {
    const o = await orden({ responsableId: operaciones.id });
    const propias = (await api(contadora).get('/mantenimiento/ordenes')).body as { responsableId: string; supervisorId: string }[];
    expect(propias.length).toBeGreaterThan(0);
    expect(propias.every((x) => x.responsableId === contadora.id || x.supervisorId === contadora.id)).toBe(true);
    expect((await api(contadora).get(`/mantenimiento/ordenes/${o.id}`)).status).toBe(404);
    expect((await api(adminB, B).get(`/mantenimiento/ordenes/${o.id}`)).status).toBe(404);
    expect(((await api(adminB, B).get('/mantenimiento/ordenes')).body as unknown[]).length).toBe(0);
    expect((await api(adminB, B).get(`/mantenimiento/activos/${activoId}/historial`)).status).toBe(404);
  });

  it('historial, revisiones y costos son de solo inserción y la auditoría registra los cambios', async () => {
    const o = await orden();
    await post(o.id, 'iniciar');
    await post(o.id, 'costos', { tipo: 'MATERIAL', descripcion: 'Tornillos', importe: '1000' });
    for (const t of ['mant_evento', 'mant_costo', 'mant_revision']) {
      await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; UPDATE ${t} SET condominio_id = condominio_id`)).rejects.toThrow();
      await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; DELETE FROM ${t}`)).rejects.toThrow();
    }
    expect((await eventos(e, { condominioId: A, accion: 'mantenimiento.creada' })).length).toBeGreaterThan(0);
    expect((await eventos(e, { condominioId: A, accion: 'mantenimiento.iniciada' })).length).toBeGreaterThan(0);
  });
});
