/**
 * REQ-012 · Tareas y alertas. Cubre CA-01 a CA-07: creación y validación, reasignar/reprogramar con motivo y fecha original,
 * semáforo y alertas sin duplicados (con reintento), avance/evidencia/cierre/reapertura, series idempotentes y calendario,
 * filtros y exportación autorizada, permisos de responsable, aislamiento, concurrencia y auditoría. Datos ficticios.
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

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const enDias = (n: number) => {
  const [a, m, d] = hoy().split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};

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
    patch: (p: string, d: object = {}) => con(e.http.patch(`/api/v1${p}`)).send(d),
  };
};
const api = (s: S, c = A) => cliente(s, c);

let seq = 0;
const datos = (extra: object = {}) => ({
  titulo: `Revisar documento ${++seq}`, categoria: 'ADMINISTRATIVA', prioridad: 'MEDIA', responsableId: operaciones.id, supervisorId: asistente.id, vencimiento: enDias(10), ...extra,
});
async function tarea(extra: object = {}, quien: S = admin) {
  const r = await api(quien).post('/tareas', datos(extra));
  if (r.status !== 201) throw new Error(`tarea ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string; codigo: string; estado: string; expedienteDigitalId: string; mensaje: string; repetida: boolean };
}
const detalle = async (id: string, s: S = admin) => (await api(s).get(`/tareas/${id}`)).body;
async function evidencia(t: { expedienteDigitalId: string }) {
  const d = await e.owner.documentoDigital.create({ data: { condominioId: A, expedienteId: t.expedienteDigitalId, nombre: 'Evidencia.pdf', categoria: 'Evidencia', creadoPor: admin.id } });
  await e.owner.versionDocumento.create({ data: { condominioId: A, documentoId: d.id, numero: 1, nombreArchivo: 'Evidencia.pdf', mimeType: 'application/pdf', tamano: 10, sha256: 'c'.repeat(64), rutaPrivada: 'x/evidencia.pdf', creadoPor: admin.id } });
}

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADORA' | 'ASISTENTE' | 'CONTADORA' | 'OPERACIONES'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id, email: u.email };
  };
  admin = await mk('tr-admin', A, 'ADMINISTRADORA');
  adminB = await mk('tr-adminb', B, 'ADMINISTRADORA');
  asistente = await mk('tr-asistente', A, 'ASISTENTE');
  contadora = await mk('tr-contadora', A, 'CONTADORA');
  operaciones = await mk('tr-operaciones', A, 'OPERACIONES');
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.tareaAlerta.deleteMany({ where: enC });
  await e.owner.tareaEvento.deleteMany({ where: enC });
  await e.owner.tarea.deleteMany({ where: enC });
  await e.owner.tareaSerie.deleteMany({ where: enC });
  await e.owner.tareaConfig.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('REQ-012 · creación y validación (CA-01)', () => {
  it('crea la tarea con código, expediente de evidencias del área 01 y alerta de asignación enviada', async () => {
    const antes = e.mailer.enviados.length;
    const t = await tarea();
    expect(t).toMatchObject({ mensaje: 'Tarea asignada', estado: 'PENDIENTE', repetida: false });
    expect(t.codigo).toMatch(/^TAR-\d{4}$/);
    const dig = await e.owner.expedienteDigital.findFirstOrThrow({ where: { id: t.expedienteDigitalId } });
    expect(dig).toMatchObject({ area: '01', condominioId: A, codigo: t.codigo });
    expect(e.mailer.enviados.slice(antes).filter((m) => m.para === operaciones.email && m.asunto.includes(t.codigo))).toHaveLength(1);
    const d = await detalle(t.id);
    expect(d).toMatchObject({ vencimiento: enDias(10), vencimientoOriginal: enDias(10), avance: 0, semaforo: 'VERDE' });
    expect(d.alertas[0]).toMatchObject({ tipo: 'ASIGNACION', estado: 'ENVIADA' });
  });

  it('rechaza fechas incoherentes, responsable ausente o ajeno y datos inválidos', async () => {
    const mala = await api(admin).post('/tareas', datos({ inicio: enDias(5), vencimiento: enDias(2) }));
    expect(mala.status).toBe(400);
    expect(JSON.stringify(mala.body)).toContain('Fecha límite inválida');
    expect((await api(admin).post('/tareas', datos({ vencimiento: 'mañana' }))).status).toBe(400);
    const sinResp = datos();
    delete (sinResp as { responsableId?: string }).responsableId;
    expect((await api(admin).post('/tareas', sinResp)).status).toBe(400);
    expect((await api(admin).post('/tareas', datos({ responsableId: adminB.id }))).status).toBe(404);
    expect((await api(admin).post('/tareas', datos({ prioridad: 'EXTREMA' }))).status).toBe(400);
  });

  it('la integración con un origen es idempotente por (origen, referencia)', async () => {
    const ref = `JUR-${e.sufijo}-1`;
    const a = await tarea({ origen: 'JURIDICO', referencia: ref });
    const b = await api(admin).post('/tareas', datos({ origen: 'JURIDICO', referencia: ref }));
    expect(b.body).toMatchObject({ id: a.id, repetida: true });
    expect((await api(admin).post('/tareas', datos({ origen: 'JURIDICO' }))).status).toBe(400); // origen sin referencia
    expect(await e.owner.tarea.count({ where: { condominioId: A, origen: 'JURIDICO', referencia: ref } })).toBe(1);
  });
});

describe('REQ-012 · reasignar y reprogramar (CA-02)', () => {
  it('exige motivo, conserva el vencimiento original y deja historial con valores previos', async () => {
    const t = await tarea({ vencimiento: enDias(8) });
    expect((await api(admin).post(`/tareas/${t.id}/reprogramar`, { vencimiento: enDias(15) })).status).toBe(400);
    const r = await api(admin).post(`/tareas/${t.id}/reprogramar`, { vencimiento: enDias(15), motivo: 'Espera de cotización' });
    expect(r.body).toMatchObject({ vencimiento: enDias(15), vencimientoOriginal: enDias(8) });
    const sinMotivo = await api(admin).post(`/tareas/${t.id}/reasignar`, { responsableId: contadora.id });
    expect(sinMotivo.status).toBe(400);
    expect(JSON.stringify(sinMotivo.body)).toContain('Indique motivo del cambio');
    expect((await api(admin).post(`/tareas/${t.id}/reasignar`, { responsableId: contadora.id, motivo: 'Cambio de turno' })).status).toBe(201);
    const d = await detalle(t.id);
    expect(d).toMatchObject({ responsableId: contadora.id, vencimientoOriginal: enDias(8), vencimiento: enDias(15), reprogramada: true });
    const acciones = d.eventos.map((x: { accion: string }) => x.accion);
    expect(acciones).toEqual(['CREADA', 'REPROGRAMADA', 'REASIGNADA']);
    expect(d.eventos[1]).toMatchObject({ anterior: { vencimiento: enDias(8) }, nuevo: { vencimiento: enDias(15) }, motivo: 'Espera de cotización' });
    expect(d.eventos[2].anterior.responsableId).toBe(operaciones.id);
  });

  it('solo quien tiene permiso de edición reasigna; no se reprograma antes del inicio ni una tarea cerrada', async () => {
    const t = await tarea({ inicio: enDias(5), vencimiento: enDias(9) });
    expect((await api(operaciones).post(`/tareas/${t.id}/reasignar`, { responsableId: asistente.id, motivo: 'No me corresponde' })).status).toBe(403);
    expect((await api(admin).post(`/tareas/${t.id}/reprogramar`, { vencimiento: enDias(2), motivo: 'Antes del inicio' })).status).toBe(409);
    await api(admin).post(`/tareas/${t.id}/cancelar`, { motivo: 'Ya no aplica' });
    expect((await api(admin).post(`/tareas/${t.id}/reprogramar`, { vencimiento: enDias(20), motivo: 'Tarde' })).status).toBe(409);
  });
});

describe('REQ-012 · semáforo y alertas (CA-03)', () => {
  it('verde a 4 días, amarillo a 3 y a 0, rojo a −1, azul al finalizar y gris al cancelar (umbral 3)', async () => {
    const casos: [number, string][] = [[4, 'VERDE'], [3, 'AMARILLO'], [0, 'AMARILLO'], [-1, 'ROJO']];
    for (const [dias, esperado] of casos) {
      const t = await tarea({ inicio: enDias(-5), vencimiento: enDias(dias) });
      expect((await detalle(t.id)).semaforo, `a ${dias} días`).toBe(esperado);
    }
    const f = await tarea({ inicio: enDias(-5), vencimiento: enDias(-2) });
    await api(admin).post(`/tareas/${f.id}/avance`, { avance: 100 });
    await api(admin).post(`/tareas/${f.id}/cerrar`);
    expect((await detalle(f.id)).semaforo).toBe('AZUL');
    const c = await tarea({ vencimiento: enDias(-2), inicio: enDias(-5) });
    await api(admin).post(`/tareas/${c.id}/cancelar`, { motivo: 'Duplicada' });
    expect((await detalle(c.id)).semaforo).toBe('GRIS');
  });

  it('bloquear no suspende el vencimiento; el umbral es configurable por copropiedad', async () => {
    const t = await tarea({ inicio: enDias(-5), vencimiento: enDias(-1) });
    expect((await api(operaciones).post(`/tareas/${t.id}/estado`, { estado: 'BLOQUEADA' })).status).toBe(409); // exige motivo
    await api(operaciones).post(`/tareas/${t.id}/estado`, { estado: 'BLOQUEADA', motivo: 'Espera de proveedor' });
    expect((await detalle(t.id)).semaforo).toBe('ROJO');
    const lejos = await tarea({ vencimiento: enDias(5) });
    expect((await detalle(lejos.id)).semaforo).toBe('VERDE');
    expect((await api(asistente).patch('/tareas/config', { umbralSemaforo: 5 })).status).toBe(403);
    expect((await api(admin).patch('/tareas/config', { umbralSemaforo: 5 })).body.umbralSemaforo).toBe(5);
    expect((await detalle(lejos.id)).semaforo).toBe('AMARILLO');
    await api(admin).patch('/tareas/config', { umbralSemaforo: 3 });
  });

  it('las alertas no se duplican, se escalan al supervisor y las fallidas se reintentan', async () => {
    const t = await tarea({ inicio: enDias(-5), vencimiento: enDias(-1), titulo: `Vencida alerta ${e.sufijo}` });
    const marca = (m: { asunto: string }) => m.asunto.includes(t.codigo);
    e.mailer.fallar = true;
    const fallo = await api(admin).post('/tareas/alertas/procesar');
    expect(fallo.status).toBe(201);
    expect(fallo.body.fallidas).toBeGreaterThan(0);
    e.mailer.fallar = false;
    const antes = e.mailer.enviados.filter(marca).length;
    const ok = await api(admin).post('/tareas/alertas/procesar');
    expect(ok.body.fallidas).toBe(0);
    const enviados = e.mailer.enviados.filter(marca).slice(antes);
    expect(enviados.map((m) => m.para).sort()).toEqual([asistente.email, operaciones.email].sort()); // vencida → responsable; escalamiento → supervisor
    const otra = await api(admin).post('/tareas/alertas/procesar');
    expect(otra.body.enviadas).toBe(0);
    expect(e.mailer.enviados.filter(marca).length).toBe(antes + enviados.length);
    const filas = await e.owner.tareaAlerta.findMany({ where: { tareaId: t.id } });
    expect(new Set(filas.map((f) => `${f.tipo}:${f.destinatarioId}`)).size).toBe(filas.length);
    expect(filas.find((f) => f.tipo === 'VENCIDA')!.intentos).toBeGreaterThanOrEqual(2); // reintento tras el fallo
    expect((await api(operaciones).post('/tareas/alertas/procesar')).status).toBe(403);
  });
});

describe('REQ-012 · seguimiento y cierre (CA-04)', () => {
  it('registra avances entre 0 y 100 y pasa a en curso; fuera de rango se rechaza', async () => {
    const t = await tarea();
    expect((await api(operaciones).post(`/tareas/${t.id}/avance`, { avance: 101 })).status).toBe(400);
    expect((await api(operaciones).post(`/tareas/${t.id}/avance`, { avance: -1 })).status).toBe(400);
    const r = await api(operaciones).post(`/tareas/${t.id}/avance`, { avance: 40, comentario: 'Se inició el trámite' });
    expect(r.body).toMatchObject({ avance: 40, estado: 'EN_CURSO' });
    expect((await api(operaciones).post(`/tareas/${t.id}/comentarios`, { texto: 'Pendiente respuesta' })).status).toBe(201);
    expect((await detalle(t.id)).eventos.map((x: { accion: string }) => x.accion)).toEqual(['CREADA', 'AVANCE', 'COMENTARIO']);
  });

  it('no cierra sin 100 % ni sin evidencia obligatoria; reabrir exige motivo y permiso', async () => {
    const t = await tarea({ requiereEvidencia: true });
    await api(operaciones).post(`/tareas/${t.id}/avance`, { avance: 60 });
    expect((await api(operaciones).post(`/tareas/${t.id}/cerrar`)).status).toBe(409);
    await api(operaciones).post(`/tareas/${t.id}/avance`, { avance: 100 });
    const sinEv = await api(operaciones).post(`/tareas/${t.id}/cerrar`);
    expect(sinEv.status).toBe(409);
    expect(JSON.stringify(sinEv.body)).toContain('Evidencia requerida');
    await evidencia(t);
    expect((await api(operaciones).post(`/tareas/${t.id}/cerrar`)).body.estado).toBe('FINALIZADA');
    expect((await api(operaciones).post(`/tareas/${t.id}/reabrir`, { motivo: 'Quiero rehacerla' })).status).toBe(403);
    expect((await api(admin).post(`/tareas/${t.id}/reabrir`, {})).status).toBe(400);
    expect((await api(admin).post(`/tareas/${t.id}/reabrir`, { motivo: 'Faltó un soporte' })).body.estado).toBe('EN_CURSO');
    expect((await detalle(t.id)).eventos.at(-1)).toMatchObject({ accion: 'REABIERTA', motivo: 'Faltó un soporte' });
  });

  it('con validación configurada el responsable envía a revisión y solo el supervisor o quien aprueba cierra', async () => {
    const t = await tarea({ requiereValidacion: true });
    await api(operaciones).post(`/tareas/${t.id}/avance`, { avance: 100 });
    expect((await api(operaciones).post(`/tareas/${t.id}/revision`)).body.estado).toBe('EN_REVISION');
    const negado = await api(operaciones).post(`/tareas/${t.id}/cerrar`);
    expect(negado.status).toBe(403);
    expect(JSON.stringify(negado.body)).toContain('No tiene permiso para cerrar');
    expect((await api(contadora).post(`/tareas/${t.id}/cerrar`)).status).toBe(403); // lee, pero no es supervisor ni aprueba
    expect((await api(asistente).post(`/tareas/${t.id}/cerrar`)).body.estado).toBe('FINALIZADA'); // el supervisor valida
  });

  it('el cierre oportuno se mide con la fecha original aunque se reprograme', async () => {
    const a = await tarea({ inicio: enDias(-3), vencimiento: enDias(-1) });
    await api(admin).post(`/tareas/${a.id}/reprogramar`, { vencimiento: enDias(10), motivo: 'Prórroga autorizada' });
    await api(admin).post(`/tareas/${a.id}/avance`, { avance: 100 });
    await api(admin).post(`/tareas/${a.id}/cerrar`);
    const ev = (await detalle(a.id)).eventos.at(-1);
    expect(ev.nuevo.oportuna).toBe(false); // cerró después del vencimiento original
    const tab = (await api(admin).get('/tareas/tablero')).body;
    expect(tab.cierreOportuno).toBeLessThan(100);
    expect(tab.finalizadas).toBeGreaterThan(0);
  });
});

describe('REQ-012 · series, calendario e integraciones (CA-05)', () => {
  it('genera una sola instancia por ocurrencia aunque se repita o concurra, y aparece en el calendario', async () => {
    const s = await api(admin).post('/tareas/series', { titulo: `Ronda semanal ${e.sufijo}`, categoria: 'MANTENIMIENTO', prioridad: 'BAJA', frecuencia: 'SEMANAL', inicio: enDias(1), responsableId: operaciones.id });
    expect(s.status).toBe(201);
    const url = `/tareas/series/${s.body.id}/generar`;
    const hasta = enDias(22);
    const [x, y] = await Promise.all([api(admin).post(url, { hasta }), api(admin).post(url, { hasta })]);
    expect([x.status, y.status]).toEqual([201, 201]);
    const total = await e.owner.tarea.count({ where: { serieId: s.body.id } });
    expect(total).toBe(4); // días 1, 8, 15 y 22
    const otra = await api(admin).post(url, { hasta });
    expect(otra.body).toMatchObject({ creadas: 0, existentes: 4 });
    const cal = (await api(admin).get(`/tareas/calendario?desde=${enDias(0)}&hasta=${enDias(23)}`)).body;
    const fechas = cal.dias.filter((d: { tareas: { serieId: string | null }[] }) => d.tareas.some((t) => t.serieId === s.body.id)).map((d: { fecha: string }) => d.fecha);
    expect(fechas).toEqual([enDias(1), enDias(8), enDias(15), enDias(22)]);
    expect((await api(operaciones).post('/tareas/series', { titulo: 'No debe', categoria: 'OTRA', prioridad: 'BAJA', frecuencia: 'MENSUAL', inicio: enDias(1), responsableId: operaciones.id })).status).toBe(403);
  });
});

describe('REQ-012 · filtros, reportes y permisos (CA-06, CA-07)', () => {
  it('quien no tiene lectura general solo ve sus tareas; los filtros funcionan', async () => {
    const mia = await tarea({ titulo: `Solo mía ${e.sufijo}`, responsableId: operaciones.id });
    const ajena = await tarea({ titulo: `Ajena ${e.sufijo}`, responsableId: contadora.id, supervisorId: admin.id });
    const propias = (await api(operaciones).get('/tareas')).body as { id: string }[];
    expect(propias.some((t) => t.id === mia.id)).toBe(true);
    expect(propias.some((t) => t.id === ajena.id)).toBe(false);
    expect((await api(operaciones).get(`/tareas/${ajena.id}`)).status).toBe(404);
    const todas = (await api(admin).get('/tareas')).body as { id: string }[];
    expect(todas.some((t) => t.id === ajena.id)).toBe(true);
    const f = (await api(admin).get(`/tareas?responsableId=${contadora.id}&estado=PENDIENTE&desde=${enDias(0)}&hasta=${enDias(30)}`)).body as { id: string; responsableId: string }[];
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((t) => t.responsableId === contadora.id)).toBe(true);
    expect((await api(admin).get('/tareas?estado=INVENTADO')).status).toBe(400);
  });

  it('exporta a Excel solo con permiso y solo los registros visibles; queda auditado', async () => {
    expect((await api(contadora).getBin('/tareas/reportes/listado')).status).toBe(403);
    expect((await api(operaciones).getBin('/tareas/reportes/listado')).status).toBe(403);
    const r = await api(admin).getBin(`/tareas/reportes/listado?desde=${enDias(0)}&hasta=${enDias(30)}`);
    expect(r.status).toBe(200);
    const libro = XLSX.read(r.body, { type: 'buffer' });
    const filas = XLSX.utils.sheet_to_json<Record<string, string>>(libro.Sheets[libro.SheetNames[0]!]!);
    expect(filas.length).toBeGreaterThan(0);
    expect(filas[0]).toHaveProperty('Semáforo');
    expect(await eventos(e, { accion: 'tarea.exportada', condominioId: A })).not.toHaveLength(0);
  });

  it('dos cierres simultáneos dejan una sola finalización', async () => {
    const t = await tarea();
    await api(operaciones).post(`/tareas/${t.id}/avance`, { avance: 100 });
    const [x, y] = await Promise.all([api(operaciones).post(`/tareas/${t.id}/cerrar`), api(admin).post(`/tareas/${t.id}/cerrar`)]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    expect((await detalle(t.id)).eventos.filter((v: { accion: string }) => v.accion === 'CERRADA')).toHaveLength(1);
  });

  it('aísla copropiedades y no deja modificar ni borrar el historial desde la aplicación', async () => {
    const t = await tarea();
    expect((await api(adminB, B).get(`/tareas/${t.id}`)).status).toBe(404);
    expect((await api(adminB, B).get('/tareas')).body).toEqual([]);
    expect((await api(adminB, B).post(`/tareas/${t.id}/cancelar`, { motivo: 'Intento ajeno' })).status).toBe(404);
    expect((await api(adminB, B).post('/tareas', datos({ responsableId: adminB.id, supervisorId: undefined })).then((r) => r.status))).toBe(201);
    const ev = await e.owner.tareaEvento.findFirstOrThrow({ where: { tareaId: t.id } });
    await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; UPDATE tarea_evento SET motivo = 'x' WHERE id = '${ev.id}'`)).rejects.toThrow();
    await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; DELETE FROM tarea_evento WHERE id = '${ev.id}'`)).rejects.toThrow();
    expect((await e.http.get('/api/v1/tareas')).status).toBe(401);
  });

  it('audita creación, reasignación, cierre, alertas y configuración', async () => {
    for (const accion of ['tarea.creada', 'tarea.reasignada', 'tarea.reprogramada', 'tarea.cerrada', 'tarea.reabierta', 'tarea.alerta_enviada', 'tarea.alerta_fallida', 'tarea.config_actualizada', 'tarea.serie_creada']) {
      expect(await eventos(e, { accion, condominioId: A }), accion).not.toHaveLength(0);
    }
  });
});
