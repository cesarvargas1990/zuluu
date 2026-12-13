/**
 * REQ-015 · Informes. Cubre CA-01 a CA-07: generación con totales verificados contra las fuentes, conciliación financiera y presupuesto en
 * cero, filtros operativos, borrador con período inválido, exportación PDF/Excel, publicación solo con aprobación, programación idempotente,
 * comparativo sin inventar datos, aislamiento, roles, versiones inmutables, concurrencia y auditoría. Datos ficticios.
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
let contador: S;
let operaciones: S;
let consejo: S;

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

const periodo = { inicio: enDias(-10), fin: enDias(20) };
let seq = 0;
async function informe(tipo: 'ADMINISTRATIVO' | 'FINANCIERO' | 'OPERATIVO', quien: S, extra: object = {}) {
  const r = await api(quien).post('/informes', { tipo, titulo: `Informe de prueba ${++seq}`, ...periodo, ...extra });
  if (r.status !== 201) throw new Error(`informe ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string; codigo: string; version: number; estado: string; incompleto: boolean; mensaje: string };
}
const detalle = async (id: string, s: S = admin, v?: number) => (await api(s).get(`/informes/${id}${v ? `/versiones/${v}` : ''}`)).body;
const accion = (id: string, ruta: string, d: object = {}, s: S = admin, v = 1) => api(s).post(`/informes/${id}/versiones/${v}/${ruta}`, d);
const ind = (d: { version: { contenido: { secciones: { indicadores: { clave: string; valor: unknown }[] }[] } } }, clave: string) =>
  d.version.contenido.secciones.flatMap((s) => s.indicadores).find((i) => i.clave === clave);
/** Lleva un informe a «aprobado» (autor ≠ revisor). */
async function aprobado(tipo: 'ADMINISTRATIVO' | 'FINANCIERO' | 'OPERATIVO', autor: S, revisor: S, extra: object = {}) {
  const inf = await informe(tipo, autor, extra);
  expect((await accion(inf.id, 'revision', {}, autor)).status).toBe(201);
  expect((await accion(inf.id, 'aprobar', {}, revisor)).status).toBe(201);
  return inf;
}

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADOR' | 'ASISTENTE' | 'CONTADOR' | 'OPERACIONES' | 'CONSEJO'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id, email: u.email };
  };
  admin = await mk('in-admin', A, 'ADMINISTRADOR');
  adminB = await mk('in-adminb', B, 'ADMINISTRADOR');
  asistente = await mk('in-asistente', A, 'ASISTENTE');
  contador = await mk('in-contador', A, 'CONTADOR');
  operaciones = await mk('in-operaciones', A, 'OPERACIONES');
  consejo = await mk('in-consejo', A, 'CONSEJO');
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.informeExportacion.deleteMany({ where: enC });
  await e.owner.informeRevision.deleteMany({ where: enC });
  await e.owner.informeEvento.deleteMany({ where: enC });
  await e.owner.informeVersion.deleteMany({ where: enC });
  await e.owner.informe.deleteMany({ where: enC });
  await e.owner.informeProgramacion.deleteMany({ where: enC });
  await e.owner.mantAlerta.deleteMany({ where: enC });
  await e.owner.mantEvento.deleteMany({ where: enC });
  await e.owner.mantOrden.deleteMany({ where: enC });
  await e.owner.mantActivo.deleteMany({ where: enC });
  await e.owner.tareaAlerta.deleteMany({ where: enC });
  await e.owner.tareaEvento.deleteMany({ where: enC });
  await e.owner.tarea.deleteMany({ where: enC });
  await e.owner.gastoMovimiento.deleteMany({ where: enC });
  await e.owner.presupuestoRubro.deleteMany({ where: enC });
  await e.owner.presupuesto.deleteMany({ where: enC });
  await e.owner.recaudo.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('REQ-015 · informes administrativos y operativos (CA-01, CA-03)', () => {
  it('el informe administrativo coincide con los registros de origen y declara las fuentes', async () => {
    for (let i = 0; i < 3; i += 1) {
      const t = await api(admin).post('/tareas', { titulo: `Tarea informe ${i}`, categoria: 'ADMINISTRATIVA', prioridad: 'MEDIA', responsableId: operaciones.id, vencimiento: enDias(5 + i) });
      expect(t.status).toBe(201);
    }
    const inf = await informe('ADMINISTRATIVO', asistente, { secciones: ['tareas', 'documentos', 'pqrs'] });
    expect(inf).toMatchObject({ mensaje: 'Informe generado', version: 1, estado: 'BORRADOR' });
    expect(inf.codigo).toMatch(/^INF-\d{4}$/);
    const d = await detalle(inf.id);
    const enBd = await e.owner.tarea.count({ where: { condominioId: A, vencimientoOriginal: { gte: new Date(`${periodo.inicio}T00:00:00Z`), lte: new Date(`${periodo.fin}T23:59:59Z`) }, estado: { not: 'CANCELADA' } } });
    expect(ind(d, 'tareas_con_vencimiento')?.valor).toBe(enBd);
    expect(enBd).toBeGreaterThanOrEqual(3);
    expect(ind(d, 'doc_expedientes')?.valor).toBe(await e.owner.expedienteDigital.count({ where: { condominioId: A, createdAt: { gte: new Date(`${periodo.inicio}T12:00:00Z`), lte: new Date(`${periodo.fin}T12:00:00Z`) } } }));
    const fuentes = d.version.contenido.fuentes as { modulo: string; estado: string; consultadoEn: string }[];
    expect(fuentes.map((f) => f.modulo)).toEqual(expect.arrayContaining(['Tareas (REQ-012)', 'Documentos (REQ-006)', 'PQRS (REQ-009)']));
    expect(fuentes.find((f) => f.modulo.startsWith('PQRS'))?.estado).toBe('SIN_DATOS');
    expect(fuentes.every((f) => !!f.consultadoEn)).toBe(true);
  });

  it('el informe operativo filtra por activo y responsable y calcula el cumplimiento sin inventar', async () => {
    const act = (await api(admin).post('/mantenimiento/activos', { codigo: 'INF-A1', nombre: 'Ascensor', categoria: 'EQUIPO' })).body.id as string;
    const act2 = (await api(admin).post('/mantenimiento/activos', { codigo: 'INF-A2', nombre: 'Portón', categoria: 'EQUIPO' })).body.id as string;
    const orden = (activoId: string, responsableId: string) => api(admin).post('/mantenimiento/ordenes', { activoId, tipo: 'PREVENTIVO', prioridad: 'MEDIA', titulo: 'Revisión', responsableId, plazo: enDias(8), checklist: [] });
    expect((await orden(act, operaciones.id)).status).toBe(201);
    expect((await orden(act, contador.id)).status).toBe(201);
    expect((await orden(act2, operaciones.id)).status).toBe(201);
    const todos = await detalle((await informe('OPERATIVO', operaciones, { secciones: ['mantenimiento'] })).id);
    expect(Number(ind(todos, 'man_ordenes')?.valor)).toBeGreaterThanOrEqual(3);
    const f = await detalle((await informe('OPERATIVO', operaciones, { secciones: ['mantenimiento'], filtros: { activoId: act, responsableId: operaciones.id } })).id);
    expect(ind(f, 'man_ordenes')?.valor).toBe(1);
    expect(ind(f, 'man_cumplimiento')?.valor).toBe(0);
    const sinOrdenes = await detalle((await informe('OPERATIVO', operaciones, { secciones: ['mantenimiento'], inicio: '2020-01-01', fin: '2020-01-31' })).id);
    expect(ind(sinOrdenes, 'man_cumplimiento')?.valor).toBeNull();
    expect(sinOrdenes.version.contenido.fuentes[0].estado).toBe('SIN_DATOS');
  });
});

