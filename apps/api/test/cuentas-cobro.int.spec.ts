/** REQ-005 · Integración de cuentas de cobro sobre PostgreSQL y RLS. Datos ficticios. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  crearCondominio,
  crearEntorno,
  crearUsuario,
  eventos,
  iniciarSesion,
  type Entorno,
} from './helpers/entorno';

type Sesion = { token: string; id: string; email: string };
let e: Entorno;
let A: string;
let B: string;
let admin: Sesion;
let adminB: Sesion;
let asistente: Sesion;
let operaciones: Sesion;
let periodoA: string;
let consecutivoObligacion = 10;
let consecutivoUnidad = 10;

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const manana = () => {
  const [a, m, d] = hoy().split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
};
const cliente = (s: Sesion, c: string) => {
  const con = (r: ReturnType<Entorno['http']['get']>) => r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
  };
};

async function crearPeriodo(s = admin, c = A) {
  const r = await cliente(s, c).post('/cuentas-cobro/periodos', {
    periodo: `2026-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
    fechaCorte: manana(),
    fechaVencimiento: manana(),
    conceptos: [{ nombre: 'Cuota ficticia' }],
  });
  if (r.status !== 201) throw new Error(`periodo ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body.id as string;
}

async function crearCuenta() {
  const unidadId = await crearUnidadConDeuda(A, 'VA', 'titular.a@demo.test', admin.id);
  const r = await cliente(admin, A).post(`/cuentas-cobro/periodos/${periodoA}/generar-unidad/${unidadId}`);
  if (r.status !== 201) throw new Error(`generar ${r.status}: ${JSON.stringify(r.body)}`);
  const cuenta = await e.owner.cuentaCobro.findFirstOrThrow({ where: { condominioId: A, unidadId: unidadId } });
  return cuenta.id;
}

async function crearUnidadConDeuda(c: string, codigo: string, propietarioEmail: string, usuarioId: string) {
  const unidad = await e.owner.unidadPrivada.create({ data: { condominioId: c, codigo: `${codigo}-${e.sufijo}-${++consecutivoUnidad}`, tipo: 'VILLA' } });
  const propietario = await e.owner.propietario.create({ data: { condominioId: c, nombre: `Titular ficticio ${codigo}`, correo: propietarioEmail } });
  await e.owner.titularidad.create({ data: { condominioId: c, propietarioId: propietario.id, unidadId: unidad.id, tipo: 'TITULAR', estado: 'VALIDADO', desde: new Date('2020-01-01') } });
  const obligacion = await e.owner.obligacion.create({
    data: {
      condominioId: c, numero: ++consecutivoObligacion, unidadId: unidad.id, concepto: 'CUOTA_ADMINISTRACION',
      periodo: '2026-01', descripcion: 'Cuota ficticia', fechaEmision: new Date('2026-01-01'),
      fechaVencimiento: new Date('2026-01-31'), valor: '125000', creadoPor: usuarioId,
    },
  });
  await e.owner.movimientoCartera.create({
    data: { condominioId: c, unidadId: unidad.id, obligacionId: obligacion.id, tipo: 'CARGO', valor: '125000', fecha: new Date('2026-01-01'), creadoPor: usuarioId },
  });
  return unidad.id;
}

async function emitir(id: string) {
  const aprobada = await cliente(admin, A).post(`/cuentas-cobro/${id}/aprobar`);
  if (aprobada.status !== 201) throw new Error(`aprobar ${aprobada.status}: ${JSON.stringify(aprobada.body)}`);
  return cliente(admin, A).post(`/cuentas-cobro/${id}/emitir`);
}

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'Cobros A');
  B = await crearCondominio(e, 'Cobros B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADORA' | 'ASISTENTE' | 'OPERACIONES') => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id, email: u.email };
  };
  admin = await mk('cc-admin', A, 'ADMINISTRADORA');
  adminB = await mk('cc-adminb', B, 'ADMINISTRADORA');
  asistente = await mk('cc-asistente', A, 'ASISTENTE');
  operaciones = await mk('cc-operaciones', A, 'OPERACIONES');
  periodoA = await crearPeriodo();
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.envioCuentaCobro.deleteMany({ where: enC });
  await e.owner.cuentaCobro.deleteMany({ where: enC });
  await e.owner.conceptoCobro.deleteMany({ where: enC });
  await e.owner.periodoCobro.deleteMany({ where: enC });
  await e.owner.movimientoCartera.deleteMany({ where: enC });
  await e.owner.obligacion.deleteMany({ where: enC });
  await e.owner.titularidad.deleteMany({ where: enC });
  await e.owner.propietario.deleteMany({ where: enC });
  await e.owner.unidadPrivada.deleteMany({ where: enC });
  await e.cerrar();
});

describe('REQ-005 · Cuentas de cobro', () => {
  it('aísla periodos, cuentas e intentos entre copropiedades mediante RLS', async () => {
    const id = await crearCuenta();
    expect((await cliente(admin, A).get('/cuentas-cobro')).status).toBe(200);
    expect((await cliente(adminB, B).get('/cuentas-cobro')).body.cuentas).toHaveLength(0);
    expect((await cliente(adminB, B).get(`/cuentas-cobro/${id}/pdf`)).status).toBe(404);
    expect((await cliente(adminB, B).post(`/cuentas-cobro/${id}/aprobar`)).status).toBe(404);
  });

  it('omite la generación duplicada activa para unidad y periodo', async () => {
    const unidadId = await crearUnidadConDeuda(A, 'VD', 'titular.a@demo.test', admin.id);
    const primera = await cliente(admin, A).post(`/cuentas-cobro/periodos/${periodoA}/generar-unidad/${unidadId}`);
    expect(primera.status).toBe(201);
    const otra = await cliente(admin, A).post(`/cuentas-cobro/periodos/${periodoA}/generar-unidad/${unidadId}`);
    expect(otra.status).toBe(201);
    expect(otra.body).toMatchObject({ creadas: 0, duplicadas: 1 });
    expect(await e.owner.cuentaCobro.count({ where: { condominioId: A, periodoId: periodoA, unidadId } })).toBe(1);
  });

  it('filtra en el API por periodo, unidad, estado o titular y conserva los periodos configurados', async () => {
    await crearCuenta();
    const completa = await cliente(admin, A).get('/cuentas-cobro');
    expect(completa.status).toBe(200);
    const cuenta = completa.body.cuentas[0] as {
      unidad: { codigo: string };
      estado: string;
      periodo: string;
      snapshot: { propietarios: { nombre: string }[] };
    };
    const filtrada = await cliente(admin, A).get(`/cuentas-cobro?buscar=${encodeURIComponent(cuenta.unidad.codigo)}`);
    expect(filtrada.status).toBe(200);
    expect(filtrada.body.cuentas).toHaveLength(1);
    expect(filtrada.body.cuentas[0].unidad.codigo).toBe(cuenta.unidad.codigo);
    expect(filtrada.body.periodos).toHaveLength(1);
    const porEstado = await cliente(admin, A).get(`/cuentas-cobro?buscar=${cuenta.estado}`);
    expect(porEstado.body.cuentas.length).toBeGreaterThan(0);
    expect((await cliente(admin, A).get(`/cuentas-cobro?buscar=${cuenta.periodo}`)).body.cuentas.length).toBeGreaterThan(0);
    expect((await cliente(admin, A).get(`/cuentas-cobro?buscar=${encodeURIComponent(cuenta.snapshot.propietarios[0]!.nombre)}`)).body.cuentas.length).toBeGreaterThan(0);
    expect((await cliente(admin, A).get('/cuentas-cobro?buscar=sin-coincidencias-ficticio')).body.cuentas).toHaveLength(0);
  });

  it('serializa emisiones concurrentes con consecutivos únicos y audita aprobación y emisión', async () => {
    const ids = await Promise.all([crearCuenta(), crearCuenta()]);
    const resultados = await Promise.all(ids.map((id) => emitir(id)));
    expect(resultados.map((r) => r.status)).toEqual([201, 201]);
    const filas = await e.owner.cuentaCobro.findMany({ where: { id: { in: ids } }, orderBy: { numero: 'asc' } });
    expect(filas.map((x) => x.numero)).toEqual([1, 2]);
    expect(filas.every((x) => x.pdf && x.estado === 'EMITIDO')).toBe(true);
    for (const id of ids) {
      expect(await eventos(e, { accion: 'cuentas_cobro.aprobada', condominioId: A, objetoId: id })).toHaveLength(1);
      expect(await eventos(e, { accion: 'cuentas_cobro.emitida', condominioId: A, objetoId: id })).toHaveLength(1);
    }
  });

  it('exige permiso aprobar para aprobar, emitir y anular; conserva auditoría y motivo', async () => {
    const id = await crearCuenta();
    expect((await cliente(operaciones, A).post(`/cuentas-cobro/${id}/aprobar`)).status).toBe(403);
    expect((await cliente(asistente, A).post(`/cuentas-cobro/${id}/aprobar`)).status).toBe(403);
    expect((await cliente(admin, A).post(`/cuentas-cobro/${id}/aprobar`)).status).toBe(201);
    expect((await cliente(asistente, A).post(`/cuentas-cobro/${id}/emitir`)).status).toBe(403);
    expect((await cliente(admin, A).post(`/cuentas-cobro/${id}/emitir`)).status).toBe(201);
    expect((await cliente(asistente, A).post(`/cuentas-cobro/${id}/anular`, { motivo: 'Corrección ficticia necesaria' })).status).toBe(403);
    const anulada = await cliente(admin, A).post(`/cuentas-cobro/${id}/anular`, { motivo: 'Corrección ficticia necesaria' });
    expect(anulada.status).toBe(201);
    expect(await e.owner.cuentaCobro.findFirstOrThrow({ where: { id } })).toMatchObject({ estado: 'ANULADO', anuladoPor: admin.id, motivoAnulacion: 'Corrección ficticia necesaria' });
    expect(await eventos(e, { accion: 'cuentas_cobro.anulada', condominioId: A, objetoId: id })).toHaveLength(1);
  });

  it('solo marca ENVIADO si el MailerFalso acepta; un error deja FALLIDO', async () => {
    const id = await crearCuenta();
    expect((await emitir(id)).status).toBe(201);
    const antes = e.mailer.enviados.length;
    e.mailer.fallar = true;
    const fallo = await cliente(admin, A).post(`/cuentas-cobro/${id}/envios`, { canal: 'CORREO', destinatario: 'titular.a@demo.test' });
    e.mailer.fallar = false;
    expect(fallo.status).toBe(201);
    expect(fallo.body).toMatchObject({ estado: 'FALLIDO', enviadoEn: null });
    expect(e.mailer.enviados).toHaveLength(antes);
    const ok = await cliente(admin, A).post(`/cuentas-cobro/${id}/envios`, { canal: 'CORREO', destinatario: 'titular.a@demo.test' });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ estado: 'ENVIADO', detalle: 'El servidor SMTP aceptó el mensaje.' });
    expect(ok.body.enviadoEn).toBeTruthy();
    expect(e.mailer.enviados.slice(antes)).toHaveLength(1);
    expect(e.mailer.enviados.at(-1)?.adjuntos?.[0]?.mimeType).toBe('application/pdf');
    expect(await eventos(e, { accion: 'cuentas_cobro.envio_fallido', condominioId: A, objetoId: fallo.body.id })).toHaveLength(1);
    expect(await eventos(e, { accion: 'cuentas_cobro.envio_aceptado', condominioId: A, objetoId: ok.body.id })).toHaveLength(1);
  });
});
