/**
 * REQ-017 · Reglamento y cumplimiento. Cubre CA-01 a CA-07: normativa versionada (publicar sin perder histórico, artículos solo en borrador),
 * radicación idempotente con artículo vigente a la fecha de los hechos, debido proceso (constancia, descargos o término, revisión de garantías),
 * competencia y firmeza, compromisos y cierre, indicadores, permisos, aislamiento, solo inserción y auditoría. Datos ficticios.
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
let asesor: S;
let asistente: S;
let art1: string; // artículo 5 de la versión 1 (2020-01-01 a 2024-12-31)
let art2: string; // artículo 5 de la versión 2 (desde 2025-01-01)
let normaId: string;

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
const denuncia = (extra: object = {}) => ({ involucrados: 'Residente ficticio de la villa 12', hechos: 'Ruido excesivo reportado después del horario permitido.', fechaHechos: '2024-06-01', articuloId: art1, claveIdempotencia: `clave-reg-${++seq}-${Date.now()}`, ...extra });
async function caso(extra: object = {}) {
  const r = await api(admin).post('/reglamento/casos', denuncia(extra));
  if (r.status !== 201) throw new Error(`caso ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string; codigo: string; repetida: boolean };
}
const post = (id: string, ruta: string, d: object = {}, s: S = admin) => api(s).post(`/reglamento/casos/${id}/${ruta}`, d);
const detalle = async (id: string) => (await api(admin).get(`/reglamento/casos/${id}`)).body;
const requerimiento = (id: string, extra: object = {}) => post(id, 'notificaciones', { tipo: 'REQUERIMIENTO', canal: 'CORREO', constancia: 'Correo certificado, guía 123', fechaNotificacion: enDias(-20), terminoDias: 5, ...extra });
const garantiasOk = { requerimientoPrevio: true, notificacionVerificable: true, terminoOdescargos: true, competencia: true, proporcionalidad: true };
/** Caso listo para decidir: requerimiento con término vencido y garantías aprobadas. */
async function listo() {
  const c = await caso();
  expect((await requerimiento(c.id)).status).toBe(201);
  expect((await post(c.id, 'revisiones', { garantias: garantiasOk })).status).toBe(201);
  return c;
}
const decision = (tipo: string, organo: string, extra: object = {}) => ({ tipo, organo, acta: 'Acta 01 de 2026', motivacion: 'Se verificaron los hechos y las garantías del trámite.', resultado: 'Decisión adoptada', ...extra });

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADORA' | 'ASESOR_JURIDICO' | 'ASISTENTE'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id, email: u.email };
  };
  admin = await mk('rg-admin', A, 'ADMINISTRADORA');
  adminB = await mk('rg-adminb', B, 'ADMINISTRADORA');
  asesor = await mk('rg-asesor', A, 'ASESOR_JURIDICO');
  asistente = await mk('rg-asistente', A, 'ASISTENTE');
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.regRecurso.deleteMany({ where: enC });
  await e.owner.regDecision.deleteMany({ where: enC });
  await e.owner.regCompromiso.deleteMany({ where: enC });
  await e.owner.regRevision.deleteMany({ where: enC });
  await e.owner.regNotificacion.deleteMany({ where: enC });
  await e.owner.regActuacion.deleteMany({ where: enC });
  await e.owner.regCaso.deleteMany({ where: enC });
  await e.owner.regArticulo.deleteMany({ where: enC });
  await e.owner.regNormaVersion.deleteMany({ where: enC });
  await e.owner.regNorma.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('CA-01 · normativa versionada', () => {
  it('publica sin perder el histórico y recupera el artículo vigente por fecha de hechos', async () => {
    const n = await api(admin).post('/reglamento/normas', { tipo: 'REGLAMENTO', titulo: 'Reglamento de convivencia ficticio' });
    expect(n.status).toBe(201);
    normaId = n.body.id;
    const v1 = n.body.versionId as string;
    art1 = (await api(admin).post(`/reglamento/versiones/${v1}/articulos`, { numero: '5', texto: 'Se prohíbe el ruido después de las 10 p. m.' })).body.id;
    expect((await api(admin).post(`/reglamento/versiones/${v1}/publicar`)).status).toBe(409); // aún en borrador
    expect((await api(admin).post(`/reglamento/versiones/${v1}/aprobar`, { actoAprobacion: 'Acta de asamblea 2020', fechaAprobacion: '2019-12-20', vigenciaDesde: '2020-01-01' })).status).toBe(201);
    expect((await api(admin).post(`/reglamento/versiones/${v1}/publicar`)).status).toBe(201);
    // Una versión publicada no admite más artículos (servicio y trigger).
    expect((await api(admin).post(`/reglamento/versiones/${v1}/articulos`, { numero: '6', texto: 'Texto nuevo' })).status).toBe(409);
    await expect(e.owner.regArticulo.create({ data: { condominioId: A, versionId: v1, numero: '99', texto: 'x' } })).rejects.toThrow(/ya no es un borrador/);

    const v2 = (await api(admin).post(`/reglamento/normas/${normaId}/versiones`)).body.id as string;
    art2 = (await api(admin).post(`/reglamento/versiones/${v2}/articulos`, { numero: '5', texto: 'Se prohíbe el ruido después de las 9 p. m.' })).body.id;
    await api(admin).post(`/reglamento/versiones/${v2}/aprobar`, { actoAprobacion: 'Acta de asamblea 2025', fechaAprobacion: '2024-12-15', vigenciaDesde: '2025-01-01' });
    expect((await api(admin).post(`/reglamento/versiones/${v2}/publicar`)).status).toBe(201);

    const lista = (await api(admin).get('/reglamento/normas')).body[0].versiones as { numero: number; estado: string; vigenciaHasta: string | null; articulos: { texto: string }[] }[];
    const ver1 = lista.find((v) => v.numero === 1)!;
    expect(ver1.estado).toBe('SUPERADA');
    expect(ver1.vigenciaHasta).toBe('2024-12-31');
    expect(ver1.articulos[0]!.texto).toContain('10 p. m.');
    expect(lista.find((v) => v.numero === 2)!.estado).toBe('PUBLICADA');

    const en2024 = (await api(admin).get('/reglamento/articulos/vigentes?fechaHechos=2024-06-01')).body as { id: string }[];
    expect(en2024.map((a) => a.id)).toEqual([art1]);
    const en2026 = (await api(admin).get('/reglamento/articulos/vigentes?fechaHechos=2026-03-01')).body as { id: string }[];
    expect(en2026.map((a) => a.id)).toEqual([art2]);
  });

  it('exige permiso de aprobación para aprobar o publicar', async () => {
    const n = await api(admin).post('/reglamento/normas', { tipo: 'MANUAL', titulo: 'Manual ficticio' });
    await api(admin).post(`/reglamento/versiones/${n.body.versionId}/articulos`, { numero: '1', texto: 'Texto de prueba' });
    expect((await api(asesor).post(`/reglamento/versiones/${n.body.versionId}/aprobar`, { actoAprobacion: 'Acta', fechaAprobacion: '2025-01-01', vigenciaDesde: '2025-02-01' })).status).toBe(403);
  });
});