describe('REQ-015 · informe financiero (CA-02)', () => {
  it('concilia ingresos con los recaudos verificados y no confunde recaudo con causación', async () => {
    const mk = (n: number, valor: string, estado: 'VERIFICADO' | 'PENDIENTE') => e.owner.recaudo.create({ data: { condominioId: A, numero: 9000 + n, fechaPago: new Date(`${enDias(2)}T12:00:00Z`), valor, medio: 'TRANSFERENCIA', estado, origen: 'MANUAL', creadoPor: admin.id } });
    await mk(1, '580000', 'VERIFICADO');
    await mk(2, '420000.50', 'VERIFICADO');
    await mk(3, '999999', 'PENDIENTE');
    const d = await detalle((await informe('FINANCIERO', contador, { secciones: ['ingresos', 'cartera'] })).id, contador);
    expect(ind(d, 'ing_recaudado')?.valor).toBe('1000000.50');
    expect(ind(d, 'ing_pagos')?.valor).toBe(2);
    expect(ind(d, 'ing_causado')?.valor).toBe('0.00');
  });

  it('con presupuesto en cero la ejecución «no aplica» (null), nunca cero', async () => {
    const anio = Number(hoy().slice(0, 4));
    const p = await e.owner.presupuesto.create({ data: { condominioId: A, vigencia: anio, nombre: 'Presupuesto prueba', estado: 'APROBADO', aprobadoPor: admin.id, aprobadoEn: new Date(), creadoPor: admin.id } });
    await e.owner.presupuestoRubro.create({ data: { condominioId: A, presupuestoId: p.id, codigo: 'R1', nombre: 'Rubro en cero', inicial: '0', creadoPor: admin.id } });
    const d = await detalle((await informe('FINANCIERO', contador, { secciones: ['presupuesto', 'gastos'], inicio: `${anio}-01-01`, fin: `${anio}-12-31` })).id, contador);
    const ejec = ind(d, 'pre_ejecucion') as { valor: unknown; nota?: string };
    expect(ejec.valor).toBeNull();
    expect(ejec.nota).toContain('No aplica');
    expect(ind(d, 'pre_vigente')?.valor).toBe('0.00');
  });

  it('el financiero exige permiso del área 02: la operaria no lo genera ni lo ve', async () => {
    expect((await api(operaciones).post('/informes', { tipo: 'FINANCIERO', titulo: 'No debería', ...periodo })).status).toBe(403);
    const inf = await informe('FINANCIERO', contador, { secciones: ['ingresos'] });
    expect((await api(operaciones).get(`/informes/${inf.id}`)).status).toBe(404);
    const lista = (await api(operaciones).get('/informes')).body as { id: string }[];
    expect(lista.some((i) => i.id === inf.id)).toBe(false);
  });
});

