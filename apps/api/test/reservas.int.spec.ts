/**
 * REQ-016 · Reserva de zonas comunes. Cubre CA-01 a CA-07: configuración y validaciones de zona, radicación y disponibilidad sin cruces
 * (incluida la aprobación simultánea), autorización/rechazo con motivo y notificación, pagos obligatorios y devoluciones con soporte,
 * reprogramación sin perder la original, bloqueos, ocupación sin canceladas, roles, aislamiento, historial inmutable y auditoría. Datos ficticios.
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
let consejo: S;
let libre: string;
let conCobro: string;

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
    patch: (p: string, d: object = {}) => con(e.http.patch(`/api/v1${p}`)).send(d),
  };
};

const zonaBase = { capacidad: 30, horaApertura: '08:00', horaCierre: '22:00', duracionMinMin: 60, duracionMaxMin: 360, anticipacionMinDias: 1, anticipacionMaxDias: 90, tarifa: 0, deposito: 0 };
let seq = 0;
const solicitud = (zonaId: string, extra: object = {}) => ({ zonaId, solicitante: 'Familia Prueba', solicitanteCorreo: `res${++seq}@demo.test`, fecha: enDias(10), horaInicio: '14:00', horaFin: '18:00', asistentes: 20, aceptoCondiciones: true, ...extra });
async function reserva(zonaId: string, extra: object = {}, quien: S = asistente) {
  const r = await api(quien).post('/reservas', solicitud(zonaId, extra));
  if (r.status !== 201) throw new Error(`reserva ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string; codigo: string; estado: string; repetida: boolean; mensaje: string };
}
const detalle = async (id: string, s: S = admin) => (await api(s).get(`/reservas/${id}`)).body;
const post = (id: string, ruta: string, d: object = {}, s: S = admin) => api(s).post(`/reservas/${id}/${ruta}`, d);
const autorizada = async (zonaId: string, extra: object = {}) => {
  const r = await reserva(zonaId, extra);
  expect((await post(r.id, 'autorizar')).status).toBe(201);
  return r;
};

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADORA' | 'ASISTENTE' | 'CONTADORA' | 'OPERACIONES' | 'CONSEJO'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id, email: u.email };
  };
  admin = await mk('rs-admin', A, 'ADMINISTRADORA');
  adminB = await mk('rs-adminb', B, 'ADMINISTRADORA');
  asistente = await mk('rs-asistente', A, 'ASISTENTE');
  contadora = await mk('rs-contadora', A, 'CONTADORA');
  operaciones = await mk('rs-operaciones', A, 'OPERACIONES');
  consejo = await mk('rs-consejo', A, 'CONSEJO');
  libre = (await api(admin).post('/reservas/zonas', { ...zonaBase, nombre: 'Salón comunal' })).body.id;
  conCobro = (await api(admin).post('/reservas/zonas', { ...zonaBase, nombre: 'Salón social con cobro', tarifa: '100.000', deposito: '200.000' })).body.id;
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.resNotificacion.deleteMany({ where: enC });
  await e.owner.resNovedad.deleteMany({ where: enC });
  await e.owner.resEvento.deleteMany({ where: enC });
  await e.owner.resPago.deleteMany({ where: enC });
  await e.owner.resBloqueo.deleteMany({ where: enC });
  await e.owner.resReserva.deleteMany({ where: enC });
  await e.owner.resZona.deleteMany({ where: enC });
  await e.owner.mantAlerta.deleteMany({ where: enC });
  await e.owner.mantEvento.deleteMany({ where: enC });
  await e.owner.mantOrden.deleteMany({ where: enC });
  await e.owner.mantActivo.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('REQ-016 · zonas (CA-01)', () => {
  it('configura una zona y rechaza aforo, horario, duración, anticipación y tarifa inválidos', async () => {
    const lista = (await api(admin).get('/reservas/zonas')).body as { nombre: string; tarifa: string; deposito: string }[];
    expect(lista.find((z) => z.nombre === 'Salón social con cobro')).toMatchObject({ tarifa: '100000', deposito: '200000' });
    const malo = (extra: object) => api(admin).post('/reservas/zonas', { ...zonaBase, nombre: `Zona mala ${++seq}`, ...extra });
    const casos: [object, string][] = [
      [{ capacidad: 0 }, 'Aforo inválido'], [{ horaApertura: '22:00', horaCierre: '08:00' }, 'Horario inválido'], [{ duracionMaxMin: 30 }, 'Duración inválida'],
      [{ anticipacionMaxDias: 0 }, 'Anticipación inválida'], [{ tarifa: 'abc' }, 'Tarifa inválida'],
    ];
    for (const [extra, msg] of casos) {
      const r = await malo(extra);
      expect(r.status).toBe(409);
      expect(JSON.stringify(r.body)).toContain(msg);
    }
    expect((await malo({ horaApertura: '25:00' })).status).toBe(400);
    expect((await api(admin).post('/reservas/zonas', { ...zonaBase, nombre: 'Salón comunal' })).status).toBe(409);
    expect((await api(operaciones).post('/reservas/zonas', { ...zonaBase, nombre: 'Intento' })).status).toBe(403);
    const act = await api(admin).patch(`/reservas/zonas/${libre}`, { capacidad: 40 });
    expect(act.status).toBe(200);
    expect(((await api(admin).get('/reservas/zonas')).body as { id: string; capacidad: number }[]).find((z) => z.id === libre)?.capacidad).toBe(40);
    await api(admin).patch(`/reservas/zonas/${libre}`, { capacidad: 30 });
  });
});

describe('REQ-016 · solicitudes y disponibilidad (CA-02)', () => {
  it('radica con consecutivo, expediente del área 01 y notificación; reintentar con la misma clave no duplica', async () => {
    const antes = e.mailer.enviados.length;
    const body = solicitud(libre, { fecha: enDias(5), claveIdempotencia: 'clave-idem-0001' });
    const r1 = await api(asistente).post('/reservas', body);
    expect(r1.status).toBe(201);
    expect(r1.body).toMatchObject({ mensaje: 'Solicitud radicada', estado: 'PENDIENTE', repetida: false });
    expect(r1.body.codigo).toMatch(/^RES-\d{4}$/);
    const r2 = await api(asistente).post('/reservas', body);
    expect(r2.body).toMatchObject({ id: r1.body.id, repetida: true });
    expect(await e.owner.resReserva.count({ where: { condominioId: A, claveIdempotencia: 'clave-idem-0001' } })).toBe(1);
    const d = await detalle(r1.body.id);
    expect(await e.owner.expedienteDigital.findFirstOrThrow({ where: { id: d.expedienteDigitalId } })).toMatchObject({ area: '01' });
    expect(e.mailer.enviados.slice(antes).filter((m) => m.asunto.includes(r1.body.codigo))).toHaveLength(1);
    expect(d).toMatchObject({ fecha: enDias(5), horaInicio: '14:00', horaFin: '18:00', estado: 'PENDIENTE', version: 1 });
  });

  it('valida horario, aforo, duración, anticipación, condiciones y datos', async () => {
    const intento = (extra: object) => api(asistente).post('/reservas', solicitud(libre, { fecha: enDias(6), ...extra }));
    const casos: [object, string][] = [
      [{ horaInicio: '06:00', horaFin: '09:00' }, 'Fuera del horario permitido'], [{ asistentes: 31 }, 'Aforo excedido'], [{ horaInicio: '14:00', horaFin: '14:30' }, 'Duración fuera de lo permitido'],
      [{ fecha: hoy() }, 'Fuera del plazo de anticipación'], [{ fecha: enDias(200) }, 'Fuera del plazo de anticipación'], [{ horaInicio: '18:00', horaFin: '14:00' }, 'Franja inválida'],
    ];
    for (const [extra, msg] of casos) {
      const r = await intento(extra);
      expect(r.status).toBe(409);
      expect(JSON.stringify(r.body)).toContain(msg);
    }
    expect((await intento({ aceptoCondiciones: false })).status).toBe(400);
    expect((await intento({ zonaId: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
    expect((await api(operaciones).post('/reservas', solicitud(libre))).status).toBe(403);
  });

  it('las pendientes no garantizan disponibilidad; la aprobación evita cruces y admite franjas contiguas', async () => {
    const dia = enDias(12);
    const a = await reserva(libre, { fecha: dia, horaInicio: '10:00', horaFin: '14:00' });
    const b = await reserva(libre, { fecha: dia, horaInicio: '13:00', horaFin: '16:00' });
    const c = await reserva(libre, { fecha: dia, horaInicio: '14:00', horaFin: '17:00' });
    const disp = (await api(asistente).get(`/reservas/disponibilidad?zonaId=${libre}&fecha=${dia}`)).body;
    expect(disp.ocupado.filter((o: { tipo: string }) => o.tipo === 'SOLICITUD')).toHaveLength(3);
    expect(disp.ocupado.every((o: { garantiza: boolean }) => !o.garantiza)).toBe(true);
    expect(JSON.stringify(disp)).not.toContain('Familia Prueba');
    expect((await post(a.id, 'autorizar')).status).toBe(201);
    const cruce = await post(b.id, 'autorizar');
    expect(cruce.status).toBe(409);
    expect(JSON.stringify(cruce.body)).toContain('Franja no disponible');
    expect((await post(c.id, 'autorizar')).status).toBe(201);
    const disp2 = (await api(asistente).get(`/reservas/disponibilidad?zonaId=${libre}&fecha=${dia}`)).body;
    expect(disp2.ocupado.filter((o: { garantiza: boolean }) => o.garantiza)).toHaveLength(2);
  });

  it('dos aprobaciones simultáneas de franjas superpuestas: solo una prospera', async () => {
    const dia = enDias(14);
    const a = await reserva(libre, { fecha: dia, horaInicio: '09:00', horaFin: '12:00' });
    const b = await reserva(libre, { fecha: dia, horaInicio: '10:00', horaFin: '13:00' });
    const rs = await Promise.all([post(a.id, 'autorizar'), post(b.id, 'autorizar')]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await e.owner.resReserva.count({ where: { condominioId: A, zonaId: libre, estado: 'AUTORIZADA', inicio: { gte: new Date(`${dia}T00:00:00Z`), lt: new Date(`${dia}T23:59:59Z`) } } })).toBe(1);
  });
});

describe('REQ-016 · autorizaciones (CA-03)', () => {
  it('rechazar exige motivo y queda en el historial; autorizar notifica y solo quien tiene aprobar decide', async () => {
    const r = await reserva(libre, { fecha: enDias(20) });
    expect((await post(r.id, 'rechazar', {}, admin)).status).toBe(400);
    expect((await post(r.id, 'autorizar', {}, asistente)).status).toBe(403);
    const antes = e.mailer.enviados.length;
    const ok = await post(r.id, 'rechazar', { motivo: 'Evento institucional ese día' }, admin);
    expect(ok.status).toBe(201);
    const d = await detalle(r.id);
    expect(d).toMatchObject({ estado: 'RECHAZADA', motivoDecision: 'Evento institucional ese día' });
    expect((d.eventos as { accion: string }[]).map((x) => x.accion)).toEqual(['RADICADA', 'RECHAZADA']);
    expect(e.mailer.enviados.slice(antes).some((m) => m.asunto.includes(r.codigo))).toBe(true);
    expect((await post(r.id, 'autorizar')).status).toBe(409);
    const a = await autorizada(libre, { fecha: enDias(21) });
    expect(await detalle(a.id)).toMatchObject({ estado: 'AUTORIZADA', decididoPor: expect.any(String) });
    expect((await detalle(a.id)).notificaciones.map((n: { evento: string; estado: string }) => `${n.evento}:${n.estado}`)).toEqual(expect.arrayContaining(['RADICADA:ENVIADA', 'AUTORIZADA:ENVIADA']));
  });
});

describe('REQ-016 · pagos y depósitos (CA-04)', () => {
  it('no autoriza con pago obligatorio sin validar; finanzas valida y la devolución exige soporte', async () => {
    const r = await reserva(conCobro, { fecha: enDias(25) });
    const d0 = await detalle(r.id);
    expect(d0.pagos.map((p: { concepto: string; importe: string; estado: string }) => `${p.concepto}:${p.importe}:${p.estado}`)).toEqual(['COBRO:100000:PENDIENTE', 'DEPOSITO:200000:PENDIENTE']);
    const sin = await post(r.id, 'autorizar');
    expect(sin.status).toBe(409);
    expect(JSON.stringify(sin.body)).toContain('Pago pendiente de validación');
    expect((await post(r.id, 'pagos/decision', { concepto: 'COBRO', decision: 'VALIDADO' }, contadora)).status).toBe(409);
    expect((await post(r.id, 'pagos', { concepto: 'COBRO', referencia: 'TRF-0001', soporte: 'comprobante-0001.pdf' }, asistente)).status).toBe(201);
    expect((await post(r.id, 'pagos', { concepto: 'DEPOSITO', referencia: 'TRF-0002' }, asistente)).status).toBe(201);
    expect((await post(r.id, 'pagos/decision', { concepto: 'COBRO', decision: 'VALIDADO' }, asistente)).status).toBe(403);
    expect((await post(r.id, 'pagos/decision', { concepto: 'COBRO', decision: 'VALIDADO' }, contadora)).status).toBe(201);
    expect((await post(r.id, 'autorizar')).status).toBe(409);
    expect((await post(r.id, 'pagos/decision', { concepto: 'DEPOSITO', decision: 'VALIDADO' }, contadora)).status).toBe(201);
    expect((await post(r.id, 'pagos/decision', { concepto: 'COBRO', decision: 'VALIDADO' }, contadora)).status).toBe(409);
    expect((await post(r.id, 'autorizar')).status).toBe(201);
    const d = await detalle(r.id);
    expect(d.pagosCompletos).toBe(true);
    expect(d.pagos[0]).toMatchObject({ referencia: 'TRF-0001', soporte: 'comprobante-0001.pdf', estado: 'VALIDADO' });
    // El depósito solo se devuelve con soporte y después de terminar o cancelar la reserva; el cobro nunca se duplica.
    expect((await post(r.id, 'pagos/decision', { concepto: 'DEPOSITO', decision: 'DEVUELTO', soporte: 'dev-1.pdf' }, contadora)).status).toBe(409);
    expect((await post(r.id, 'cancelar', { motivo: 'El residente desistió' })).status).toBe(201);
    expect((await post(r.id, 'pagos/decision', { concepto: 'DEPOSITO', decision: 'DEVUELTO' }, contadora)).status).toBe(409);
    expect((await post(r.id, 'pagos/decision', { concepto: 'COBRO', decision: 'DEVUELTO', soporte: 'x.pdf' }, contadora)).status).toBe(409);
    expect((await post(r.id, 'pagos/decision', { concepto: 'DEPOSITO', decision: 'DEVUELTO', soporte: 'dev-1.pdf' }, contadora)).status).toBe(201);
    expect(await e.owner.resPago.count({ where: { reservaId: r.id } })).toBe(2);
  });
});

describe('REQ-016 · cambios, bloqueos y notificaciones (CA-05)', () => {
  it('reprogramar conserva la original hasta confirmar; ante conflicto no se pierde', async () => {
    const dia = enDias(30);
    const a = await autorizada(libre, { fecha: dia, horaInicio: '09:00', horaFin: '11:00' });
    expect((await post(a.id, 'reprogramar', { fecha: dia, horaInicio: '15:00', horaFin: '17:00' }, asistente)).status).toBe(400);
    await autorizada(libre, { fecha: dia, horaInicio: '12:00', horaFin: '14:00' });
    const choque = await post(a.id, 'reprogramar', { fecha: dia, horaInicio: '13:00', horaFin: '15:00', motivo: 'Cambio de plan' }, asistente);
    expect(choque.status).toBe(409);
    expect(JSON.stringify(choque.body)).toContain('Franja no disponible');
    expect((await post(a.id, 'reprogramar', { fecha: dia, horaInicio: '15:00', horaFin: '17:00', motivo: 'Cambio de plan' }, asistente)).status).toBe(201);
    let d = await detalle(a.id);
    expect(d).toMatchObject({ horaInicio: '09:00', horaFin: '11:00', version: 1, reprogramacion: { horaInicio: '15:00', horaFin: '17:00' } });
    // Otra reserva toma la franja propuesta antes de confirmar: la original sigue intacta.
    await autorizada(libre, { fecha: dia, horaInicio: '16:00', horaFin: '18:00' });
    const falla = await post(a.id, 'reprogramacion/confirmar');
    expect(falla.status).toBe(409);
    d = await detalle(a.id);
    expect(d).toMatchObject({ estado: 'AUTORIZADA', horaInicio: '09:00', horaFin: '11:00', version: 1 });
    expect((await post(a.id, 'reprogramacion/descartar', { motivo: 'Sin cupo' }, asistente)).status).toBe(201);
    expect((await detalle(a.id)).reprogramacion).toBeNull();
    expect((await post(a.id, 'reprogramar', { fecha: dia, horaInicio: '18:00', horaFin: '20:00', motivo: 'Mejor la tarde' }, asistente)).status).toBe(201);
    expect((await post(a.id, 'reprogramacion/confirmar', {}, asistente)).status).toBe(403);
    expect((await post(a.id, 'reprogramacion/confirmar')).status).toBe(201);
    d = await detalle(a.id);
    expect(d).toMatchObject({ horaInicio: '18:00', horaFin: '20:00', version: 2, reprogramacion: null });
    expect((d.eventos as { accion: string }[]).map((x) => x.accion)).toEqual(expect.arrayContaining(['REPROGRAMACION_PROPUESTA', 'REPROGRAMACION_DESCARTADA', 'REPROGRAMADA']));
  });

  it('los bloqueos no desplazan reservas autorizadas; liberan la franja y registran el origen', async () => {
    const dia = enDias(35);
    await autorizada(libre, { fecha: dia, horaInicio: '10:00', horaFin: '12:00' });
    const choque = await api(admin).post('/reservas/bloqueos', { zonaId: libre, fecha: dia, horaInicio: '11:00', horaFin: '13:00', motivo: 'Pintura del salón', origen: 'MANTENIMIENTO' });
    expect(choque.status).toBe(409);
    expect(JSON.stringify(choque.body)).toContain('Franja no disponible');
    const ok = await api(admin).post('/reservas/bloqueos', { zonaId: libre, fecha: dia, horaInicio: '12:00', horaFin: '16:00', motivo: 'Pintura del salón', origen: 'MANTENIMIENTO' });
    expect(ok.status).toBe(201);
    const nueva = await reserva(libre, { fecha: dia, horaInicio: '13:00', horaFin: '15:00' });
    expect((await post(nueva.id, 'autorizar')).status).toBe(409);
    const disp = (await api(asistente).get(`/reservas/disponibilidad?zonaId=${libre}&fecha=${dia}`)).body;
    expect(disp.ocupado.some((o: { tipo: string }) => o.tipo === 'BLOQUEO')).toBe(true);
    expect((await api(operaciones).post('/reservas/bloqueos', { zonaId: libre, fecha: dia, horaInicio: '19:00', horaFin: '20:00', motivo: 'Intento', origen: 'OTRO' })).status).toBe(403);
    expect((await api(admin).post(`/reservas/bloqueos/${ok.body.id}/liberar`)).status).toBe(201);
    expect((await post(nueva.id, 'autorizar')).status).toBe(201);
    expect((await api(admin).post(`/reservas/bloqueos/${ok.body.id}/liberar`)).status).toBe(409);
  });

  it('cancelar exige motivo y notifica; los recordatorios se envían una sola vez', async () => {
    const a = await autorizada(libre, { fecha: enDias(40) });
    expect((await post(a.id, 'cancelar', {})).status).toBe(400);
    const antes = e.mailer.enviados.length;
    expect((await post(a.id, 'cancelar', { motivo: 'Reunión cancelada' })).status).toBe(201);
    expect(e.mailer.enviados.slice(antes).some((m) => m.asunto.includes(a.codigo) && m.asunto.includes('cancelada'))).toBe(true);
    expect((await post(a.id, 'cancelar', { motivo: 'Otra vez' })).status).toBe(409);
    const prox = await autorizada(libre, { fecha: enDias(41) });
    // Se acerca el día de uso: la reserva queda dentro de las próximas 24 horas.
    await e.owner.resReserva.update({ where: { id: prox.id }, data: { inicio: new Date(Date.now() + 3 * 3_600_000), fin: new Date(Date.now() + 5 * 3_600_000) } });
    const r1 = await api(admin).post('/reservas/recordatorios/procesar');
    expect(r1.status).toBe(201);
    expect(r1.body.reservas).toBeGreaterThanOrEqual(1);
    const enviados = e.mailer.enviados.length;
    const r2 = await api(admin).post('/reservas/recordatorios/procesar');
    expect(r2.body.reservas).toBe(0);
    expect(e.mailer.enviados.length).toBe(enviados);
    expect((await api(asistente).post('/reservas/recordatorios/procesar')).status).toBe(403);
  });
});

describe('REQ-016 · indicadores (CA-06)', () => {
  it('la ocupación efectiva concilia con las reservas de origen y excluye las canceladas', async () => {
    const z = (await api(admin).post('/reservas/zonas', { ...zonaBase, nombre: 'Gimnasio', horaApertura: '06:00', horaCierre: '22:00', duracionMaxMin: 120, anticipacionMinDias: 0 })).body.id as string;
    const dia = enDias(50);
    await autorizada(z, { fecha: dia, horaInicio: '08:00', horaFin: '10:00' });
    await autorizada(z, { fecha: dia, horaInicio: '10:00', horaFin: '11:30' });
    const c = await autorizada(z, { fecha: dia, horaInicio: '12:00', horaFin: '14:00' });
    await post(c.id, 'cancelar', { motivo: 'No asistirán' });
    await reserva(z, { fecha: dia, horaInicio: '16:00', horaFin: '18:00' });
    const t = (await api(admin).get(`/reservas/tablero?desde=${dia}&hasta=${dia}`)).body;
    const zona = t.porZona.find((x: { zonaId: string }) => x.zonaId === z);
    expect(zona).toMatchObject({ solicitudes: 4, reservas: 2, canceladas: 1, horasOcupadas: 3.5, horasHabilitadas: 16 });
    expect(zona.ocupacion).toBe(21.9);
    expect(t.porEstado).toMatchObject({ AUTORIZADA: 2, CANCELADA: 1, PENDIENTE: 1 });
    const enBd = await e.owner.resReserva.count({ where: { condominioId: A, zonaId: z, estado: 'AUTORIZADA' } });
    expect(enBd).toBe(zona.reservas);
    const vacio = (await api(admin).get(`/reservas/tablero?desde=${enDias(300)}&hasta=${enDias(300)}`)).body;
    expect(vacio.porZona.find((x: { zonaId: string }) => x.zonaId === z).solicitudes).toBe(0);
    const cal = await api(admin).get(`/reservas/calendario?desde=${dia}&hasta=${dia}`);
    expect(cal.body.dias[0].reservas.every((r: { estado: string }) => r.estado !== 'CANCELADA')).toBe(true);
    const xls = await api(admin).getBin(`/reservas/reportes/listado?zonaId=${z}`);
    expect(xls.status).toBe(200);
    expect(XLSX.read(xls.body as Buffer).SheetNames).toContain('Reservas');
    expect((await api(asistente).get('/reservas/reportes/listado')).status).toBe(403);
  });
});

describe('REQ-016 · seguridad, historial y auditoría (CA-07)', () => {
  it('exige permisos por rol y aísla copropiedades', async () => {
    const r = await reserva(libre, { fecha: enDias(60) });
    for (const s of [operaciones, consejo]) {
      expect((await api(s).get('/reservas')).status).toBe(403);
      expect((await api(s).get(`/reservas/${r.id}`)).status).toBe(403);
    }
    expect((await api(contadora).get(`/reservas/${r.id}`)).status).toBe(200);
    expect((await api(contadora).post('/reservas', solicitud(libre))).status).toBe(403);
    expect((await api(adminB, B).get(`/reservas/${r.id}`)).status).toBe(404);
    expect(((await api(adminB, B).get('/reservas')).body as unknown[]).length).toBe(0);
    expect((await api(adminB, B).post('/reservas', solicitud(libre))).status).toBe(404);
    expect((await api(adminB, B).get(`/reservas/disponibilidad?zonaId=${libre}&fecha=${enDias(60)}`)).status).toBe(404);
  });

  it('finaliza solo después del uso y registra novedades; el historial es de solo inserción', async () => {
    const a = await autorizada(libre, { fecha: enDias(70) });
    const antes = await post(a.id, 'finalizar');
    expect(antes.status).toBe(409);
    await e.owner.resReserva.update({ where: { id: a.id }, data: { inicio: new Date(Date.now() - 5 * 3_600_000), fin: new Date(Date.now() - 3 * 3_600_000) } });
    expect((await post(a.id, 'novedades', { tipo: 'INCUMPLIMIENTO', descripcion: 'Superó el horario de cierre' }, asistente)).status).toBe(201);
    expect((await post(a.id, 'finalizar')).status).toBe(201);
    const d = await detalle(a.id);
    expect(d.estado).toBe('FINALIZADA');
    expect(d.novedades[0]).toMatchObject({ tipo: 'INCUMPLIMIENTO' });
    expect((await post(a.id, 'cancelar', { motivo: 'Tarde' })).status).toBe(409);
    for (const t of ['res_evento', 'res_novedad']) {
      await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; UPDATE ${t} SET condominio_id = condominio_id`)).rejects.toThrow();
      await expect(e.owner.$executeRawUnsafe(`SET ROLE zulu_app; DELETE FROM ${t}`)).rejects.toThrow();
    }
    for (const accion of ['reserva.radicada', 'reserva.autorizada', 'reserva.finalizada', 'reserva.novedad_registrada']) expect((await eventos(e, { condominioId: A, accion })).length).toBeGreaterThan(0);
  });
});
