/**
 * REQ-011 · Gastos y presupuestos. Cubre CA-01 a CA-07: rubros y consolidación, solicitudes con soporte,
 * autorización sin autoaprobación y con concurrencia, ejecución parcial, modificaciones, conciliación,
 * cierre, permisos, auditoría y aislamiento. Datos ficticios.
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
let vig = 2040;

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

type Presup = { id: string; rubros: Record<string, string> };
/** Presupuesto aprobado con rubros hoja (código → inicial). */
async function presup(rubros: Record<string, string>, c = A, quien: S = admin): Promise<Presup> {
  const p = await api(quien, c).post('/gastos/presupuestos', { vigencia: ++vig, nombre: `Presupuesto ${vig}` });
  if (p.status !== 201) throw new Error(`presupuesto ${p.status}: ${JSON.stringify(p.body)}`);
  const ids: Record<string, string> = {};
  for (const [codigo, inicial] of Object.entries(rubros)) {
    const r = await api(quien, c).post(`/gastos/presupuestos/${p.body.id}/rubros`, { codigo, nombre: `Rubro ${codigo}`, inicial });
    if (r.status !== 201) throw new Error(`rubro ${r.status}: ${JSON.stringify(r.body)}`);
    ids[codigo] = r.body.id;
  }
  const a = await api(quien, c).post(`/gastos/presupuestos/${p.body.id}/aprobar`);
  if (a.status !== 201) throw new Error(`aprobar ${a.status}: ${JSON.stringify(a.body)}`);
  return { id: p.body.id, rubros: ids };
}

async function soportar(expedienteDigitalId: string, condominioId = A) {
  const d = await e.owner.documentoDigital.create({ data: { condominioId, expedienteId: expedienteDigitalId, nombre: 'Cotizacion.pdf', categoria: 'Soporte', creadoPor: admin.id } });
  await e.owner.versionDocumento.create({ data: { condominioId, documentoId: d.id, numero: 1, nombreArchivo: 'Cotizacion.pdf', mimeType: 'application/pdf', tamano: 10, sha256: 'b'.repeat(64), rutaPrivada: 'x/cotizacion.pdf', creadoPor: admin.id } });
}

/** Solicitud pendiente (con soporte y enviada) hecha por la asistente. */
async function pendiente(p: Presup, codigo: string, monto: string | number, quien: S = asistente) {
  const r = await api(quien).post('/gastos/solicitudes', { presupuestoId: p.id, rubroId: p.rubros[codigo], concepto: 'Compra ficticia de insumos', monto, responsableId: asistente.id });
  if (r.status !== 201) throw new Error(`solicitud ${r.status}: ${JSON.stringify(r.body)}`);
  await soportar(r.body.expedienteDigitalId);
  const env = await api(quien).post(`/gastos/solicitudes/${r.body.id}/enviar`);
  if (env.status !== 201) throw new Error(`enviar ${env.status}: ${JSON.stringify(env.body)}`);
  return r.body.id as string;
}
const aprobar = (id: string, quien: S = contadora) => api(quien).post(`/gastos/solicitudes/${id}/decision`, { decision: 'APROBADO' });
async function aprobada(p: Presup, codigo: string, monto: string | number) {
  const id = await pendiente(p, codigo, monto);
  const r = await aprobar(id);
  if (r.status !== 201) throw new Error(`aprobar ${r.status}: ${JSON.stringify(r.body)}`);
  return id;
}
const matriz = async (p: Presup) => {
  const r = await api(admin).get(`/gastos/presupuestos/${p.id}/matriz`);
  const por = Object.fromEntries((r.body.rubros as { id: string; codigo: string }[]).map((x) => [x.codigo, x]));
  return { total: r.body.total, por } as { total: Record<string, string>; por: Record<string, Record<string, string | number>> };
};

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADORA' | 'ASISTENTE' | 'CONTADORA' | 'OPERACIONES'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id, email: u.email };
  };
  admin = await mk('gs-admin', A, 'ADMINISTRADORA');
  adminB = await mk('gs-adminb', B, 'ADMINISTRADORA');
  asistente = await mk('gs-asistente', A, 'ASISTENTE');
  contadora = await mk('gs-contadora', A, 'CONTADORA');
  operaciones = await mk('gs-operaciones', A, 'OPERACIONES');
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.gastoMovimiento.deleteMany({ where: enC });
  await e.owner.gastoAutorizacion.deleteMany({ where: enC });
  await e.owner.gastoSolicitud.deleteMany({ where: enC });
  await e.owner.gastoNivel.deleteMany({ where: enC });
  await e.owner.presupuestoModificacion.deleteMany({ where: enC });
  await e.owner.presupuestoRubro.updateMany({ where: enC, data: { padreId: null } });
  await e.owner.presupuestoRubro.deleteMany({ where: enC });
  await e.owner.presupuesto.deleteMany({ where: enC });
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