describe('REQ-015 · borrador, revisión y publicación (CA-04, CA-05)', () => {
  it('rechaza períodos inválidos y secciones ajenas; guarda el borrador con observaciones', async () => {
    const mal = await api(admin).post('/informes', { tipo: 'ADMINISTRATIVO', titulo: 'Malo', inicio: enDias(5), fin: enDias(1) });
    expect(mal.status).toBe(409);
    expect(JSON.stringify(mal.body)).toContain('Período inválido');
    expect((await api(admin).post('/informes', { tipo: 'ADMINISTRATIVO', titulo: 'Malo', inicio: '2026-13-01', fin: '2026-12-31' })).status).toBe(400);
    expect((await api(admin).post('/informes', { tipo: 'ADMINISTRATIVO', titulo: 'Malo', ...periodo, corte: enDias(-20) })).status).toBe(409);
    expect((await api(admin).post('/informes', { tipo: 'ADMINISTRATIVO', titulo: 'Malo', ...periodo, secciones: ['cartera'] })).status).toBe(409);
    const inf = await informe('ADMINISTRATIVO', asistente, { observaciones: 'Observación inicial' });
    expect((await accion(inf.id, 'editar', { observaciones: 'Observación ajustada', secciones: ['tareas'] }, asistente)).status).toBe(201);
    const d = await detalle(inf.id);
    expect(d.version).toMatchObject({ observaciones: 'Observación ajustada', secciones: ['tareas'], estado: 'BORRADOR' });
  });

  it('no publica sin aprobación; devolver exige motivo; el autor no aprueba su propio informe', async () => {
    const inf = await informe('ADMINISTRATIVO', asistente);
    const sin = await accion(inf.id, 'publicar', {}, admin);
    expect(sin.status).toBe(409);
    expect(JSON.stringify(sin.body)).toContain('Aprobación requerida');
    await accion(inf.id, 'revision', {}, asistente);
    expect((await detalle(inf.id)).version.estado).toBe('EN_REVISION');
    const propio = await accion(inf.id, 'aprobar', {}, asistente);
    expect(propio.status).toBe(403);
    expect((await accion(inf.id, 'devolver', {}, admin)).status).toBe(400);
    const dev = await accion(inf.id, 'devolver', { motivo: 'Falta el comparativo' }, admin);
    expect(dev.status).toBe(201);
    expect((await detalle(inf.id)).version.estado).toBe('BORRADOR');
    await accion(inf.id, 'revision', {}, asistente);
    expect((await accion(inf.id, 'aprobar', {}, admin)).status).toBe(201);
    const rev = (await detalle(inf.id)).revisiones as { decision: string; motivo: string | null }[];
    expect(rev.map((r) => r.decision)).toEqual(['ENVIADO', 'DEVUELTO', 'ENVIADO', 'APROBADO']);
    expect(rev[1]?.motivo).toBe('Falta el comparativo');
  });

  it('publica a destinatarios autorizados; ellos leen sin permiso de área y no exportan', async () => {
    const inf = await aprobado('ADMINISTRATIVO', asistente, admin);
    expect((await accion(inf.id, 'publicar', { destinatarios: [consejo.id] }, asistente)).status).toBe(403);
    const antes = e.mailer.enviados.length;
    const pub = await accion(inf.id, 'publicar', { destinatarios: [consejo.id] }, admin);
    expect(pub.status).toBe(201);
    expect(pub.body).toMatchObject({ estado: 'PUBLICADO', mensaje: 'Informe publicado', notificados: 1 });
    expect(e.mailer.enviados.slice(antes).some((m) => m.para === consejo.email && m.asunto.includes(inf.codigo))).toBe(true);
    expect((await api(consejo).get(`/informes/${inf.id}`)).status).toBe(200);
    expect(((await api(consejo).get('/informes')).body as { id: string }[]).some((i) => i.id === inf.id)).toBe(true);
    const x = await api(consejo).getBin(`/informes/${inf.id}/versiones/1/exportar?formato=pdf`);
    expect(x.status).toBe(403);
    expect(Buffer.from(x.body as Buffer).toString()).toContain('No tiene permiso para exportar');
    const ajeno = await aprobado('ADMINISTRATIVO', asistente, admin);
    await accion(ajeno.id, 'publicar', { destinatarios: [operaciones.id] }, admin);
    expect((await api(consejo).get(`/informes/${ajeno.id}`)).status).toBe(404);
  });

  it('exporta PDF y Excel con la fecha de corte y deja la exportación registrada', async () => {
    const inf = await informe('ADMINISTRATIVO', asistente, { secciones: ['tareas', 'pqrs'] });
    const pdf = await api(admin).getBin(`/informes/${inf.id}/versiones/1/exportar?formato=pdf`);
    expect(pdf.status).toBe(200);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    const xls = await api(admin).getBin(`/informes/${inf.id}/versiones/1/exportar?formato=xlsx`);
    expect(xls.status).toBe(200);
    const libro = XLSX.read(xls.body as Buffer);
    expect(libro.SheetNames).toEqual(expect.arrayContaining(['Indicadores', 'Fuentes']));
    const celdas = XLSX.utils.sheet_to_json<string[]>(libro.Sheets['Indicadores']!, { header: 1 }).flat().join('|');
    expect(celdas).toContain(`Fecha de corte: ${periodo.fin}`);
    expect(celdas).toContain('borrador');
    expect((await api(asistente).getBin(`/informes/${inf.id}/versiones/1/exportar?formato=pdf`)).status).toBe(403);
    expect((await detalle(inf.id)).exportaciones).toHaveLength(2);
    expect((await eventos(e, { condominioId: A, accion: 'informe.exportado' })).length).toBeGreaterThanOrEqual(2);
  });

  it('la programación genera un informe por período y no duplica al repetir', async () => {
    const inicioMes = `${enDias(0).slice(0, 8)}01`;
    const p = await api(admin).post('/informes/programaciones', { titulo: 'Informe mensual de tareas', tipo: 'ADMINISTRATIVO', secciones: ['tareas'], frecuencia: 'MENSUAL', proxima: inicioMes, destinatarios: [consejo.id] });
    expect(p.status).toBe(201);
    const r1 = await api(admin).post('/informes/programaciones/ejecutar');
    expect(r1.body.generados).toBeGreaterThanOrEqual(1);
    const r2 = await api(admin).post('/informes/programaciones/ejecutar');
    expect(r2.body.generados).toBe(0);
    const hijos = await e.owner.informe.findMany({ where: { programacionId: p.body.id } });
    expect(hijos).toHaveLength(r1.body.generados);
    const v = await e.owner.informeVersion.findFirstOrThrow({ where: { informeId: hijos[0]!.id } });
    expect(v).toMatchObject({ estado: 'BORRADOR', destinatarios: [consejo.id] });
    expect((await api(asistente).post('/informes/programaciones/ejecutar')).status).toBe(403);
    const prog = (await api(admin).get('/informes/programaciones')).body as { id: string; proxima: string }[];
    expect(prog.find((x) => x.id === p.body.id)!.proxima > inicioMes).toBe(true);
  });
});