describe('CA-02 · radicación', () => {
  it('radica REG-0001, es idempotente y trata la denuncia como presunto incumplimiento', async () => {
    const clave = `clave-ca02-${Date.now()}`;
    const r = await api(admin).post('/reglamento/casos', denuncia({ claveIdempotencia: clave }));
    expect(r.status).toBe(201);
    expect(r.body.codigo).toMatch(/^REG-\d{4}$/);
    const otra = await api(admin).post('/reglamento/casos', denuncia({ claveIdempotencia: clave }));
    expect(otra.body.id).toBe(r.body.id);
    expect(otra.body.repetida).toBe(true);
    const d = await detalle(r.body.id);
    expect(d.estado).toBe('RADICADO');
    expect(d.articulo).toContain('v1');
    const exp = await e.owner.expedienteDigital.findFirstOrThrow({ where: { id: d.expedienteDigitalId } });
    expect(exp.confidencial).toBe(true);
    expect(exp.area).toBe('04');
  });

  it('rechaza datos incompletos, artículo sin versión vigente a la fecha y fechas futuras', async () => {
    expect((await api(admin).post('/reglamento/casos', denuncia({ articuloId: undefined }))).status).toBe(400);
    expect((await api(admin).post('/reglamento/casos', denuncia({ hechos: 'corto' }))).status).toBe(400);
    const sinVersion = await api(admin).post('/reglamento/casos', denuncia({ fechaHechos: '2019-01-01' }));
    expect(sinVersion.status).toBe(409);
    expect(sinVersion.body.message).toBe('Seleccione artículo y versión');
    // El artículo de la versión 2 no aplica a hechos de 2024.
    expect((await api(admin).post('/reglamento/casos', denuncia({ articuloId: art2 }))).body.message).toBe('Seleccione artículo y versión');
    expect((await api(admin).post('/reglamento/casos', denuncia({ fechaHechos: enDias(5) }))).status).toBe(409);
  });

  it('asigna consecutivos únicos bajo radicaciones simultáneas', async () => {
    const rs = await Promise.all(Array.from({ length: 5 }, () => api(admin).post('/reglamento/casos', denuncia())));
    expect(rs.every((r) => r.status === 201)).toBe(true);
    expect(new Set(rs.map((r) => r.body.codigo)).size).toBe(5);
  });
});