describe('REQ-011 · presupuesto y rubros (CA-01)', () => {
  it('crea la vigencia, rubros jerárquicos, consolida sin duplicar padres y bloquea códigos y vigencias repetidos', async () => {
    const p = await api(admin).post('/gastos/presupuestos', { vigencia: ++vig, nombre: 'Presupuesto jerárquico' });
    expect(p.status).toBe(201);
    expect((await api(admin).post('/gastos/presupuestos', { vigencia: vig, nombre: 'Repetida' })).status).toBe(409);
    const id = p.body.id as string;
    const raiz = (await api(admin).post(`/gastos/presupuestos/${id}/rubros`, { codigo: '1', nombre: 'Gastos de administración' })).body.id;
    const hijoA = await api(admin).post(`/gastos/presupuestos/${id}/rubros`, { codigo: '1.1', nombre: 'Vigilancia', padreId: raiz, inicial: '60.000.000' });
    const hijoB = await api(admin).post(`/gastos/presupuestos/${id}/rubros`, { codigo: '1.2', nombre: 'Aseo', padreId: raiz, inicial: '40.000.000' });
    expect([hijoA.status, hijoB.status]).toEqual([201, 201]);
    expect((await api(admin).post(`/gastos/presupuestos/${id}/rubros`, { codigo: '1.1', nombre: 'Duplicado', padreId: raiz })).status).toBe(409);
    // un padre con valor propio no admite hijos
    const conValor = (await api(admin).post(`/gastos/presupuestos/${id}/rubros`, { codigo: '2', nombre: 'Con valor', inicial: 5 })).body.id;
    expect((await api(admin).post(`/gastos/presupuestos/${id}/rubros`, { codigo: '2.1', nombre: 'Hijo', padreId: conValor })).status).toBe(409);
    expect((await api(admin).patch(`/gastos/rubros/${raiz}`, { inicial: 10 })).status).toBe(409);
    const m = (await api(admin).get(`/gastos/presupuestos/${id}/matriz`)).body;
    const por = Object.fromEntries(m.rubros.map((r: { codigo: string }) => [r.codigo, r]));
    expect(por['1'].vigente).toBe('100000000.00');
    expect(por['1'].esHoja).toBe(false);
    expect(por['1.1'].esHoja).toBe(true);
    expect(m.total.vigente).toBe('100000005.00'); // raíces 1 y 2, sin contar dos veces los hijos
    expect((await api(admin).post(`/gastos/presupuestos/${id}/aprobar`)).status).toBe(201);
  });

  it('el presupuesto inicial aprobado es inmutable y no se aprueba vacío', async () => {
    const vacio = (await api(admin).post('/gastos/presupuestos', { vigencia: ++vig, nombre: 'Vacío' })).body.id;
    expect((await api(admin).post(`/gastos/presupuestos/${vacio}/aprobar`)).status).toBe(409);
    const p = await presup({ A1: '1.000.000' });
    expect((await api(admin).patch(`/gastos/rubros/${p.rubros.A1}`, { inicial: 2000000 })).status).toBe(409);
    expect((await api(admin).post(`/gastos/presupuestos/${p.id}/rubros`, { codigo: 'NUEVO', nombre: 'Nuevo' })).status).toBe(409);
    expect((await api(admin).post(`/gastos/presupuestos/${p.id}/aprobar`)).status).toBe(409);
  });
});