describe('REQ-015 · comparativos y datos faltantes (CA-06)', () => {
  it('compara con el período equivalente y no inventa variación sin base', async () => {
    const mes = hoy().slice(0, 7);
    const [a, m] = mes.split('-').map(Number) as [number, number];
    const ini = `${mes}-01`;
    const fin = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
    const prev = new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 10);
    for (let i = 0; i < 2; i += 1) await e.owner.recaudo.create({ data: { condominioId: B, numero: 100 + i, fechaPago: new Date(`${ini}T12:00:00Z`), valor: '500000', medio: 'EFECTIVO', estado: 'VERIFICADO', origen: 'MANUAL', creadoPor: adminB.id } });
    await e.owner.recaudo.create({ data: { condominioId: B, numero: 200, fechaPago: new Date(`${prev}T12:00:00Z`), valor: '500000', medio: 'EFECTIVO', estado: 'VERIFICADO', origen: 'MANUAL', creadoPor: adminB.id } });
    const r = await api(adminB, B).post('/informes', { tipo: 'FINANCIERO', titulo: 'Comparativo', inicio: ini, fin, secciones: ['ingresos', 'gastos'] });
    expect(r.status).toBe(201);
    const d = (await api(adminB, B).get(`/informes/${r.body.id}`)).body;
    expect(ind(d, 'ing_recaudado')?.valor).toBe('1000000.00');
    expect(d.version.contenido.comparativo.indicadores.ing_recaudado).toEqual({ anterior: '500000.00', variacion: 100 });
    expect(d.version.contenido.comparativo.indicadores.gas_ejecutado.variacion).toBeNull();
    expect(d.version.contenido.incompleto).toBe(true);
    expect((d.version.contenido.fuentes as { modulo: string; estado: string }[]).find((f) => f.modulo.startsWith('Gastos'))?.estado).toBe('SIN_DATOS');
  });

  it('la vista previa consulta sin guardar nada', async () => {
    const antes = await e.owner.informe.count({ where: { condominioId: A } });
    const r = await api(admin).post('/informes/previa', { tipo: 'ADMINISTRATIVO', ...periodo, secciones: ['tareas'] });
    expect(r.status).toBe(201);
    expect(r.body.secciones[0].clave).toBe('tareas');
    expect(await e.owner.informe.count({ where: { condominioId: A } })).toBe(antes);
  });
});