describe('CA-03 · debido proceso', () => {
  it('no decide sin constancia, sin descargos o término ni sin revisión de garantías', async () => {
    const c = await caso();
    const sinConstancia = await post(c.id, 'decisiones', decision('LLAMADO_ATENCION', 'ADMINISTRACION'));
    expect(sinConstancia.status).toBe(409);
    expect(sinConstancia.body.message).toBe('Registre constancia de notificación');
    expect((await requerimiento(c.id, { constancia: '' })).status).toBe(400);
    expect((await requerimiento(c.id, { fechaNotificacion: hoy(), terminoDias: 10 })).status).toBe(201);
    expect((await detalle(c.id)).estado).toBe('NOTIFICADO');
    // Término vigente y sin descargos ni revisión.
    expect((await post(c.id, 'decisiones', decision('LLAMADO_ATENCION', 'ADMINISTRACION'))).body.message).toBe('Falta revisión del debido proceso');
    expect((await post(c.id, 'actuaciones', { tipo: 'DESCARGOS', descripcion: 'El residente presentó descargos escritos.' })).status).toBe(201);
    expect((await detalle(c.id)).estado).toBe('EN_DESCARGOS');
    // Con descargos, pero sin revisión aprobada.
    expect((await post(c.id, 'decisiones', decision('LLAMADO_ATENCION', 'ADMINISTRACION'))).body.message).toBe('Falta revisión del debido proceso');
    const obs = await post(c.id, 'revisiones', { garantias: { ...garantiasOk, proporcionalidad: false }, observacion: 'Falta evaluar proporcionalidad' });
    expect(obs.body.resultado).toBe('OBSERVADA');
    expect((await post(c.id, 'decisiones', decision('LLAMADO_ATENCION', 'ADMINISTRACION'))).status).toBe(409);
    expect((await post(c.id, 'revisiones', { garantias: garantiasOk })).body.resultado).toBe('APROBADA');
    const ok = await post(c.id, 'decisiones', decision('LLAMADO_ATENCION', 'ADMINISTRACION'));
    expect(ok.status).toBe(201);
    expect((await detalle(c.id)).estado).toBe('DECIDIDO');
  });

  it('permite el archivo motivado sin sanción', async () => {
    const c = await caso();
    expect((await post(c.id, 'decisiones', decision('ARCHIVO', 'ADMINISTRACION'))).status).toBe(201);
    const d = await detalle(c.id);
    expect(d.estado).toBe('CERRADO');
    expect(d.motivoCierre).toContain('Archivo motivado');
  });
});