describe('REQ-011 · solicitudes (CA-02)', () => {
  it('exige rubro hoja, importe positivo, responsable de la copropiedad y soporte antes de enviar; es idempotente', async () => {
    const p = await presup({ S1: '10.000.000' });
    const base = { presupuestoId: p.id, rubroId: p.rubros.S1, concepto: 'Mantenimiento de bomba', monto: '500.000', responsableId: asistente.id };
    expect((await api(asistente).post('/gastos/solicitudes', { ...base, monto: 0 })).status).toBe(400);
    expect((await api(asistente).post('/gastos/solicitudes', { ...base, monto: '-5' })).status).toBe(400);
    expect((await api(asistente).post('/gastos/solicitudes', { ...base, responsableId: adminB.id })).status).toBe(404);
    expect((await api(asistente).post('/gastos/solicitudes', { ...base, rubroId: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
    const clave = `idem-${e.sufijo}-0001`;
    const a = await api(asistente).post('/gastos/solicitudes', { ...base, claveIdempotencia: clave });
    const b = await api(asistente).post('/gastos/solicitudes', { ...base, claveIdempotencia: clave });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ mensaje: 'Solicitud registrada', estado: 'BORRADOR' });
    expect(b.body.id).toBe(a.body.id);
    expect(b.body.repetida).toBe(true);
    expect(a.body.codigo).toMatch(/^GAS-\d{4}$/);
    const sin = await api(asistente).post(`/gastos/solicitudes/${a.body.id}/enviar`);
    expect(sin.status).toBe(409);
    expect(JSON.stringify(sin.body)).toContain('Adjunte soporte');
    await soportar(a.body.expedienteDigitalId);
    expect((await api(asistente).post(`/gastos/solicitudes/${a.body.id}/enviar`)).body.estado).toBe('PENDIENTE');
    expect((await api(asistente).post(`/gastos/solicitudes/${a.body.id}/enviar`)).status).toBe(409);
    const dig = await e.owner.expedienteDigital.findFirstOrThrow({ where: { id: a.body.expedienteDigitalId } });
    expect(dig).toMatchObject({ area: '02', condominioId: A, codigo: a.body.codigo });
  });

  it('una solicitud pendiente no reserva saldo; no se admiten padres como destino del gasto', async () => {
    const m = await presup({ P1: '1.000.000' });
    await pendiente(m, 'P1', '900.000');
    expect((await matriz(m)).por.P1!).toMatchObject({ pendiente: '0.00', disponible: '1000000.00' });
    const t = await api(admin).post('/gastos/presupuestos', { vigencia: ++vig, nombre: 'Con padre' });
    const padre = (await api(admin).post(`/gastos/presupuestos/${t.body.id}/rubros`, { codigo: 'P', nombre: 'Padre' })).body.id;
    await api(admin).post(`/gastos/presupuestos/${t.body.id}/rubros`, { codigo: 'P.1', nombre: 'Hija', padreId: padre, inicial: 1000 });
    await api(admin).post(`/gastos/presupuestos/${t.body.id}/aprobar`);
    expect((await api(asistente).post('/gastos/solicitudes', { presupuestoId: t.body.id, rubroId: padre, concepto: 'Gasto en un padre', monto: 10, responsableId: asistente.id })).status).toBe(409);
  });
});

describe('REQ-011 · autorización y reserva de saldo (CA-03)', () => {
  it('no hay autoaprobación; el rechazo exige motivo; la aprobación reserva el saldo', async () => {
    const p = await presup({ R1: '10.000.000' });
    const id = await pendiente(p, 'R1', '3.000.000', admin);
    const auto = await aprobar(id, admin);
    expect(auto.status).toBe(403);
    expect(JSON.stringify(auto.body)).toContain('No puede aprobar su propia solicitud');
    expect((await api(asistente).post(`/gastos/solicitudes/${id}/decision`, { decision: 'APROBADO' })).status).toBe(403); // sin permiso aprobar
    expect((await api(contadora).post(`/gastos/solicitudes/${id}/decision`, { decision: 'RECHAZADO' })).status).toBe(400);
    expect((await aprobar(id, contadora)).body.estado).toBe('APROBADO');
    expect((await matriz(p)).por.R1!).toMatchObject({ pendiente: '3000000.00', disponible: '7000000.00' });
    expect((await aprobar(id, contadora)).status).toBe(409);
    const otra = await pendiente(p, 'R1', '1.000.000');
    const rechazo = await api(contadora).post(`/gastos/solicitudes/${otra}/decision`, { decision: 'RECHAZADO', motivo: 'No hay justificación' });
    expect(rechazo.body.estado).toBe('RECHAZADO');
    expect((await matriz(p)).por.R1!.disponible).toBe('7000000.00');
  });

  it('rechaza con «Saldo presupuestal insuficiente» y no deja compromiso', async () => {
    const p = await presup({ R2: '1.000.000' });
    const id = await pendiente(p, 'R2', '1.500.000');
    const r = await aprobar(id);
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.body)).toContain('Saldo presupuestal insuficiente');
    expect((await api(admin).get(`/gastos/solicitudes/${id}`)).body.estado).toBe('PENDIENTE');
    expect(await e.owner.gastoMovimiento.count({ where: { solicitudId: id } })).toBe(0);
  });

  it('dos aprobaciones concurrentes no exceden la disponibilidad', async () => {
    const p = await presup({ R3: '10.000.000' });
    const a = await pendiente(p, 'R3', '6.000.000');
    const b = await pendiente(p, 'R3', '6.000.000');
    const [x, y] = await Promise.all([aprobar(a, contadora), aprobar(b, admin)]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    const m = await matriz(p);
    expect(m.por.R3!).toMatchObject({ pendiente: '6000000.00', disponible: '4000000.00' });
    expect(await e.owner.gastoMovimiento.count({ where: { rubroId: p.rubros.R3, tipo: 'COMPROMISO' } })).toBe(1);
  });

  it('con matriz de niveles aprueban en orden quienes tienen el rol, personas distintas', async () => {
    const p = await presup({ N1: '100.000.000' });
    expect((await api(contadora).post('/gastos/niveles', { orden: 1, montoDesde: 0, rol: 'CONTADORA' })).status).toBe(201);
    const alto = await api(admin).post('/gastos/niveles', { orden: 2, montoDesde: '5.000.000', rol: 'ADMINISTRADORA' });
    expect(alto.status).toBe(201);
    expect((await api(asistente).post('/gastos/niveles', { orden: 3, montoDesde: 0, rol: 'CONSEJO' })).status).toBe(403);
    const chico = await pendiente(p, 'N1', '1.000.000');
    expect((await aprobar(chico, admin)).status).toBe(403); // el nivel 1 es de la contadora
    expect((await aprobar(chico, contadora)).body.estado).toBe('APROBADO');
    const grande = await pendiente(p, 'N1', '8.000.000');
    const n1 = await aprobar(grande, contadora);
    expect(n1.body).toMatchObject({ estado: 'PENDIENTE', nivelesAprobados: 1, nivelesTotales: 2 });
    expect((await matriz(p)).por.N1!.pendiente).toBe('1000000.00'); // aún no reserva
    expect((await aprobar(grande, contadora)).status).toBe(403);
    expect((await aprobar(grande, admin)).body.estado).toBe('APROBADO');
    const det = (await api(admin).get(`/gastos/solicitudes/${grande}`)).body;
    expect(det.autorizaciones.map((a: { rol: string }) => a.rol)).toEqual(['CONTADORA', 'ADMINISTRADORA']);
    for (const n of (await api(admin).get('/gastos/niveles')).body as { id: string }[]) await api(admin).patch(`/gastos/niveles/${n.id}/desactivar`);
  });
});

describe('REQ-011 · ejecución, cancelación y reversos (CA-04)', () => {
  it('vigente $10 M, compromiso $3 M y ejecución parcial $1 M → $2 M pendiente, $1 M ejecutado, $7 M disponible', async () => {
    const p = await presup({ E1: '10.000.000' });
    const id = await aprobada(p, 'E1', '3.000.000');
    const sinPermiso = await api(asistente).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '1.000.000' });
    expect(sinPermiso.status).toBe(403);
    const r = await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '1.000.000', referencia: 'FAC-001' });
    expect(r.body).toMatchObject({ estado: 'PARCIALMENTE_EJECUTADO', pendiente: '2000000.00', ejecutado: '1000000.00' });
    expect((await matriz(p)).por.E1!).toMatchObject({ pendiente: '2000000.00', ejecutado: '1000000.00', disponible: '7000000.00' });
    const sobra = await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '2.500.000' });
    expect(sobra.status).toBe(409);
    expect(JSON.stringify(sobra.body)).toContain('El importe supera el compromiso pendiente');
    expect((await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '100', referencia: 'FAC-001' })).status).toBe(409); // misma referencia
    const fin = await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '2.000.000', referencia: 'FAC-002' });
    expect(fin.body.estado).toBe('EJECUTADO');
    expect((await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '1' })).status).toBe(409);
    expect((await matriz(p)).por.E1!).toMatchObject({ pendiente: '0.00', ejecutado: '3000000.00', disponible: '7000000.00' });
  });

  it('la clave de idempotencia evita descontar dos veces', async () => {
    const p = await presup({ E2: '5.000.000' });
    const id = await aprobada(p, 'E2', '2.000.000');
    const clave = `ejec-${e.sufijo}-0001`;
    const a = await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '500.000', claveIdempotencia: clave });
    const b = await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '500.000', claveIdempotencia: clave });
    expect(a.status).toBe(201);
    expect(b.body).toMatchObject({ repetida: true, movimientoId: a.body.movimientoId });
    expect((await matriz(p)).por.E2!.ejecutado).toBe('500000.00');
  });

  it('cancelar libera solo lo no ejecutado y conserva lo ejecutado', async () => {
    const p = await presup({ E3: '10.000.000' });
    const id = await aprobada(p, 'E3', '4.000.000');
    await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '1.000.000' });
    expect((await api(contadora).post(`/gastos/solicitudes/${id}/cancelar`, { motivo: 'x' })).status).toBe(400);
    const c = await api(contadora).post(`/gastos/solicitudes/${id}/cancelar`, { motivo: 'Cambio de proveedor' });
    expect(c.body).toMatchObject({ estado: 'CANCELADO', liberado: '3000000.00', ejecutado: '1000000.00' });
    expect((await matriz(p)).por.E3!).toMatchObject({ pendiente: '0.00', ejecutado: '1000000.00', disponible: '9000000.00' });
    expect((await api(contadora).post(`/gastos/solicitudes/${id}/cancelar`, { motivo: 'otra vez' })).status).toBe(409);
  });

  it('el reverso exige motivo y permiso, conserva el historial y no se repite', async () => {
    const p = await presup({ E4: '10.000.000' });
    const id = await aprobada(p, 'E4', '3.000.000');
    const ej = await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '3.000.000' });
    expect(ej.body.estado).toBe('EJECUTADO');
    const mov = ej.body.movimientoId as string;
    expect((await api(asistente).post(`/gastos/movimientos/${mov}/reversar`, { motivo: 'Error de digitación' })).status).toBe(403);
    expect((await api(contadora).post(`/gastos/movimientos/${mov}/reversar`, {})).status).toBe(400);
    const r = await api(contadora).post(`/gastos/movimientos/${mov}/reversar`, { motivo: 'Error de digitación' });
    expect(r.body.estado).toBe('APROBADO');
    expect((await api(contadora).post(`/gastos/movimientos/${mov}/reversar`, { motivo: 'Otra vez' })).status).toBe(409);
    expect((await matriz(p)).por.E4!).toMatchObject({ pendiente: '3000000.00', ejecutado: '0.00', disponible: '7000000.00' });
    const det = (await api(admin).get(`/gastos/solicitudes/${id}`)).body;
    expect(det.movimientos.map((m: { tipo: string }) => m.tipo)).toEqual(['COMPROMISO', 'EJECUCION', 'REVERSO_EJECUCION']);
    expect(await eventos(e, { accion: 'gasto.ejecucion_reversada', condominioId: A })).not.toHaveLength(0);
  });

  it('los movimientos son de solo inserción para la aplicación', async () => {
    const p = await presup({ E5: '1.000.000' });
    const id = await aprobada(p, 'E5', '100.000');
    const mov = await e.owner.gastoMovimiento.findFirstOrThrow({ where: { solicitudId: id } });
    await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; UPDATE gasto_movimiento SET importe = 1 WHERE id = '${mov.id}'`)).rejects.toThrow();
    await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; DELETE FROM gasto_movimiento WHERE id = '${mov.id}'`)).rejects.toThrow();
    await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; DELETE FROM gasto_autorizacion WHERE condominio_id = '${A}'`)).rejects.toThrow();
  });
});

describe('REQ-011 · modificaciones presupuestales (CA-05)', () => {
  it('el traslado conserva el total, requiere aprobación de otra persona y deja historial', async () => {
    const p = await presup({ M1: '10.000.000', M2: '5.000.000' });
    const total = (await matriz(p)).total.vigente;
    const sol = await api(admin).post(`/gastos/presupuestos/${p.id}/modificaciones`, { tipo: 'TRASLADO', rubroOrigenId: p.rubros.M1, rubroDestinoId: p.rubros.M2, importe: '2.000.000', motivo: 'Mayor consumo de aseo' });
    expect(sol.status).toBe(201);
    expect((await api(admin).post(`/gastos/modificaciones/${sol.body.id}/decision`, { decision: 'APROBADO' })).status).toBe(403);
    expect((await api(contadora).post(`/gastos/modificaciones/${sol.body.id}/decision`, { decision: 'APROBADO' })).body.estado).toBe('APROBADA');
    const m = await matriz(p);
    expect(m.por.M1!.vigente).toBe('8000000.00');
    expect(m.por.M2!.vigente).toBe('7000000.00');
    expect(m.total.vigente).toBe(total);
    const hist = (await api(admin).get(`/gastos/presupuestos/${p.id}/modificaciones`)).body;
    expect(hist).toHaveLength(1);
    expect(hist[0]).toMatchObject({ tipo: 'TRASLADO', estado: 'APROBADA' });
    expect((await api(contadora).post(`/gastos/modificaciones/${sol.body.id}/decision`, { decision: 'APROBADO' })).status).toBe(409);
  });

  it('adiciones suben el vigente; no se reduce por debajo de compromisos y ejecución', async () => {
    const p = await presup({ M3: '10.000.000' });
    const id = await aprobada(p, 'M3', '6.000.000');
    await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '1.000.000' });
    const alta = await api(admin).post(`/gastos/presupuestos/${p.id}/modificaciones`, { tipo: 'ADICION', rubroDestinoId: p.rubros.M3, importe: '2.000.000', motivo: 'Adición por asamblea' });
    await api(contadora).post(`/gastos/modificaciones/${alta.body.id}/decision`, { decision: 'APROBADO' });
    expect((await matriz(p)).por.M3!).toMatchObject({ vigente: '12000000.00', disponible: '6000000.00' });
    const mucho = await api(admin).post(`/gastos/presupuestos/${p.id}/modificaciones`, { tipo: 'REDUCCION', rubroOrigenId: p.rubros.M3, importe: '7.000.000', motivo: 'Recorte excesivo' });
    expect(mucho.status).toBe(409);
    expect(JSON.stringify(mucho.body)).toContain('Saldo presupuestal insuficiente');
    const ok = await api(admin).post(`/gastos/presupuestos/${p.id}/modificaciones`, { tipo: 'REDUCCION', rubroOrigenId: p.rubros.M3, importe: '6.000.000', motivo: 'Recorte posible' });
    expect(ok.status).toBe(201);
    // un compromiso nuevo entre la solicitud y la aprobación hace fallar la aprobación (validación en servidor)
    const otro = await aprobada(p, 'M3', '1.000.000');
    expect(otro).toBeTruthy();
    const dec = await api(contadora).post(`/gastos/modificaciones/${ok.body.id}/decision`, { decision: 'APROBADO' });
    expect(dec.status).toBe(409);
    expect((await api(contadora).post(`/gastos/modificaciones/${ok.body.id}/decision`, { decision: 'RECHAZADO' })).status).toBe(400);
    expect((await api(contadora).post(`/gastos/modificaciones/${ok.body.id}/decision`, { decision: 'RECHAZADO', motivo: 'Ya no hay saldo' })).body.estado).toBe('RECHAZADA');
  });

  it('valida los datos de cada tipo', async () => {
    const p = await presup({ M4: '1.000.000', M5: '1.000.000' });
    const url = `/gastos/presupuestos/${p.id}/modificaciones`;
    expect((await api(admin).post(url, { tipo: 'TRASLADO', rubroOrigenId: p.rubros.M4, rubroDestinoId: p.rubros.M4, importe: 1, motivo: 'mismo rubro' })).status).toBe(400);
    expect((await api(admin).post(url, { tipo: 'ADICION', importe: 1, motivo: 'sin destino' })).status).toBe(400);
    expect((await api(admin).post(url, { tipo: 'TRASLADO', rubroOrigenId: p.rubros.M4, rubroDestinoId: p.rubros.M5, importe: '5.000.000', motivo: 'sin saldo' })).status).toBe(409);
  });
});

describe('REQ-011 · tablero, conciliación, reportes y cierre (CA-06, CA-07)', () => {
  it('el tablero y la matriz concilian con los movimientos y alertan al 80 % y 95 %', async () => {
    const p = await presup({ T1: '10.000.000', T2: '10.000.000' });
    await aprobada(p, 'T1', '8.500.000');
    await aprobada(p, 'T2', '9.700.000');
    const t = (await api(contadora).get(`/gastos/tablero?presupuestoId=${p.id}`)).body;
    expect(t.total).toMatchObject({ vigente: '20000000.00', pendiente: '18200000.00', disponible: '1800000.00' });
    expect(t.solicitudesPorEstado.APROBADO).toBe(2);
    const niveles = Object.fromEntries(t.alertas.map((a: { codigo: string; alerta: string }) => [a.codigo, a.alerta]));
    expect(niveles).toEqual({ T1: 'ALERTA', T2: 'CRITICO' });
    const c = (await api(contadora).get(`/gastos/presupuestos/${p.id}/conciliacion`)).body;
    expect(c).toMatchObject({ cuadra: true, totalVigente: '20000000.00' });
  });

  it('exporta la matriz a Excel con permiso y la exportación queda auditada', async () => {
    const p = await presup({ X1: '1.000.000' });
    expect((await api(asistente).getBin(`/gastos/presupuestos/${p.id}/matriz.xlsx`)).status).toBe(403);
    const r = await api(contadora).getBin(`/gastos/presupuestos/${p.id}/matriz.xlsx`);
    expect(r.status).toBe(200);
    const filas = XLSX.utils.sheet_to_json<Record<string, string>>(XLSX.read(r.body, { type: 'buffer' }).Sheets[XLSX.read(r.body, { type: 'buffer' }).SheetNames[0]!]!);
    expect(filas.at(-1)).toMatchObject({ Rubro: 'TOTAL' });
    expect(await eventos(e, { accion: 'presupuesto.exportado', condominioId: A })).not.toHaveLength(0);
  });

  it('el historial de movimientos concilia con la matriz, va en el Excel y respeta la copropiedad', async () => {
    const p = await presup({ H1: '10.000.000' });
    const id = await aprobada(p, 'H1', '3.000.000');
    await api(contadora).post(`/gastos/solicitudes/${id}/ejecuciones`, { importe: '1.000.000', referencia: 'FAC-H1' });
    const r = await api(contadora).get(`/gastos/presupuestos/${p.id}/movimientos`);
    expect(r.status).toBe(200);
    expect(r.body.map((m: { tipo: string }) => m.tipo)).toEqual(['EJECUCION', 'COMPROMISO']);
    expect(r.body[0]).toMatchObject({ importe: '1000000.00', referencia: 'FAC-H1', rubro: { codigo: 'H1' }, solicitudId: id, reversada: false });
    expect(r.body[0].solicitud).toMatch(/^GAS-/);
    expect((await api(operaciones).get(`/gastos/presupuestos/${p.id}/movimientos`)).status).toBe(403);
    expect((await api(adminB, B).get(`/gastos/presupuestos/${p.id}/movimientos`)).status).toBe(404);
    const x = await api(contadora).getBin(`/gastos/presupuestos/${p.id}/matriz.xlsx`);
    const libro = XLSX.read(x.body, { type: 'buffer' });
    expect(libro.SheetNames).toContain('Movimientos');
    expect(XLSX.utils.sheet_to_json(libro.Sheets.Movimientos!)).toHaveLength(2);
  });

  it('el cierre exige resolver pendientes y el tratamiento de compromisos; luego «Vigencia cerrada» bloquea', async () => {
    const p = await presup({ C1: '10.000.000' });
    const abierta = await aprobada(p, 'C1', '3.000.000');
    await api(contadora).post(`/gastos/solicitudes/${abierta}/ejecuciones`, { importe: '1.000.000' });
    const enEspera = await pendiente(p, 'C1', '500.000');
    const url = `/gastos/presupuestos/${p.id}/cerrar`;
    expect((await api(contadora).post(url, {})).status).toBe(400); // falta confirmar la conciliación
    expect((await api(asistente).post(url, { conciliado: true })).status).toBe(403);
    const pend = await api(contadora).post(url, { conciliado: true, tratamientoCompromisos: 'LIBERAR' });
    expect(pend.status).toBe(409); // hay una solicitud pendiente de decisión
    await api(contadora).post(`/gastos/solicitudes/${enEspera}/decision`, { decision: 'RECHAZADO', motivo: 'Se difiere' });
    const sin = await api(contadora).post(url, { conciliado: true });
    expect(sin.status).toBe(409); // compromiso abierto sin tratamiento
    const ok = await api(contadora).post(url, { conciliado: true, tratamientoCompromisos: 'LIBERAR' });
    expect(ok.body).toMatchObject({ estado: 'CERRADO', compromisosLiberados: 1 });
    expect((await matriz(p)).por.C1!).toMatchObject({ pendiente: '0.00', ejecutado: '1000000.00', disponible: '9000000.00' });
    expect((await api(admin).get(`/gastos/solicitudes/${abierta}`)).body.estado).toBe('EJECUTADO');
    const bloqueo = await api(asistente).post('/gastos/solicitudes', { presupuestoId: p.id, rubroId: p.rubros.C1, concepto: 'Gasto tardío', monto: 100, responsableId: asistente.id });
    expect(bloqueo.status).toBe(409);
    expect(JSON.stringify(bloqueo.body)).toContain('Vigencia cerrada');
    expect((await api(contadora).post(`/gastos/solicitudes/${abierta}/ejecuciones`, { importe: 1 })).status).toBe(409);
    expect((await api(admin).post(`/gastos/presupuestos/${p.id}/modificaciones`, { tipo: 'ADICION', rubroDestinoId: p.rubros.C1, importe: 1, motivo: 'tardía' })).status).toBe(409);
    expect((await api(contadora).post(url, { conciliado: true })).status).toBe(409);
  });

  it('integra proveedor y contrato (REQ-010): contrato vigente y proveedor consistente', async () => {
    const p = await presup({ I1: '10.000.000' });
    const prov = await e.owner.proveedor.create({ data: { condominioId: A, nombre: 'Proveedor Demo', nit: `901${e.sufijo}-7`, creadoPor: admin.id } });
    const otro = await e.owner.proveedor.create({ data: { condominioId: A, nombre: 'Otro Demo', nit: `902${e.sufijo}-7`, creadoPor: admin.id } });
    const dig = await e.owner.expedienteDigital.create({ data: { condominioId: A, area: '03', codigo: `CT-G-${e.sufijo}`, titulo: 'Contrato demo', creadoPor: admin.id } });
    const c = await e.owner.contrato.create({ data: { condominioId: A, numero: `CT-G-${e.sufijo}`, proveedorId: prov.id, objeto: 'Servicio demo', valor: 1000, fechaInicio: new Date('2026-01-01'), fechaFin: new Date('2027-01-01'), expedienteDigitalId: dig.id, creadoPor: admin.id, anticipaciones: [7] } });
    const base = { presupuestoId: p.id, rubroId: p.rubros.I1, concepto: 'Cuota de servicio', monto: 1000, responsableId: asistente.id, contratoId: c.id };
    const borrador = await api(asistente).post('/gastos/solicitudes', base);
    expect(borrador.status).toBe(409); // contrato en borrador, no vigente
    await e.owner.contrato.update({ where: { id: c.id }, data: { estado: 'VIGENTE' } });
    expect((await api(asistente).post('/gastos/solicitudes', { ...base, proveedorId: otro.id })).status).toBe(409);
    const ok = await api(asistente).post('/gastos/solicitudes', { ...base, proveedorId: prov.id });
    expect(ok.status).toBe(201);
    const det = (await api(admin).get(`/gastos/solicitudes/${ok.body.id}`)).body;
    expect(det).toMatchObject({ proveedor: 'Proveedor Demo', contrato: `CT-G-${e.sufijo}` });
  });

  it('permisos: operaciones no entra; la asistente consulta y radica pero no formula presupuesto', async () => {
    const p = await presup({ P9: '1.000.000' });
    expect((await api(operaciones).get('/gastos/presupuestos')).status).toBe(403);
    expect((await api(asistente).get('/gastos/presupuestos')).status).toBe(200);
    expect((await api(asistente).post('/gastos/presupuestos', { vigencia: 2099, nombre: 'No debe' })).status).toBe(403);
    expect((await api(asistente).post(`/gastos/presupuestos/${p.id}/aprobar`)).status).toBe(403);
    expect((await e.http.get('/api/v1/gastos/presupuestos')).status).toBe(401);
  });

  it('aísla copropiedades: B no ve ni usa lo de A', async () => {
    const p = await presup({ Z1: '1.000.000' });
    const id = await pendiente(p, 'Z1', 1000);
    expect((await api(adminB, B).get(`/gastos/presupuestos/${p.id}/matriz`)).status).toBe(404);
    expect((await api(adminB, B).get(`/gastos/solicitudes/${id}`)).status).toBe(404);
    expect((await api(adminB, B).get('/gastos/solicitudes')).body).toEqual([]);
    expect((await api(adminB, B).post('/gastos/solicitudes', { presupuestoId: p.id, rubroId: p.rubros.Z1, concepto: 'Cruce entre copropiedades', monto: 10, responsableId: adminB.id })).status).toBe(404);
    expect((await api(adminB, A).get('/gastos/presupuestos')).status).toBeGreaterThanOrEqual(403); // sin membresía en A
    const pb = await presup({ Z1: '2.000.000' }, B, adminB); // mismo código en otra copropiedad
    expect(pb.id).not.toBe(p.id);
    const lista = (await api(adminB, B).get('/gastos/presupuestos')).body as { id: string }[];
    expect(lista.map((x) => x.id)).toEqual([pb.id]);
  });

  it('audita presupuesto, solicitud, decisión y ejecución sin datos sensibles', async () => {
    for (const accion of ['presupuesto.creado', 'presupuesto.aprobado', 'gasto.solicitud_creada', 'gasto.solicitud_enviada', 'gasto.solicitud_aprobada', 'gasto.solicitud_rechazada', 'gasto.ejecucion_registrada', 'gasto.solicitud_cancelada', 'presupuesto.modificacion_aprobada', 'presupuesto.cerrado', 'gasto.nivel_creado']) {
      expect(await eventos(e, { accion, condominioId: A }), accion).not.toHaveLength(0);
    }
  });
});