describe('REQ-015 · seguridad, versiones y auditoría (CA-07)', () => {
  it('una versión publicada es inmutable: se corrige con una versión nueva y la anterior queda archivada', async () => {
    const inf = await aprobado('ADMINISTRATIVO', asistente, admin, { observaciones: 'Original' });
    await accion(inf.id, 'publicar', { destinatarios: [consejo.id] }, admin);
    const e1 = await accion(inf.id, 'editar', { observaciones: 'Cambio' }, admin);
    expect(e1.status).toBe(409);
    await expect(e.owner.$executeRawUnsafe(`UPDATE informe_version SET observaciones = 'x' WHERE informe_id = '${inf.id}'`)).rejects.toThrow(/inmutable/);
    await expect(e.owner.$executeRawUnsafe(`UPDATE informe_version SET contenido = '{}'::jsonb WHERE informe_id = '${inf.id}'`)).rejects.toThrow(/inmutable/);
    const n = await api(asistente).post(`/informes/${inf.id}/nueva-version`);
    expect(n.status).toBe(201);
    expect(n.body).toMatchObject({ version: 2, estado: 'BORRADOR' });
    expect((await api(asistente).post(`/informes/${inf.id}/nueva-version`)).status).toBe(409);
    expect((await detalle(inf.id, admin, 1)).version.observaciones).toBe('Original');
    await accion(inf.id, 'revision', {}, asistente, 2);
    await accion(inf.id, 'aprobar', {}, admin, 2);
    await accion(inf.id, 'publicar', {}, admin, 2);
    const vs = (await detalle(inf.id)).versiones as { numero: number; estado: string }[];
    expect(vs.map((v) => `${v.numero}:${v.estado}`)).toEqual(['1:ARCHIVADO', '2:PUBLICADO']);
    expect((await detalle(inf.id, consejo)).version.numero).toBe(2);
  });

  it('dos aprobaciones simultáneas: una prospera y la otra recibe conflicto', async () => {
    const inf = await informe('ADMINISTRATIVO', asistente);
    await accion(inf.id, 'revision', {}, asistente);
    const rs = await Promise.all([accion(inf.id, 'aprobar', {}, admin), accion(inf.id, 'aprobar', {}, admin)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await e.owner.informeRevision.count({ where: { version: { informeId: inf.id }, decision: 'APROBADO' } })).toBe(1);
  });

  it('aísla copropiedades y deja los eventos de solo inserción con auditoría', async () => {
    const inf = await informe('ADMINISTRATIVO', admin);
    expect((await api(adminB, B).get(`/informes/${inf.id}`)).status).toBe(404);
    expect((await api(adminB, B).get(`/informes/${inf.id}/versiones/1/exportar?formato=pdf`)).status).toBe(404);
    expect(((await api(adminB, B).get('/informes')).body as { id: string }[]).some((i) => i.id === inf.id)).toBe(false);
    for (const t of ['informe_evento', 'informe_revision', 'informe_exportacion']) {
      await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; UPDATE ${t} SET condominio_id = condominio_id`)).rejects.toThrow();
      await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; DELETE FROM ${t}`)).rejects.toThrow();
    }
    await detalle((await informe('FINANCIERO', contador, { secciones: ['ingresos'] })).id, contador);
    expect((await eventos(e, { condominioId: A, accion: 'informe.generado' })).length).toBeGreaterThan(0);
    expect((await eventos(e, { condominioId: A, accion: 'informe.consultado' })).length).toBeGreaterThan(0);
  });
});