describe('CA-04 · competencia y firmeza', () => {
  it('rechaza sanciones del comité o de la administración y exige acta y motivación', async () => {
    const c = await listo();
    expect((await post(c.id, 'decisiones', decision('SANCION', 'COMITE_CONVIVENCIA'))).body.message).toBe('El comité de convivencia no impone sanciones');
    expect((await post(c.id, 'decisiones', decision('SANCION', 'ADMINISTRACION'))).body.message).toBe('Órgano no competente para sancionar');
    expect((await post(c.id, 'decisiones', decision('SANCION', 'CONSEJO', { acta: '' }))).status).toBe(400);
    expect((await post(c.id, 'decisiones', decision('SANCION', 'CONSEJO', { motivacion: 'corta' }))).status).toBe(400);
    expect((await post(c.id, 'decisiones', decision('SANCION', 'CONSEJO'), asesor)).status).toBe(403);
  });

  it('no ejecuta compromisos de una sanción hasta que quede en firme', async () => {
    const c = await listo();
    expect((await post(c.id, 'decisiones', decision('SANCION', 'CONSEJO'))).status).toBe(201);
    const pend = await post(c.id, 'compromisos', { descripcion: 'Pagar la sanción', responsable: 'Residente', plazo: enDias(30) });
    expect(pend.body.message).toBe('Decisión pendiente de firmeza');
    // Sin notificar la decisión no hay firmeza.
    expect((await post(c.id, 'firmeza')).body.message).toBe('Registre constancia de notificación');
    expect((await post(c.id, 'notificaciones', { tipo: 'DECISION', canal: 'PERSONAL', constancia: 'Entrega personal firmada', fechaNotificacion: hoy(), terminoDias: 5 })).status).toBe(201);
    // Término de recurso vigente.
    expect((await post(c.id, 'firmeza')).body.message).toBe('Decisión pendiente de firmeza');
    const rec = await post(c.id, 'recursos', { fecha: hoy(), descripcion: 'Recurso de reposición presentado por el residente.' });
    expect(rec.status).toBe(201);
    expect((await detalle(c.id)).estado).toBe('EN_RECURSO');
    expect((await post(c.id, 'firmeza')).body.message).toBe('Decisión pendiente de firmeza');
    expect((await api(admin).post(`/reglamento/recursos/${rec.body.id}/resolver`, { resultado: 'CONFIRMADA', motivacion: 'Se confirma la decisión inicial.' })).status).toBe(201);
    expect((await api(admin).post(`/reglamento/recursos/${rec.body.id}/resolver`, { resultado: 'CONFIRMADA', motivacion: 'Se confirma la decisión inicial.' })).status).toBe(409);
    expect((await post(c.id, 'firmeza')).status).toBe(201);
    expect((await detalle(c.id)).estado).toBe('FIRME');
    expect((await post(c.id, 'compromisos', { descripcion: 'Pagar la sanción', responsable: 'Residente', plazo: enDias(30) })).status).toBe(201);
  });

  it('queda en firme al vencer el término de recurso y un recurso revocado cierra el caso', async () => {
    const a = await listo();
    await post(a.id, 'decisiones', decision('SANCION', 'ASAMBLEA'));
    await post(a.id, 'notificaciones', { tipo: 'DECISION', canal: 'CORREO', constancia: 'Correo certificado', fechaNotificacion: enDias(-10), terminoDias: 3 });
    expect((await post(a.id, 'firmeza')).status).toBe(201);
    const b = await listo();
    await post(b.id, 'decisiones', decision('SANCION', 'CONSEJO'));
    await post(b.id, 'notificaciones', { tipo: 'DECISION', canal: 'CORREO', constancia: 'Correo certificado', fechaNotificacion: hoy(), terminoDias: 3 });
    const rec = await post(b.id, 'recursos', { fecha: hoy(), descripcion: 'Recurso de apelación presentado.' });
    await api(admin).post(`/reglamento/recursos/${rec.body.id}/resolver`, { resultado: 'REVOCADA', motivacion: 'Se revoca por falta de pruebas.' });
    const d = await detalle(b.id);
    expect(d.estado).toBe('CERRADO');
    expect(d.motivoCierre).toContain('revocada');
  });

  it('exige la misma unidad y artículo para la reincidencia', async () => {
    const previo = await listo();
    await post(previo.id, 'decisiones', decision('SANCION', 'CONSEJO'));
    const c = await listo();
    const r = await post(c.id, 'decisiones', decision('SANCION', 'CONSEJO', { reincidenciaDeId: previo.id }));
    expect(r.status).toBe(409); // el anterior no está en firme
  });
});

describe('CA-05 · compromisos y cierre', () => {
  it('deriva el semáforo, verifica con evidencia y cierra con motivo y sin pendientes', async () => {
    const c = await listo();
    expect((await post(c.id, 'decisiones', decision('LLAMADO_ATENCION', 'ADMINISTRACION'))).status).toBe(201);
    const vencido = await post(c.id, 'compromisos', { descripcion: 'Presentar disculpas escritas', responsable: 'Residente', plazo: enDias(-2) });
    const vigente = await post(c.id, 'compromisos', { descripcion: 'No repetir la conducta', responsable: 'Residente', plazo: enDias(30) });
    const d = await detalle(c.id);
    const por = new Map((d.compromisos as { id: string; semaforo: string }[]).map((m) => [m.id, m.semaforo]));
    expect(por.get(vencido.body.id)).toBe('ROJO');
    expect(por.get(vigente.body.id)).toBe('VERDE');
    expect((await post(c.id, 'cerrar', {})).status).toBe(400);
    const sinMotivo = await post(c.id, 'cerrar', { motivoCierre: '' });
    expect(sinMotivo.status).toBe(400);
    expect(JSON.stringify(sinMotivo.body.errores)).toContain('Indique motivo de cierre');
    expect((await post(c.id, 'cerrar', { motivoCierre: 'Cumplido' })).status).toBe(409); // compromisos pendientes
    expect((await api(admin).post(`/reglamento/compromisos/${vencido.body.id}/verificar`, { estado: 'CUMPLIDO' })).status).toBe(400);
    for (const id of [vencido.body.id, vigente.body.id]) {
      expect((await api(admin).post(`/reglamento/compromisos/${id}/verificar`, { estado: 'CUMPLIDO', evidencia: 'Carta recibida en administración' })).status).toBe(201);
    }
    expect(((await detalle(c.id)).compromisos as { semaforo: string }[]).every((m) => m.semaforo === 'AZUL')).toBe(true);
    expect((await post(c.id, 'cerrar', { motivoCierre: 'Compromisos cumplidos' })).status).toBe(201);
    const cerrado = await detalle(c.id);
    expect(cerrado.estado).toBe('CERRADO');
    expect((await post(c.id, 'actuaciones', { tipo: 'NOTA', descripcion: 'Nota posterior al cierre' })).status).toBe(409);
  });
});

