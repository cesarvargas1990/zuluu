/**
 * REQ-010 · Contratos de proveedores. Cubre CA-01 a CA-07: alta con validaciones, obligaciones y
 * ocurrencias, agenda y alertas idempotentes, soportes y garantías, otrosíes con versiones,
 * cierre con excepción, reportes, permisos, auditoría y aislamiento. Datos ficticios.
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
let provA: string;
let provB: string;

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

let seq = 0;
const datos = (extra: object = {}) => ({
  numero: `CT-${e.sufijo}-${++seq}`, proveedorId: provA, objeto: 'Servicio de vigilancia ficticio', valor: '48.000.000',
  fechaInicio: enDias(-30), fechaFin: enDias(335), condicionesPago: 'Mensual vencido', supervisorId: asistente.id, ...extra,
});
async function contrato(s: S = admin, extra: object = {}) {
  const r = await cliente(s, A).post('/contratos', datos(extra));
  if (r.status !== 201) throw new Error(`contrato ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string; numero: string; estado: string; mensaje: string; expedienteDigitalId: string };
}
async function firmar(c: { id: string; expedienteDigitalId: string }, condominioId = A) {
  const d = await e.owner.documentoDigital.create({ data: { condominioId, expedienteId: c.expedienteDigitalId, nombre: 'Contrato.pdf', categoria: 'Contrato firmado', creadoPor: admin.id } });
  await e.owner.versionDocumento.create({ data: { condominioId, documentoId: d.id, numero: 1, nombreArchivo: 'Contrato.pdf', mimeType: 'application/pdf', tamano: 10, sha256: 'a'.repeat(64), rutaPrivada: 'x/contrato.pdf', creadoPor: admin.id } });
}
async function vigente(extra: object = {}) {
  const c = await contrato(admin, extra);
  await firmar(c);
  const r = await cliente(admin, A).post(`/contratos/${c.id}/activar`);
  if (r.status !== 201) throw new Error(`activar ${r.status}: ${JSON.stringify(r.body)}`);
  return c;
}
const detalle = (s: S, id: string, c = A) => cliente(s, c).get(`/contratos/${id}`);

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADORA' | 'ASISTENTE' | 'CONTADORA' | 'OPERACIONES'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id, email: u.email };
  };
  admin = await mk('ct-admin', A, 'ADMINISTRADORA');
  adminB = await mk('ct-adminb', B, 'ADMINISTRADORA');
  asistente = await mk('ct-asistente', A, 'ASISTENTE');
  contadora = await mk('ct-contadora', A, 'CONTADORA');
  operaciones = await mk('ct-operaciones', A, 'OPERACIONES');
  provA = (await cliente(admin, A).post('/contratos/proveedores', { nombre: 'Seguridad Demo SAS', nit: `900${e.sufijo}-1`, correo: 'proveedor@demo.test' })).body.id;
  provB = (await cliente(adminB, B).post('/contratos/proveedores', { nombre: 'Proveedor B', nit: `900${e.sufijo}-1` })).body.id;
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.contratoAlerta.deleteMany({ where: enC });
  await e.owner.contratoNovedad.deleteMany({ where: enC });
  await e.owner.contratoGarantia.deleteMany({ where: enC });
  await e.owner.contratoOcurrencia.deleteMany({ where: enC });
  await e.owner.contratoObligacion.deleteMany({ where: enC });
  await e.owner.contratoVersion.deleteMany({ where: enC });
  await e.owner.contrato.deleteMany({ where: enC });
  await e.owner.proveedor.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('REQ-010 · proveedores y registro (CA-01)', () => {
  it('registra el contrato en borrador con versión 1, valor exacto y expediente digital del área 03', async () => {
    const c = await contrato(admin, { valor: '48.000.000,50' });
    expect(c.mensaje).toBe('Contrato registrado');
    expect(c.estado).toBe('BORRADOR');
    const fila = await e.owner.contrato.findFirstOrThrow({ where: { id: c.id }, include: { versiones: true } });
    expect(fila.valor.toString()).toBe('48000000.5');
    expect(fila.versiones).toHaveLength(0); // la versión 1 se congela al activar
    expect(fila.anticipaciones).toEqual([60, 30, 15, 7]);
    const digital = await e.owner.expedienteDigital.findFirstOrThrow({ where: { id: c.expedienteDigitalId } });
    expect(digital).toMatchObject({ area: '03', condominioId: A, codigo: c.numero });
    const d = (await detalle(admin, c.id)).body;
    expect(d).toMatchObject({ numero: c.numero, estado: 'BORRADOR', estadoEfectivo: 'BORRADOR', version: 1 });
    expect(d.proveedor.nombre).toBe('Seguridad Demo SAS');
  });

  it('rechaza fechas incoherentes, valores inválidos, duplicados y proveedores ajenos o inactivos', async () => {
    const mala = await cliente(admin, A).post('/contratos', datos({ fechaInicio: enDias(10), fechaFin: enDias(5) }));
    expect(mala.status).toBe(400);
    expect(JSON.stringify(mala.body)).toContain('La fecha final debe ser posterior a la inicial');
    expect((await cliente(admin, A).post('/contratos', datos({ fechaPreaviso: enDias(400) }))).status).toBe(400);
    expect((await cliente(admin, A).post('/contratos', datos({ valor: '0' }))).status).toBe(400);
    expect((await cliente(admin, A).post('/contratos', datos({ valor: 'abc' }))).status).toBe(400);
    const ok = await contrato();
    expect((await cliente(admin, A).post('/contratos', datos({ numero: ok.numero }))).status).toBe(409);
    expect((await cliente(admin, A).post('/contratos', datos({ proveedorId: provB }))).status).toBe(404);
    const inactivo = (await cliente(admin, A).post('/contratos/proveedores', { nombre: 'Inactivo', nit: `800${e.sufijo}-2` })).body.id;
    await cliente(admin, A).patch(`/contratos/proveedores/${inactivo}`, { activo: false });
    expect((await cliente(admin, A).post('/contratos', datos({ proveedorId: inactivo }))).status).toBe(409);
  });

  it('el NIT de proveedor es único por copropiedad, pero repetible entre copropiedades', async () => {
    expect((await cliente(admin, A).post('/contratos/proveedores', { nombre: 'Dup', nit: `900${e.sufijo}-1` })).status).toBe(409);
    expect(provB).toBeTruthy();
  });

  it('permisos: la contadora consulta pero no crea; operaciones no entra', async () => {
    expect((await cliente(contadora, A).get('/contratos')).status).toBe(200);
    expect((await cliente(contadora, A).post('/contratos', datos())).status).toBe(403);
    expect((await cliente(operaciones, A).get('/contratos')).status).toBe(403);
    expect((await cliente(asistente, A).post('/contratos', datos())).status).toBe(201);
  });

  it('solo se edita el borrador', async () => {
    const c = await contrato();
    expect((await cliente(admin, A).patch(`/contratos/${c.id}`, { objeto: 'Objeto corregido' })).status).toBe(200);
    expect((await cliente(admin, A).patch(`/contratos/${c.id}`, { fechaFin: enDias(-100) })).status).toBe(400);
    const v = await vigente();
    expect((await cliente(admin, A).patch(`/contratos/${v.id}`, { objeto: 'Cambio directo' })).status).toBe(409);
  });
});

describe('REQ-010 · activación y estados (RN-01, RN-02)', () => {
  it('activar exige contrato firmado y, con él, deja el contrato vigente', async () => {
    const c = await contrato();
    const sin = await cliente(admin, A).post(`/contratos/${c.id}/activar`);
    expect(sin.status).toBe(409);
    expect(JSON.stringify(sin.body)).toContain('Adjunte contrato firmado');
    expect((await cliente(asistente, A).post(`/contratos/${c.id}/activar`)).status).toBe(403);
    await firmar(c);
    expect((await cliente(admin, A).post(`/contratos/${c.id}/activar`)).status).toBe(201);
    expect((await detalle(admin, c.id)).body.estado).toBe('VIGENTE');
    expect((await cliente(admin, A).post(`/contratos/${c.id}/activar`)).status).toBe(409);
    expect((await eventos(e, { accion: 'contrato.activado', condominioId: A })).length).toBeGreaterThan(0);
  });

  it('suspende y reanuda con motivo; un contrato vigente con fecha pasada se ve vencido', async () => {
    const c = await vigente();
    expect((await cliente(asistente, A).post(`/contratos/${c.id}/estado`, { estado: 'SUSPENDIDO', motivo: 'Revisión' })).status).toBe(201);
    expect((await detalle(admin, c.id)).body.estado).toBe('SUSPENDIDO');
    expect((await cliente(asistente, A).post(`/contratos/${c.id}/estado`, { estado: 'TERMINADO', motivo: 'No aplica aquí' })).status).toBe(400);
    expect((await cliente(asistente, A).post(`/contratos/${c.id}/estado`, { estado: 'VIGENTE', motivo: 'Reanuda' })).status).toBe(201);
    const pasado = await vigente({ fechaInicio: enDias(-100), fechaFin: enDias(-2) });
    expect((await detalle(admin, pasado.id)).body).toMatchObject({ estado: 'VIGENTE', estadoEfectivo: 'VENCIDO' });
  });
});

describe('REQ-010 · obligaciones y ocurrencias (CA-02)', () => {
  it('genera una ocurrencia por fecha, no duplica al regenerar y separa evidencia de aprobación', async () => {
    const c = await vigente({ fechaInicio: enDias(0), fechaFin: enDias(80) });
    const r = await cliente(admin, A).post(`/contratos/${c.id}/obligaciones`, { parte: 'PROVEEDOR', descripcion: 'Informe mensual', frecuencia: 'MENSUAL', fechaInicio: enDias(5) });
    expect(r.status).toBe(201);
    expect(r.body.ocurrencias).toBe(3);
    expect((await cliente(admin, A).post(`/contratos/${c.id}/obligaciones/regenerar`)).body.nuevas).toBe(0);
    expect(await e.owner.contratoOcurrencia.count({ where: { condominioId: A, obligacionId: r.body.id } })).toBe(3);
    const oc = (await detalle(admin, c.id)).body.obligaciones[0].ocurrencias[0] as { id: string; estado: string };
    expect(oc.estado).toBe('PENDIENTE');

    expect((await cliente(asistente, A).post(`/contratos/ocurrencias/${oc.id}/aprobar`)).status).toBe(403);
    expect((await cliente(admin, A).post(`/contratos/ocurrencias/${oc.id}/aprobar`)).status).toBe(409); // sin evidencia
    expect((await cliente(asistente, A).post(`/contratos/ocurrencias/${oc.id}/evidencia`, {})).status).toBe(400);
    expect((await cliente(asistente, A).post(`/contratos/ocurrencias/${oc.id}/evidencia`, { evidencia: 'Informe de enero recibido por correo' })).status).toBe(201);
    expect((await cliente(admin, A).post(`/contratos/ocurrencias/${oc.id}/aprobar`)).status).toBe(201);
    const fila = await e.owner.contratoOcurrencia.findFirstOrThrow({ where: { id: oc.id } });
    expect(fila).toMatchObject({ estado: 'CUMPLIDA', aprobadoPor: admin.id, evidenciadaPor: asistente.id });
    expect((await cliente(admin, A).post(`/contratos/ocurrencias/${oc.id}/aprobar`)).status).toBe(409);
    expect((await eventos(e, { accion: 'contrato.cumplimiento_aprobado', condominioId: A })).length).toBeGreaterThan(0);
  });

  it('las obligaciones puntuales generan una sola ocurrencia y exigen contrato no cerrado', async () => {
    const c = await vigente();
    const r = await cliente(admin, A).post(`/contratos/${c.id}/obligaciones`, { parte: 'COPROPIEDAD', descripcion: 'Pagar anticipo', frecuencia: 'UNICA', fechaInicio: enDias(10) });
    expect(r.body.ocurrencias).toBe(1);
    expect((await cliente(admin, A).post(`/contratos/${c.id}/obligaciones`, { parte: 'OTRA', descripcion: 'x', frecuencia: 'UNICA', fechaInicio: enDias(1) })).status).toBe(400);
  });
});

describe('REQ-010 · garantías, agenda y alertas (CA-03, CA-04)', () => {
  it('las garantías tienen vigencia propia y aparecen en la agenda', async () => {
    const c = await vigente();
    expect((await cliente(admin, A).post(`/contratos/${c.id}/garantias`, { tipo: 'POLIZA', numero: 'POL-1', entidad: 'Aseguradora Demo', fechaInicio: enDias(-300), fechaFin: enDias(-1) })).status).toBe(201);
    expect((await cliente(admin, A).post(`/contratos/${c.id}/garantias`, { tipo: 'POLIZA', numero: 'POL-2', fechaInicio: enDias(0), fechaFin: enDias(-5) })).status).toBe(400);
    const g = await cliente(admin, A).post(`/contratos/${c.id}/garantias`, { tipo: 'GARANTIA', numero: 'GAR-1', fechaInicio: enDias(-10), fechaFin: enDias(10) });
    const agenda = (await cliente(admin, A).get('/contratos/agenda')).body as { tipo: string; contratoId: string; vencimiento: string; referenciaId: string }[];
    const propias = agenda.filter((x) => x.contratoId === c.id);
    expect(propias.find((x) => x.tipo === 'GARANTIA' && x.vencimiento === 'VENCIDO')).toBeTruthy();
    expect(propias.find((x) => x.referenciaId === g.body.id)?.vencimiento).toBe('PROXIMO');
    expect((await cliente(asistente, A).post(`/contratos/garantias/${g.body.id}/revisar`)).status).toBe(201);
  });

  it('la agenda distingue vencidos y próximos e ignora lo lejano', async () => {
    const proximo = await vigente({ fechaFin: enDias(20) });
    const lejano = await vigente({ fechaFin: enDias(300) });
    const vencido = await vigente({ fechaInicio: enDias(-50), fechaFin: enDias(-3) });
    const agenda = (await cliente(admin, A).get('/contratos/agenda')).body as { tipo: string; contratoId: string; vencimiento: string }[];
    const de = (id: string) => agenda.find((x) => x.contratoId === id && x.tipo === 'VENCIMIENTO_CONTRATO');
    expect(de(proximo.id)?.vencimiento).toBe('PROXIMO');
    expect(de(vencido.id)?.vencimiento).toBe('VENCIDO');
    expect(de(lejano.id)).toBeUndefined();
  });

  it('procesar alertas no duplica, registra el resultado y reintenta las fallidas sin renovar el contrato', async () => {
    const c = await vigente({ fechaFin: enDias(20), fechaInicio: enDias(-30) });
    e.mailer.fallar = true;
    const falla = await cliente(admin, A).post('/contratos/alertas/procesar');
    e.mailer.fallar = false;
    expect(falla.status).toBe(201);
    expect(falla.body.fallidas).toBeGreaterThan(0);
    let alertas = await e.owner.contratoAlerta.findMany({ where: { condominioId: A, contratoId: c.id } });
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({ tipo: 'VENCIMIENTO_CONTRATO', diasAntes: 30, estado: 'FALLIDA', destinatarioId: asistente.id });
    const antes = e.mailer.enviados.length;
    const ok = await cliente(admin, A).post('/contratos/alertas/procesar');
    expect(ok.body.enviadas).toBeGreaterThan(0);
    await cliente(admin, A).post('/contratos/alertas/procesar');
    alertas = await e.owner.contratoAlerta.findMany({ where: { condominioId: A, contratoId: c.id } });
    expect(alertas).toHaveLength(1);
    expect(alertas[0]!.estado).toBe('ENVIADA');
    expect(e.mailer.enviados.slice(antes).filter((m) => m.para === asistente.email && m.asunto.includes(c.numero))).toHaveLength(1);
    const fila = await e.owner.contrato.findFirstOrThrow({ where: { id: c.id } });
    expect(fila.estado).toBe('VIGENTE');
    expect(fila.fechaFin.toISOString().slice(0, 10)).toBe(enDias(20));
    expect((await cliente(asistente, A).post('/contratos/alertas/procesar')).status).toBe(403);
    expect((await eventos(e, { accion: 'contrato.alerta_fallida', condominioId: A })).length).toBeGreaterThan(0);
  });
});

describe('REQ-010 · novedades, otrosíes y cierre (CA-05)', () => {
  it('un otrosí aprobado crea la versión 2, extiende la vigencia y conserva la versión 1', async () => {
    const c = await vigente();
    const nuevaFin = enDias(500);
    const n = await cliente(asistente, A).post(`/contratos/${c.id}/novedades`, { tipo: 'OTROSI', motivo: 'Prórroga acordada', cambios: { fechaFin: nuevaFin, valor: '60.000.000' } });
    expect(n.status).toBe(201);
    expect((await detalle(admin, c.id)).body.version).toBe(1);
    expect((await cliente(asistente, A).post(`/contratos/novedades/${n.body.id}/aprobar`)).status).toBe(403);
    expect((await cliente(admin, A).post(`/contratos/novedades/${n.body.id}/aprobar`)).status).toBe(201);
    const d = (await detalle(admin, c.id)).body;
    expect(d.version).toBe(2);
    expect(d.fechaFin).toBe(nuevaFin);
    expect(d.versiones.map((v: { version: number }) => v.version)).toEqual([1, 2]);
    expect(d.versiones[0]).toMatchObject({ valor: '48000000', fechaFin: enDias(335) });
    expect(d.versiones[1]).toMatchObject({ valor: '60000000', fechaFin: nuevaFin });
    expect((await cliente(admin, A).post(`/contratos/novedades/${n.body.id}/aprobar`)).status).toBe(409);
    expect((await cliente(asistente, A).post(`/contratos/${c.id}/novedades`, { tipo: 'OTROSI', motivo: 'Sin cambios' })).status).toBe(400);
    expect((await eventos(e, { accion: 'contrato.otrosi_aprobado', condominioId: A })).length).toBeGreaterThan(0);
  });

  it('un otrosí rechazado no modifica el contrato y el otrosí aprobado regenera ocurrencias nuevas sin duplicar', async () => {
    const c = await vigente({ fechaInicio: enDias(0), fechaFin: enDias(55) });
    const ob = await cliente(admin, A).post(`/contratos/${c.id}/obligaciones`, { parte: 'PROVEEDOR', descripcion: 'Informe', frecuencia: 'MENSUAL', fechaInicio: enDias(1) });
    expect(ob.body.ocurrencias).toBe(2);
    const rech = await cliente(asistente, A).post(`/contratos/${c.id}/novedades`, { tipo: 'OTROSI', motivo: 'Prórroga', cambios: { fechaFin: enDias(200) } });
    expect((await cliente(admin, A).post(`/contratos/novedades/${rech.body.id}/rechazar`, { motivo: 'No procede' })).status).toBe(201);
    expect((await detalle(admin, c.id)).body.version).toBe(1);
    const ok = await cliente(asistente, A).post(`/contratos/${c.id}/novedades`, { tipo: 'OTROSI', motivo: 'Prórroga', cambios: { fechaFin: enDias(125) } });
    await cliente(admin, A).post(`/contratos/novedades/${ok.body.id}/aprobar`);
    const total = await e.owner.contratoOcurrencia.count({ where: { condominioId: A, obligacionId: ob.body.id } });
    expect(total).toBe(5);
    expect(new Set((await e.owner.contratoOcurrencia.findMany({ where: { obligacionId: ob.body.id } })).map((o) => o.fechaLimite.toISOString())).size).toBe(5);
  });

  it('las novedades quedan en el historial; incumplimientos no cambian el estado', async () => {
    const c = await vigente();
    expect((await cliente(asistente, A).post(`/contratos/${c.id}/novedades`, { tipo: 'INCUMPLIMIENTO', motivo: 'No entregó el informe de enero' })).status).toBe(201);
    expect((await cliente(asistente, A).post(`/contratos/${c.id}/novedades`, { tipo: 'TERMINACION', motivo: 'No manual' })).status).toBe(400);
    const d = (await detalle(admin, c.id)).body;
    expect(d.estado).toBe('VIGENTE');
    expect(d.novedades.map((n: { tipo: string }) => n.tipo)).toContain('INCUMPLIMIENTO');
  });

  it('terminar con pendientes exige excepción motivada; luego se archiva y nada se borra', async () => {
    const c = await vigente({ fechaInicio: enDias(0), fechaFin: enDias(40) });
    await cliente(admin, A).post(`/contratos/${c.id}/obligaciones`, { parte: 'PROVEEDOR', descripcion: 'Entrega final', frecuencia: 'UNICA', fechaInicio: enDias(30) });
    const terminar = (d: object, s = admin) => cliente(s, A).post(`/contratos/${c.id}/terminar`, d);
    expect((await terminar({})).status).toBe(400); // sin acta
    const pend = await terminar({ acta: 'Acta de terminación 001' });
    expect(pend.status).toBe(409);
    expect(JSON.stringify(pend.body)).toContain('Existen obligaciones pendientes');
    expect((await terminar({ acta: 'Acta de terminación 001', excepcion: 'Entrega final cancelada por mutuo acuerdo' }, asistente)).status).toBe(403);
    expect((await terminar({ acta: 'Acta de terminación 001', excepcion: 'Entrega final cancelada por mutuo acuerdo' })).status).toBe(201);
    const d = (await detalle(admin, c.id)).body;
    expect(d).toMatchObject({ estado: 'TERMINADO', actaCierre: 'Acta de terminación 001', excepcionCierre: 'Entrega final cancelada por mutuo acuerdo' });
    expect((await cliente(admin, A).post(`/contratos/${c.id}/archivar`, { motivo: 'Cierre administrativo' })).status).toBe(201);
    expect((await detalle(admin, c.id)).body.estado).toBe('ARCHIVADO');
    expect((await cliente(admin, A).post(`/contratos/${c.id}/estado`, { estado: 'VIGENTE', motivo: 'Reabrir' })).status).toBe(409);
    expect(await e.owner.contrato.count({ where: { id: c.id } })).toBe(1);
  });

  it('terminar sin pendientes no requiere excepción', async () => {
    const c = await vigente();
    expect((await cliente(admin, A).post(`/contratos/${c.id}/terminar`, { acta: 'Acta de terminación 002' })).status).toBe(201);
  });
});

describe('REQ-010 · tablero, listado y exportación (CA-06)', () => {
  it('filtra la bandeja, calcula el tablero y exporta lo mismo que se lista', async () => {
    const c = await vigente({ objeto: 'Mantenimiento de ascensores exclusivo' });
    const lista = await cliente(admin, A).get('/contratos?buscar=ascensores exclusivo');
    expect((lista.body as { id: string; valor: string }[]).map((x) => x.id)).toEqual([c.id]);
    expect((lista.body as { valor: string }[])[0]!.valor).toBe('48000000');
    const porEstado = await cliente(admin, A).get('/contratos?estado=VIGENTE');
    expect((porEstado.body as { id: string }[]).some((x) => x.id === c.id)).toBe(true);
    const t = (await cliente(admin, A).get('/contratos/tablero')).body;
    const todos = (await cliente(admin, A).get('/contratos')).body as { estadoEfectivo: string; valor: string }[];
    expect(t.total).toBe(todos.length);
    expect(t.vigentes).toBe(todos.filter((x) => x.estadoEfectivo === 'VIGENTE').length);
    const suma = todos.filter((x) => x.estadoEfectivo === 'VIGENTE').reduce((a, x) => a + Number(x.valor), 0);
    expect(Number(t.valorVigente)).toBe(suma);
    expect(t).toHaveProperty('obligacionesPendientes');
    expect(t).toHaveProperty('porVencer');
    const x = await cliente(admin, A).getBin('/contratos/reportes/listado');
    expect(x.status).toBe(200);
    const libro = XLSX.read(x.body as Buffer);
    expect(XLSX.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]!]!)).toHaveLength(todos.length);
    expect((await cliente(operaciones, A).getBin('/contratos/reportes/listado')).status).toBe(403);
    expect((await cliente(asistente, A).getBin('/contratos/reportes/listado')).status).toBe(403);
  });
});

describe('REQ-010 · aislamiento entre copropiedades (CA-07)', () => {
  it('otra copropiedad no ve ni modifica contratos, obligaciones ni proveedores', async () => {
    const c = await vigente();
    const ob = await cliente(admin, A).post(`/contratos/${c.id}/obligaciones`, { parte: 'PROVEEDOR', descripcion: 'Informe', frecuencia: 'UNICA', fechaInicio: enDias(10) });
    expect((await detalle(adminB, c.id, B)).status).toBe(404);
    expect((await detalle(adminB, c.id, A)).status).toBe(404);
    expect((await cliente(adminB, B).post(`/contratos/${c.id}/activar`)).status).toBe(404);
    expect((await cliente(adminB, B).post(`/contratos/${c.id}/obligaciones`, { parte: 'PROVEEDOR', descripcion: 'Informe ajeno', frecuencia: 'UNICA', fechaInicio: enDias(1) })).status).toBe(404);
    const oc = await e.owner.contratoOcurrencia.findFirstOrThrow({ where: { obligacionId: ob.body.id } });
    expect((await cliente(adminB, B).post(`/contratos/ocurrencias/${oc.id}/aprobar`)).status).toBe(404);
    expect(((await cliente(adminB, B).get('/contratos')).body as { id: string }[]).some((x) => x.id === c.id)).toBe(false);
    expect(((await cliente(adminB, B).get('/contratos/proveedores')).body as { id: string }[]).some((x) => x.id === provA)).toBe(false);
    expect((await cliente(adminB, B).post('/contratos', { ...datos({ numero: c.numero }), proveedorId: provB, supervisorId: adminB.id })).status).toBe(201); // mismo número, otra copropiedad
  });

  it('todo cambio relevante queda auditado', async () => {
    for (const accion of ['contrato.creado', 'contrato.obligacion_creada', 'contrato.evidencia_registrada', 'contrato.novedad_registrada', 'contrato.terminado', 'contrato.garantia_creada', 'proveedor.creado']) {
      expect((await eventos(e, { accion, condominioId: A })).length, accion).toBeGreaterThan(0);
    }
  });
});
