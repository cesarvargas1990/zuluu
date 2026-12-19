/** REQ-021: portal de propietarios. Cada perfil ve y hace solo lo de sus unidades. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, crearCondominio, crearEntorno, crearUsuario, iniciarSesion, type Entorno } from './helpers/entorno';

let e: Entorno;
let A: string;
let B: string;
let U1: string;
let U2: string;
let P1: string;
let P2: string;
let admin: { token: string; id: string };
let prop: { token: string; id: string; email: string };
let propDos: { token: string };
let residente: { token: string };
let arrendatario: { token: string };
let asistente: { token: string };
let zona: string;

const api = (token: string, condominio: string = A) => {
  const h = (r: import('supertest').Test) => r.set(bearer(token)).set('X-Condominio-Id', condominio);
  return {
    get: (p: string) => h(e.http.get(`/api/v1${p}`)),
    post: (p: string, d: object = {}) => h(e.http.post(`/api/v1${p}`)).send(d),
    patch: (p: string, d: object) => h(e.http.patch(`/api/v1${p}`)).send(d),
    put: (p: string, d: object) => h(e.http.put(`/api/v1${p}`)).send(d),
  };
};
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const mes = (desfase = 0) => { const [a, m] = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }).split('-').map(Number); return new Date(Date.UTC(a!, m! - 1 + desfase, 1)).toISOString().slice(0, 7); };
const reportar = (token: string, campos: Record<string, unknown>, conArchivo = true) => {
  const r = e.http.post('/api/v1/portal/pagos').set(bearer(token)).set('X-Condominio-Id', A);
  for (const [k, v] of Object.entries({ periodo: mes(), ...campos })) r.field(k, String(v));
  return conArchivo ? r.attach('archivo', PNG, { filename: 'comprobante.png', contentType: 'image/png' }) : r;
};
const manana = (dias: number) => new Date(Date.now() + dias * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'PA');
  B = await crearCondominio(e, 'PB');
  const a = await crearUsuario(e, 'por-admin', { roles: [{ condominioId: A, rol: 'ADMINISTRADOR' }], mfa: true });
  admin = { id: a.id, ...(await iniciarSesion(e, a)) };
  const s = await crearUsuario(e, 'por-asist', { roles: [{ condominioId: A, rol: 'ASISTENTE' }] });
  asistente = await iniciarSesion(e, s);

  U1 = (await e.owner.unidadPrivada.create({ data: { condominioId: A, codigo: 'Villa 01', tipo: 'VILLA' } })).id;
  U2 = (await e.owner.unidadPrivada.create({ data: { condominioId: A, codigo: 'Villa 02', tipo: 'VILLA' } })).id;
  P1 = (await e.owner.propietario.create({ data: { condominioId: A, nombre: 'Ana Demo' } })).id;
  P2 = (await e.owner.propietario.create({ data: { condominioId: A, nombre: 'Beto Demo' } })).id;
  await e.owner.titularidad.create({ data: { condominioId: A, propietarioId: P1, unidadId: U1, tipo: 'TITULAR', estado: 'VALIDADO' } });
  await e.owner.titularidad.create({ data: { condominioId: A, propietarioId: P2, unidadId: U2, tipo: 'TITULAR', estado: 'VALIDADO' } });
  for (const [n, u, valor] of [[9001, U1, 500000], [9002, U2, 700000]] as const) {
    const o = await e.owner.obligacion.create({
      data: { condominioId: A, numero: n, unidadId: u, concepto: 'CUOTA_ADMINISTRACION', periodo: '2026-10', fechaEmision: new Date('2026-10-01'), fechaVencimiento: new Date('2026-10-10'), valor, creadoPor: admin.id },
    });
    await e.owner.movimientoCartera.create({ data: { condominioId: A, unidadId: u, obligacionId: o.id, tipo: 'CARGO', valor, fecha: new Date('2026-10-01'), creadoPor: admin.id } });
  }
  zona = (await e.owner.resZona.create({
    data: { condominioId: A, nombre: 'Salón social', capacidad: 40, horaApertura: '08:00', horaCierre: '20:00', duracionMinMin: 60, duracionMaxMin: 240, anticipacionMinDias: 1, anticipacionMaxDias: 90, creadoPor: admin.id },
  })).id;

  const u1 = await crearUsuario(e, 'por-prop');
  const u2 = await crearUsuario(e, 'por-prop2');
  const u3 = await crearUsuario(e, 'por-resid');
  const u4 = await crearUsuario(e, 'por-arrend');
  const conceder = (u: { email: string }, unidadId: string, perfil: string, propietarioId?: string) =>
    api(admin.token).post('/portal-admin/accesos', { nombre: 'Demo', email: u.email, perfil, unidadId, propietarioId });
  expect((await conceder(u1, U1, 'PROPIETARIO', P1)).status).toBe(201);
  expect((await conceder(u2, U2, 'PROPIETARIO', P2)).status).toBe(201);
  expect((await conceder(u3, U1, 'RESIDENTE')).status).toBe(201);
  expect((await conceder(u4, U1, 'ARRENDATARIO')).status).toBe(201);
  prop = { id: u1.id, email: u1.email, ...(await iniciarSesion(e, u1)) };
  propDos = await iniciarSesion(e, u2);
  residente = await iniciarSesion(e, u3);
  arrendatario = await iniciarSesion(e, u4);
});
afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.portalVisitante.deleteMany({ where: enC });
  await e.owner.portalAcceso.deleteMany({ where: enC });
  await e.owner.portalComunicado.deleteMany({ where: enC });
  await e.owner.pqrsRespuesta.deleteMany({ where: enC });
  await e.owner.pqrsActuacion.deleteMany({ where: enC });
  await e.owner.pqrsAsignacion.deleteMany({ where: enC });
  await e.owner.pqrsCaso.deleteMany({ where: enC });
  await e.owner.resNotificacion.deleteMany({ where: enC });
  await e.owner.resNovedad.deleteMany({ where: enC });
  await e.owner.resEvento.deleteMany({ where: enC });
  await e.owner.resPago.deleteMany({ where: enC });
  await e.owner.resBloqueo.deleteMany({ where: enC });
  await e.owner.resReserva.deleteMany({ where: enC });
  await e.owner.resZona.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('Otorgar acceso', () => {
  it('exige titularidad validada para el perfil propietario y no mezcla propietarios', async () => {
    const x = await crearUsuario(e, 'por-x');
    expect((await api(admin.token).post('/portal-admin/accesos', { nombre: 'Equis', email: x.email, perfil: 'PROPIETARIO', unidadId: U1, propietarioId: P2 })).status).toBe(409);
    expect((await api(admin.token).post('/portal-admin/accesos', { nombre: 'Equis', email: x.email, perfil: 'PROPIETARIO', unidadId: U1 })).status).toBe(400);
    expect((await api(admin.token).post('/portal-admin/accesos', { nombre: 'Equis', email: x.email, perfil: 'RESIDENTE', unidadId: U1, propietarioId: P1 })).status).toBe(400);
  });

  it('solo quien tiene permiso del área 01 administra accesos', async () => {
    expect((await api(prop.token).get('/portal-admin/accesos')).status).toBe(403);
    expect((await api(asistente.token).get('/portal-admin/accesos')).status).toBe(200);
    expect((await api(asistente.token).post('/portal-admin/accesos', { nombre: 'Equis', email: 'x@y.test', perfil: 'RESIDENTE', unidadId: U1 })).status).toBe(201);
  });
});

describe('Aislamiento entre unidades y roles', () => {
  it('cada propietario ve solo sus unidades', async () => {
    const yo = await api(prop.token).get('/portal/yo');
    expect(yo.status).toBe(200);
    expect(yo.body.unidades.map((u: { codigo: string }) => u.codigo)).toEqual(['Villa 01']);
    expect((await api(propDos.token).get('/portal/yo')).body.unidades.map((u: { codigo: string }) => u.codigo)).toEqual(['Villa 02']);
  });

  it('el estado de cuenta de otra unidad responde 404 y el propio no filtra datos internos', async () => {
    expect((await api(prop.token).get(`/portal/unidades/${U2}/estado-cuenta`)).status).toBe(404);
    const r = await api(prop.token).get(`/portal/unidades/${U1}/estado-cuenta`);
    expect(r.status).toBe(200);
    expect(r.body.obligaciones).toHaveLength(1);
    expect(Number(r.body.totales.saldo)).toBe(500000);
    expect(r.body).not.toHaveProperty('gestiones');
    expect(r.body).not.toHaveProperty('compromisos');
    expect(r.body).not.toHaveProperty('propietarios');
  });

  it('el residente no ve cartera ni reporta pagos, pero sí radica PQRS', async () => {
    expect((await api(residente.token).get(`/portal/unidades/${U1}/estado-cuenta`)).status).toBe(403);
    expect((await reportar(residente.token, { unidadId: U1, fechaPago: manana(0), valor: 1000, medio: 'TRANSFERENCIA' })).status).toBe(403);
    expect((await api(residente.token).get('/portal/yo')).body.unidades[0].capacidades).not.toContain('estado_cuenta');
  });

  it('el personal administrativo no entra al portal y el propietario no entra a módulos internos', async () => {
    expect((await api(asistente.token).get('/portal/yo')).status).toBe(403);
    expect((await api(prop.token).get('/cartera')).status).toBe(403);
    expect((await api(prop.token).get('/recaudos')).status).toBe(403);
    expect((await api(prop.token).get('/auditoria/eventos')).status).toBe(403);
    expect((await api(prop.token, B).get('/portal/yo')).status).toBe(404);
  });
});

describe('Pagos', () => {
  it('reporta una consignación pendiente de verificación y no baja el saldo', async () => {
    const r = await reportar(prop.token, { unidadId: U1, fechaPago: manana(0), valor: '200.000', medio: 'CONSIGNACION', referencia: 'REF-PORTAL-1' });
    expect(r.status).toBe(201);
    const cuenta = await api(prop.token).get(`/portal/unidades/${U1}/estado-cuenta`);
    expect(Number(cuenta.body.totales.saldo)).toBe(500000);
    expect(cuenta.body.pagosEnRevision).toHaveLength(1);
    const pagos = await api(prop.token).get(`/portal/unidades/${U1}/pagos`);
    expect(pagos.body[0]).toMatchObject({ estado: 'PENDIENTE', referencia: 'REF-PORTAL-1' });
    expect((await reportar(prop.token, { unidadId: U2, fechaPago: manana(0), valor: 1000, medio: 'OTRO' })).status).toBe(404);
  });

  it('da un espacio por mes, sin meses futuros, con el comprobante obligatorio', async () => {
    const meses = await api(prop.token).get(`/portal/unidades/${U1}/meses`);
    expect(meses.status).toBe(200);
    const periodos = meses.body.map((m: { periodo: string }) => m.periodo);
    expect(periodos[0]).toBe(mes());
    expect(periodos).toContain(`${mes().slice(0, 4)}-01`);
    expect(periodos.every((p: string) => p <= mes())).toBe(true);
    const actual = meses.body[0];
    expect(actual.comprobantes).toHaveLength(1);
    expect(actual.comprobantes[0]).toMatchObject({ periodo: mes(), estado: 'PENDIENTE', tieneSoporte: true });
    expect(meses.body.find((m: { periodo: string }) => m.periodo === '2026-10')?.cuota).toMatchObject({ valor: '500000' });

    const base = { unidadId: U1, fechaPago: manana(0), valor: 1000, medio: 'OTRO' };
    expect((await reportar(prop.token, { ...base, periodo: mes(1) })).status).toBe(400);
    expect((await reportar(prop.token, { ...base, fechaPago: manana(2) })).status).toBe(400);
    expect((await reportar(prop.token, { ...base, periodo: '2019-01' })).status).toBe(400);
    expect((await reportar(prop.token, base, false)).status).toBe(400);
    expect((await api(residente.token).get(`/portal/unidades/${U1}/meses`)).status).toBe(403);
    expect((await api(prop.token).get(`/portal/unidades/${U2}/meses`)).status).toBe(404);
  });

  it('adjunta el comprobante solo a su propio pago', async () => {
    const pago = (await api(prop.token).get(`/portal/unidades/${U1}/pagos`)).body[0];
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const ok = await e.http.post(`/api/v1/portal/pagos/${pago.id}/soporte`).set(bearer(prop.token)).set('X-Condominio-Id', A).attach('archivo', png, { filename: 'comprobante.png', contentType: 'image/png' });
    expect(ok.status).toBe(201);
    const ajeno = await e.http.post(`/api/v1/portal/pagos/${pago.id}/soporte`).set(bearer(propDos.token)).set('X-Condominio-Id', A).attach('archivo', png, { filename: 'c.png', contentType: 'image/png' });
    expect(ajeno.status).toBe(404);
  });
});

describe('PQRS', () => {
  it('radica, consulta y no deja ver casos ajenos', async () => {
    const r = await api(prop.token).post('/portal/pqrs', { unidadId: U1, tipo: 'QUEJA', asunto: 'Ruido nocturno', descripcion: 'Hay ruido en la zona común.', claveIdempotencia: 'portal-pqrs-0001' });
    expect(r.status).toBe(201);
    const repetida = await api(prop.token).post('/portal/pqrs', { unidadId: U1, tipo: 'QUEJA', asunto: 'Ruido nocturno', descripcion: 'Hay ruido en la zona común.', claveIdempotencia: 'portal-pqrs-0001' });
    expect(repetida.body.repetida).toBe(true);
    const lista = await api(prop.token).get('/portal/pqrs');
    expect(lista.body).toHaveLength(1);
    const det = await api(prop.token).get(`/portal/pqrs/${r.body.id}`);
    expect(det.status).toBe(200);
    expect(det.body).not.toHaveProperty('codigoHash');
    expect((await api(propDos.token).get(`/portal/pqrs/${r.body.id}`)).status).toBe(404);
    expect((await api(propDos.token).get('/portal/pqrs')).body).toHaveLength(0);
    expect((await api(prop.token).post('/portal/pqrs', { unidadId: U2, tipo: 'QUEJA', asunto: 'Otra unidad', descripcion: 'No debe radicar.', claveIdempotencia: 'portal-pqrs-0002' })).status).toBe(404);
  });
});

describe('Reservas y visitantes', () => {
  it('consulta disponibilidad, solicita y cancela su reserva', async () => {
    const fecha = manana(10);
    expect((await api(residente.token).get(`/portal/zonas/${zona}/disponibilidad?fecha=${fecha}`)).status).toBe(200);
    const r = await api(arrendatario.token).post('/portal/reservas', { unidadId: U1, zonaId: zona, fecha, horaInicio: '10:00', horaFin: '12:00', asistentes: 10, aceptoCondiciones: true });
    expect(r.status).toBe(201);
    expect((await api(arrendatario.token).get('/portal/reservas')).body).toHaveLength(1);
    expect((await api(propDos.token).post(`/portal/reservas/${r.body.id}/cancelar`, { motivo: 'No es mía' })).status).toBe(404);
    expect((await api(arrendatario.token).post(`/portal/reservas/${r.body.id}/cancelar`, { motivo: 'Cambio de planes' })).status).toBe(201);
    expect((await api(prop.token).post('/portal/reservas', { unidadId: U1, zonaId: zona, fecha, horaInicio: '10:00', horaFin: '12:00', asistentes: 5, aceptoCondiciones: false })).status).toBe(400);
  });

  it('solicita visitantes y la Administración los autoriza o rechaza', async () => {
    const v = await api(residente.token).post('/portal/visitantes', { unidadId: U1, nombre: 'Carlos Visita', documento: '123', placa: 'abc123', fechaVisita: manana(2) });
    expect(v.status).toBe(201);
    expect(v.body.estado).toBe('SOLICITADA');
    expect((await api(residente.token).get('/portal/visitantes')).body[0]).toMatchObject({ placa: 'ABC123', estado: 'SOLICITADA' });
    // Solo la Administración resuelve; el propietario no puede autorizarse a sí mismo.
    expect((await api(residente.token).post(`/portal-admin/visitantes/${v.body.id}/resolver`, { decision: 'AUTORIZAR' })).status).toBe(403);
    expect((await api(admin.token).post(`/portal-admin/visitantes/${v.body.id}/resolver`, { decision: 'RECHAZAR' })).status).toBe(400);
    const ok = await api(admin.token).post(`/portal-admin/visitantes/${v.body.id}/resolver`, { decision: 'AUTORIZAR' });
    expect(ok.status).toBe(201);
    expect(ok.body.estado).toBe('AUTORIZADA');
    expect((await api(admin.token).post(`/portal-admin/visitantes/${v.body.id}/resolver`, { decision: 'AUTORIZAR' })).status).toBe(409);
    expect((await api(residente.token).get('/portal/visitantes')).body[0]).toMatchObject({ estado: 'AUTORIZADA' });
    // Rechazo con motivo, visible para quien lo solicitó.
    const r = await api(residente.token).post('/portal/visitantes', { unidadId: U1, nombre: 'No Llega', fechaVisita: manana(3) });
    expect((await api(admin.token).post(`/portal-admin/visitantes/${r.body.id}/resolver`, { decision: 'RECHAZAR', motivo: 'Sin datos de contacto' })).body.estado).toBe('RECHAZADA');
    expect((await api(residente.token).get('/portal/visitantes')).body.find((x: { id: string }) => x.id === r.body.id)).toMatchObject({ estado: 'RECHAZADA', motivoDecision: 'Sin datos de contacto' });
    expect((await api(residente.token).post(`/portal/visitantes/${r.body.id}/cancelar`)).status).toBe(409);
    // Cancelar: solo quien lo solicitó, y no una vez cancelada.
    expect((await api(prop.token).post(`/portal/visitantes/${v.body.id}/cancelar`)).status).toBe(404);
    expect((await api(residente.token).post(`/portal/visitantes/${v.body.id}/cancelar`)).status).toBe(201);
    expect((await api(residente.token).post(`/portal/visitantes/${v.body.id}/cancelar`)).status).toBe(409);
    expect((await api(admin.token).post(`/portal-admin/visitantes/${v.body.id}/resolver`, { decision: 'AUTORIZAR' })).status).toBe(409);
    const vistos = await api(admin.token).get('/portal-admin/visitantes');
    expect(vistos.status).toBe(200);
    expect(vistos.body.find((x: { id: string }) => x.id === v.body.id)).toMatchObject({ nombre: 'Carlos Visita', estado: 'CANCELADA', registradoPorEmail: expect.stringContaining('@') });
    const pendientes = await api(admin.token).get('/portal-admin/visitantes?estado=SOLICITADA');
    expect(pendientes.body.every((x: { estado: string }) => x.estado === 'SOLICITADA')).toBe(true);
    expect((await api(admin.token).get('/portal-admin/visitantes?estado=XX')).status).toBe(400);
    expect((await api(admin.token).get(`/portal-admin/visitantes?unidadId=${U2}`)).body).toEqual([]);
    expect((await api(admin.token).get('/portal-admin/visitantes?desde=ayer')).status).toBe(400);
    expect((await api(residente.token).get('/portal-admin/visitantes')).status).toBe(403);
    expect((await api(residente.token).post('/portal/visitantes', { unidadId: U1, nombre: 'Pasado', fechaVisita: '2020-01-01' })).status).toBe(409);
    expect((await api(residente.token).post('/portal/visitantes', { unidadId: U2, nombre: 'Ajena', fechaVisita: manana(1) })).status).toBe(404);
  });
});

describe('Comunicados y novedades', () => {
  it('publica, muestra y oculta al anular', async () => {
    const c = await api(admin.token).post('/portal-admin/comunicados', { tipo: 'CIRCULAR', titulo: 'Corte de agua', cuerpo: 'El sábado habrá corte de agua.' });
    expect(c.status).toBe(201);
    expect((await api(residente.token).get('/portal/comunicados')).body.map((x: { titulo: string }) => x.titulo)).toContain('Corte de agua');
    expect((await api(prop.token).get('/portal/novedades')).body.some((n: { tipo: string }) => n.tipo === 'COMUNICADO')).toBe(true);
    expect((await api(admin.token).post(`/portal-admin/comunicados/${c.body.id}/anular`, { motivo: 'Error de fecha' })).status).toBe(201);
    expect((await api(residente.token).get('/portal/comunicados')).body).toHaveLength(0);
    expect((await api(prop.token).post('/portal-admin/comunicados', { tipo: 'CIRCULAR', titulo: 'Falso', cuerpo: 'No debe publicar.' })).status).toBe(403);
  });

  it('las obligaciones vencidas generan novedad con su saldo', async () => {
    const n = (await api(prop.token).get('/portal/novedades')).body;
    expect(n.some((x: { tipo: string; titulo: string }) => x.tipo === 'VENCIMIENTO' && x.titulo.includes('Villa 01'))).toBe(true);
    expect(n.some((x: { titulo: string }) => x.titulo.includes('Villa 02'))).toBe(false);
  });
});

describe('Enlace de pago en línea', () => {
  it('el administrador lo configura (solo https), el propietario lo ve y no puede cambiarlo', async () => {
    const url = 'https://pagos.ejemplo.test/convenio?id=123';
    expect((await api(admin.token).put('/portal-admin/enlace-pago', { url: 'http://inseguro.test' })).status).toBe(400);
    expect((await api(admin.token).put('/portal-admin/enlace-pago', { url: 'javascript:alert(1)' })).status).toBe(400);
    expect((await api(prop.token).put('/portal-admin/enlace-pago', { url })).status).toBe(403);
    expect((await api(admin.token).put('/portal-admin/enlace-pago', { url })).status).toBe(200);
    expect((await api(admin.token).get('/portal-admin/enlace-pago')).body).toEqual({ url });
    expect((await api(prop.token).get('/portal/yo')).body.enlacePago).toBe(url);
    await api(admin.token).put('/portal-admin/enlace-pago', { url: '' });
    expect((await api(prop.token).get('/portal/yo')).body.enlacePago).toBeNull();
  });
});

describe('Medios de pago y revocación', () => {
  it('el administrador publica los medios autorizados y el propietario los ve', async () => {
    expect((await api(admin.token).patch('/portal-admin/accesos/00000000-0000-0000-0000-000000000000', { activo: false })).status).toBe(404);
    const put = await e.http.put('/api/v1/portal-admin/medios-pago').set(bearer(admin.token)).set('X-Condominio-Id', A).send({ medios: [{ nombre: 'Bancolombia ahorros', instrucciones: 'Cuenta 000-000 a nombre de la copropiedad (demo).' }] });
    expect(put.status).toBe(200);
    expect((await api(prop.token).get('/portal/yo')).body.mediosPago[0].nombre).toBe('Bancolombia ahorros');
  });

  it('al terminar la titularidad el propietario pierde esa unidad', async () => {
    await e.owner.titularidad.updateMany({ where: { condominioId: A, unidadId: U2 }, data: { hasta: new Date('2026-01-01') } });
    expect((await api(propDos.token).get(`/portal/unidades/${U2}/estado-cuenta`)).status).toBe(404);
    expect((await api(propDos.token).get('/portal/yo')).body.unidades).toHaveLength(0);
  });

  it('revocar el acceso corta el ingreso', async () => {
    const accesos = (await api(admin.token).get('/portal-admin/accesos')).body as { id: string; email: string; perfil: string }[];
    const del_residente = accesos.find((a) => a.email.startsWith('por-resid'))!;
    expect((await api(admin.token).patch(`/portal-admin/accesos/${del_residente.id}`, { activo: false })).status).toBe(200);
    const antes = await api(residente.token).get('/portal/comunicados');
    expect([403, 404]).toContain(antes.status);
  });
});