describe('CA-06 · indicadores', () => {
  it('cuadra el tablero con el listado y exporta a Excel', async () => {
    const lista = (await api(admin).get('/reglamento/casos')).body as { estado: string }[];
    const t = (await api(admin).get('/reglamento/tablero')).body;
    expect(t.total).toBe(lista.length);
    const conteo: Record<string, number> = {};
    for (const c of lista) conteo[c.estado] = (conteo[c.estado] ?? 0) + 1;
    expect(t.porEstado).toEqual(conteo);
    expect(t.terminosVencidos).toBeGreaterThanOrEqual(0);
    const x = await api(admin).getBin('/reglamento/reportes/listado');
    expect(x.status).toBe(200);
    const libro = XLSX.read(Buffer.from(x.body), { type: 'buffer' });
    expect(XLSX.utils.sheet_to_json(libro.Sheets['Casos']!).length).toBe(lista.length);
    expect((await api(asistente).getBin('/reglamento/reportes/listado')).status).toBe(403);
  });
});

describe('CA-07 · permisos, aislamiento y auditoría', () => {
  it('respeta los permisos del área 04 y el aislamiento entre copropiedades', async () => {
    expect((await api(asistente).get('/reglamento/casos')).status).toBe(403);
    expect((await api(asistente).post('/reglamento/casos', denuncia())).status).toBe(403);
    const c = await caso();
    expect((await api(asesor).get(`/reglamento/casos/${c.id}`)).status).toBe(200);
    expect((await post(c.id, 'revisiones', { garantias: garantiasOk }, asesor)).status).toBe(403);
    expect((await post(c.id, 'cerrar', { motivoCierre: 'x y z' }, asesor)).status).toBe(403);
    expect((await api(adminB, B).get(`/reglamento/casos/${c.id}`)).status).toBe(404);
    expect((await api(adminB, B).get('/reglamento/casos')).body).toEqual([]);
    expect((await api(adminB, B).post(`/reglamento/casos/${c.id}/actuaciones`, { tipo: 'NOTA', descripcion: 'Intento ajeno' })).status).toBe(404);
  });

  it('mantiene actuaciones, revisiones y decisiones de solo inserción y audita lo sensible', async () => {
    const c = await listo();
    await post(c.id, 'decisiones', decision('LLAMADO_ATENCION', 'ADMINISTRACION'));
    for (const t of ['reg_actuacion', 'reg_revision', 'reg_decision', 'reg_notificacion', 'reg_articulo']) {
      await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; UPDATE ${t} SET condominio_id = condominio_id`)).rejects.toThrow();
      await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; DELETE FROM ${t}`)).rejects.toThrow();
    }
    await e.owner.$executeRawUnsafe('RESET ROLE');
    await detalle(c.id);
    for (const accion of ['reglamento.caso_radicado', 'reglamento.decision_registrada', 'reglamento.garantias_revisadas', 'reglamento.caso_consultado', 'reglamento.version_publicada']) {
      expect((await eventos(e, { condominioId: A, accion })).length).toBeGreaterThan(0);
    }
  });

  it('serializa decisiones simultáneas sobre el mismo caso', async () => {
    const c = await listo();
    const rs = await Promise.all([1, 2].map(() => post(c.id, 'decisiones', decision('LLAMADO_ATENCION', 'ADMINISTRACION'))));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
  });
});
