/**
 * REQ-018 · Conciliación bancaria y tesorería. Cuentas, importación de extractos (CSV/Excel, duplicados, errores por fila), cruce automático y manual
 * contra recaudos y egresos, partidas pendientes, transferencias, conciliación con aprobación por otra persona, cierre con período bloqueado,
 * roles, aislamiento entre copropiedades y auditoría. Datos ficticios.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { bearer, crearCondominio, crearEntorno, crearUsuario, eventos, iniciarSesion, type Entorno } from './helpers/entorno';

type S = { token: string; id: string };
let e: Entorno;
let A: string;
let B: string;
let admin: S;
let contador: S;
let asistente: S;
let adminB: S;
let cuenta: string;
let cuenta2: string;
let rcVerificado: string;
let gastoEjec: string;

const api = (s: S, c = A) => {
  const con = (r: ReturnType<Entorno['http']['get']>) => r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    getBin: (p: string) => con(e.http.get(`/api/v1${p}`)).buffer(true).parse((res, cb) => { const x: Buffer[] = []; res.on('data', (d: Buffer) => x.push(d)); res.on('end', () => cb(null, Buffer.concat(x))); }),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
    patch: (p: string, d: object = {}) => con(e.http.patch(`/api/v1${p}`)).send(d),
    subirBuf: (p: string, buf: Buffer, nombre: string, campos: Record<string, string>) => {
      let r = con(e.http.post(`/api/v1${p}`)).attach('archivo', buf, { filename: nombre });
      for (const [k, v] of Object.entries(campos)) r = r.field(k, v);
      return r;
    },
    subir: (p: string, csv: string, campos: Record<string, string>, nombre = 'extracto.csv') => {
      let r = con(e.http.post(`/api/v1${p}`)).attach('archivo', Buffer.from(csv, 'utf8'), { filename: nombre, contentType: 'text/csv' });
      for (const [k, v] of Object.entries(campos)) r = r.field(k, v);
      return r;
    },
  };
};

const PERIODO = '2026-03';
const CSV = [
  'Fecha,Descripción,Referencia,Débito,Crédito',
  '05/03/2026,Consignación propietario,A1,,"580.000"',
  '06/03/2026,Pago proveedor aseo,E1,"200.000",',
  '10/03/2026,Consignación sin identificar,,,"150.000"',
  '12/03/2026,Gravamen 4x1000,,"1.000",',
  'xx,fila mala,,,"10"',
].join('\n');
const SALDOS = { periodo: PERIODO, saldoInicial: '1000000', saldoFinal: '1529000' }; // 1.000.000 + 580.000 − 200.000 + 150.000 − 1.000

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADOR' | 'CONTADOR' | 'ASISTENTE'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id };
  };
  admin = await mk('te-admin', A, 'ADMINISTRADOR');
  contador = await mk('te-contador', A, 'CONTADOR');
  asistente = await mk('te-asistente', A, 'ASISTENTE');
  adminB = await mk('te-adminb', B, 'ADMINISTRADOR');
  // Fixtures de otros módulos: un recaudo verificado y una ejecución de gasto (insertados como lo haría su módulo).
  rcVerificado = (await e.owner.recaudo.create({ data: { condominioId: A, numero: 7001, fechaPago: new Date('2026-03-04T12:00:00Z'), valor: '580000', medio: 'TRANSFERENCIA', estado: 'VERIFICADO', origen: 'MANUAL', creadoPor: admin.id } })).id;
  const pres = await e.owner.presupuesto.create({ data: { condominioId: A, vigencia: 2026, nombre: 'Presupuesto tesorería', estado: 'APROBADO', aprobadoPor: admin.id, aprobadoEn: new Date(), creadoPor: admin.id } });
  const rubro = await e.owner.presupuestoRubro.create({ data: { condominioId: A, presupuestoId: pres.id, codigo: 'T1', nombre: 'Aseo', inicial: '5000000', creadoPor: admin.id } });
  const dig = await e.owner.expedienteDigital.create({ data: { condominioId: A, area: '02', codigo: `GAS-T-${e.sufijo}`, titulo: 'Gasto tesorería', creadoPor: admin.id } });
  const sol = await e.owner.gastoSolicitud.create({ data: { condominioId: A, consecutivo: 1, codigo: 'GAS-0001', presupuestoId: pres.id, rubroId: rubro.id, concepto: 'Servicio de aseo', monto: '200000', fecha: new Date('2026-03-06T12:00:00Z'), estado: 'EJECUTADO', solicitanteId: admin.id, responsableId: admin.id, expedienteDigitalId: dig.id } });
  gastoEjec = (await e.owner.gastoMovimiento.create({ data: { condominioId: A, presupuestoId: pres.id, rubroId: rubro.id, solicitudId: sol.id, tipo: 'EJECUCION', importe: '200000', fecha: new Date('2026-03-06T12:00:00Z'), creadoPor: admin.id } })).id;
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.tesEvento.deleteMany({ where: enC });
  await e.owner.tesVinculo.deleteMany({ where: enC });
  await e.owner.tesPartida.deleteMany({ where: enC });
  await e.owner.tesMovimiento.deleteMany({ where: enC });
  await e.owner.tesExtracto.deleteMany({ where: enC });
  await e.owner.tesTransferencia.deleteMany({ where: enC });
  await e.owner.tesConciliacion.deleteMany({ where: enC });
  await e.owner.tesCuenta.deleteMany({ where: enC });
  await e.owner.gastoMovimiento.deleteMany({ where: enC });
  await e.owner.gastoSolicitud.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.owner.presupuestoRubro.deleteMany({ where: enC });
  await e.owner.presupuesto.deleteMany({ where: enC });
  await e.owner.recaudo.deleteMany({ where: enC });
  await e.cerrar();
});

const cuentaBase = { tipo: 'CORRIENTE', banco: 'Banco Ficticio', saldoInicial: '1000000', fechaSaldoInicial: '2026-01-01' };

describe('REQ-018 · cuentas', () => {
  it('crea cuentas, rechaza códigos repetidos y números completos', async () => {
    const r = await api(admin).post('/tesoreria/cuentas', { ...cuentaBase, codigo: 'BAN-1', nombre: 'Cuenta principal', ultimosDigitos: '1234' });
    expect(r.status).toBe(201);
    cuenta = r.body.id;
    cuenta2 = (await api(admin).post('/tesoreria/cuentas', { ...cuentaBase, tipo: 'AHORROS', codigo: 'BAN-2', nombre: 'Cuenta de reserva', saldoInicial: '0' })).body.id;
    expect((await api(admin).post('/tesoreria/cuentas', { ...cuentaBase, codigo: 'BAN-1', nombre: 'Repetida' })).status).toBe(409);
    expect((await api(admin).post('/tesoreria/cuentas', { ...cuentaBase, codigo: 'BAN-9', nombre: 'Número largo', ultimosDigitos: '123456789' })).status).toBe(400);
    const lista = (await api(contador).get('/tesoreria/cuentas')).body as { codigo: string; saldoBanco: string }[];
    expect(lista.find((c) => c.codigo === 'BAN-1')?.saldoBanco).toBe('1000000.00');
  });
  it('un asistente no accede a la tesorería (segregación de funciones)', async () => {
    expect((await api(asistente).get('/tesoreria/cuentas')).status).toBe(403);
    expect((await api(asistente).post('/tesoreria/cuentas', { ...cuentaBase, codigo: 'X', nombre: 'No' })).status).toBe(403);
  });
});

describe('REQ-018 · extractos', () => {
  it('importa, reporta filas con error y cuadra contra los saldos', async () => {
    const r = await api(contador).subir(`/tesoreria/cuentas/${cuenta}/extractos`, CSV, SALDOS);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ importadas: 4, duplicadas: 0, cuadra: true });
    expect(r.body.errores).toEqual([{ fila: 6, motivo: 'Fecha no válida' }]);
  });
  it('rechaza el mismo archivo y detecta duplicados en un archivo distinto', async () => {
    expect((await api(contador).subir(`/tesoreria/cuentas/${cuenta}/extractos`, CSV, SALDOS)).status).toBe(409);
    const otro = `${CSV}\n05/03/2026,Consignación propietario,A1,,"580.000"`; // idéntica a la primera pero con otro ordinal → nueva
    const r2 = await api(contador).subir(`/tesoreria/cuentas/${cuenta}/extractos`, otro, { ...SALDOS, saldoInicial: '0', saldoFinal: '0' }, 'otro.csv');
    expect(r2.status).toBe(201);
    expect(r2.body).toMatchObject({ importadas: 1, duplicadas: 4 });
  });
  it('rechaza fechas fuera del período, formatos inválidos y archivos sin columnas', async () => {
    const fuera = await api(contador).subir(`/tesoreria/cuentas/${cuenta}/extractos`, 'Fecha,Descripción,Valor\n05/04/2026,Otro mes,"1.000"', { ...SALDOS, saldoFinal: '0' }, 'abril.csv');
    expect(fuera.status).toBe(409);
    const sinCols = await api(contador).subir(`/tesoreria/cuentas/${cuenta}/extractos`, 'a,b\n1,2', SALDOS, 'raro.csv');
    expect(sinCols.status).toBe(400);
    const txt = await api(contador).subir(`/tesoreria/cuentas/${cuenta}/extractos`, 'x', SALDOS, 'nota.txt');
    expect(txt.status).toBe(400);
  });
  it('lee también archivos Excel', async () => {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([['Fecha', 'Descripción', 'Valor'], ['2026-03-20', 'Abono Excel', 75000]]), 'Hoja1');
    const buf = XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const r = await api(contador).subirBuf(`/tesoreria/cuentas/${cuenta2}/extractos`, buf, 'extracto.xlsx', { periodo: PERIODO, saldoInicial: '0', saldoFinal: '75000' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ importadas: 1, cuadra: true });
  });
});

describe('REQ-018 · cruces y partidas', () => {
  let movs: { id: string; descripcion: string; estado: string; valor: string; vinculo: { id: string; tipoOrigen: string; origenId: string | null; automatico: boolean } | null }[];
  const cargar = async () => { movs = (await api(contador).get(`/tesoreria/movimientos?cuentaId=${cuenta}&periodo=${PERIODO}`)).body; };
  const mov = (txt: string) => movs.find((m) => m.descripcion.includes(txt))!;

  it('concilia automáticamente solo lo que tiene un único candidato', async () => {
    await cargar();
    const r = await api(contador).post('/tesoreria/conciliacion-automatica', { cuentaId: cuenta, periodo: PERIODO });
    expect(r.status).toBe(201);
    // El recaudo de 580.000 y la ejecución de gasto de 200.000 tienen un único candidato; el segundo depósito de 580.000 (repetido en otro archivo) ya no.
    expect(r.body.cruzados).toBe(2);
    await cargar();
    expect(movs.filter((m) => m.descripcion.includes('Consignación propietario')).map((m) => m.estado).sort()).toEqual(['CONCILIADO', 'PENDIENTE']);
    expect(mov('Pago proveedor').estado).toBe('CONCILIADO');
    expect(mov('sin identificar').estado).toBe('PENDIENTE');
  });
  it('no permite cruzar el mismo recaudo dos veces ni con valor distinto', async () => {
    await cargar();
    const dup = movs.filter((m) => m.descripcion.includes('Consignación propietario'));
    expect(dup.length).toBe(2);
    const libre = dup.find((m) => m.estado === 'PENDIENTE')!;
    expect((await api(contador).post(`/tesoreria/movimientos/${libre.id}/vincular`, { tipoOrigen: 'RECAUDO', origenId: rcVerificado })).status).toBe(409);
    const otro = mov('sin identificar');
    expect((await api(contador).post(`/tesoreria/movimientos/${otro.id}/vincular`, { tipoOrigen: 'RECAUDO', origenId: rcVerificado })).status).toBe(409);
  });
  it('un egreso ya cruzado no admite otro cruce y los cruces manuales exigen explicación', async () => {
    await cargar();
    const egreso = mov('Pago proveedor');
    expect((await api(contador).post(`/tesoreria/movimientos/${egreso.id}/vincular`, { tipoOrigen: 'GASTO', origenId: gastoEjec })).status).toBe(409);
    expect(egreso.vinculo).toMatchObject({ tipoOrigen: 'GASTO', origenId: gastoEjec, automatico: true });
    const gmf = mov('Gravamen');
    expect((await api(contador).post(`/tesoreria/movimientos/${gmf.id}/vincular`, { tipoOrigen: 'MANUAL', nota: 'corta' })).status).toBe(400);
    expect((await api(contador).post(`/tesoreria/movimientos/${gmf.id}/vincular`, { tipoOrigen: 'MANUAL', nota: 'Gravamen financiero 4x1000 del mes' })).status).toBe(201);
  });
  it('registra partidas pendientes con consecutivo y las resuelve con motivo', async () => {
    await cargar();
    const sinId = mov('sin identificar');
    const p = await api(contador).post('/tesoreria/partidas', { cuentaId: cuenta, movimientoId: sinId.id, tipo: 'DEPOSITO_NO_IDENTIFICADO', descripcion: 'Consignación sin identificar del 10 de marzo' });
    expect(p.status).toBe(201);
    expect(p.body.codigo).toBe('PP-0001');
    expect((await api(contador).post(`/tesoreria/partidas/${p.body.id}/resolver`, { resolucion: '' })).status).toBe(400);
    const abiertas = (await api(contador).get(`/tesoreria/partidas?cuentaId=${cuenta}&estado=ABIERTA`)).body;
    expect(abiertas).toHaveLength(1);
  });
});

describe('REQ-018 · transferencias', () => {
  it('registra una transferencia idempotente entre cuentas distintas', async () => {
    const d = { cuentaOrigenId: cuenta, cuentaDestinoId: cuenta2, valor: '50.000', fecha: '2026-04-02', claveIdempotencia: 'transf-prueba-1' };
    expect((await api(admin).post('/tesoreria/transferencias', { ...d, cuentaDestinoId: cuenta })).status).toBe(400);
    const r1 = await api(admin).post('/tesoreria/transferencias', d);
    expect(r1.status).toBe(201);
    const r2 = await api(admin).post('/tesoreria/transferencias', d);
    expect(r2.body).toMatchObject({ id: r1.body.id, repetida: true });
    expect((await api(admin).get('/tesoreria/transferencias')).body).toHaveLength(1);
  });
});

describe('REQ-018 · conciliación, aprobación y cierre', () => {
  let conc: string;
  it('no permite enviar con extractos que no cuadran en el período', async () => {
    // El segundo extracto del período (saldos 0→0 con un movimiento) descuadra la cuenta: se bloquea el envío.
    const r = await api(contador).post('/tesoreria/conciliaciones', { cuentaId: cuenta, periodo: PERIODO });
    expect(r.status).toBe(201);
    conc = r.body.id;
    expect(r.body.estado).toBe('BORRADOR');
    expect(r.body.puedeEnviar).toBe(false);
    expect((await api(contador).post(`/tesoreria/conciliaciones/${conc}/enviar`)).status).toBe(409);
  });
  it('cuenta limpia: envía, el preparador no aprueba, otra persona aprueba y cierra', async () => {
    const lim = (await api(contador).post('/tesoreria/conciliaciones', { cuentaId: cuenta2, periodo: PERIODO })).body;
    expect(lim.bloqueos).toEqual(['1 movimiento(s) sin conciliar ni partida']);
    const mv = (await api(contador).get(`/tesoreria/movimientos?cuentaId=${cuenta2}&periodo=${PERIODO}`)).body[0];
    expect((await api(contador).post(`/tesoreria/movimientos/${mv.id}/vincular`, { tipoOrigen: 'MANUAL', nota: 'Abono de prueba justificado a mano' })).status).toBe(201);
    expect((await api(contador).post(`/tesoreria/conciliaciones/${lim.id}/enviar`)).status).toBe(201);
    expect((await api(contador).post(`/tesoreria/conciliaciones/${lim.id}/aprobar`)).status).toBe(403); // misma persona
    expect((await api(admin).post(`/tesoreria/conciliaciones/${lim.id}/aprobar`)).status).toBe(201);
    expect((await api(admin).post(`/tesoreria/conciliaciones/${lim.id}/cerrar`)).status).toBe(201);
    const det = (await api(admin).get(`/tesoreria/conciliaciones/${lim.id}`)).body;
    expect(det.estado).toBe('CERRADA');
    expect(det.eventos.map((x: { accion: string }) => x.accion)).toEqual(['ABIERTA', 'ENVIAR', 'APROBAR', 'CERRAR']);
  });
  it('un período cerrado queda bloqueado: no admite cruces, extractos ni transferencias', async () => {
    const mv = (await api(contador).get(`/tesoreria/movimientos?cuentaId=${cuenta2}&periodo=${PERIODO}`)).body[0];
    const deshacer = await api(admin).post(`/tesoreria/vinculos/${mv.vinculo.id}/deshacer`, { motivo: 'Intento tras el cierre' });
    expect(deshacer.status).toBe(409);
    expect(deshacer.body.message).toBe('Período cerrado');
    const t = await api(admin).post('/tesoreria/transferencias', { cuentaOrigenId: cuenta, cuentaDestinoId: cuenta2, valor: '1000', fecha: '2026-03-15' });
    expect(t.status).toBe(409);
    const x = await api(contador).subir(`/tesoreria/cuentas/${cuenta2}/extractos`, 'Fecha,Descripción,Valor\n2026-03-21,Tardío,"2.000"', { periodo: PERIODO, saldoInicial: '75000', saldoFinal: '77000' }, 'tardio.csv');
    expect(x.status).toBe(409);
  });
  it('la base de datos también rechaza movimientos en un período cerrado', async () => {
    await expect(e.owner.tesMovimiento.create({ data: { condominioId: A, cuentaId: cuenta2, extractoId: (await e.owner.tesExtracto.findFirstOrThrow({ where: { cuentaId: cuenta2 } })).id, fecha: new Date('2026-03-25'), descripcion: 'Directo', valor: '5', huella: 'h'.repeat(64) } })).rejects.toThrow(/Período cerrado/);
  });
  it('reabrir exige motivo y deja la conciliación en borrador', async () => {
    const lim = (await api(admin).get('/tesoreria/conciliaciones')).body.find((c: { cuentaId: string }) => c.cuentaId === cuenta2);
    expect((await api(admin).post(`/tesoreria/conciliaciones/${lim.id}/reabrir`, {})).status).toBe(400);
    expect((await api(admin).post(`/tesoreria/conciliaciones/${lim.id}/reabrir`, { motivo: 'Corrección autorizada' })).status).toBe(201);
    expect((await api(admin).get(`/tesoreria/conciliaciones/${lim.id}`)).body.estado).toBe('BORRADOR');
  });
});

describe('REQ-018 · tesorería, reportes, aislamiento y auditoría', () => {
  it('calcula saldos, ingresos, egresos, flujo y disponibilidad sin redondear a cero lo que no existe', async () => {
    const p = (await api(contador).get('/tesoreria/panel?desde=2026-03-01&hasta=2026-04-30')).body;
    const c1 = p.cuentas.find((c: { codigo: string }) => c.codigo === 'BAN-1');
    expect(c1.ingresos).toBe('1310000.00'); // 580.000 + 580.000 (segundo depósito idéntico) + 150.000
    expect(c1.egresos).toBe('201000.00'); // 200.000 + 1.000 (gravamen)
    expect(c1.saldoActual).toBe('2109000.00'); // 1.000.000 + 1.310.000 − 201.000
    expect(p.flujo[0].periodo).toBe(PERIODO);
    expect(p.disponibilidad.disponible).toBeDefined();
  });
  it('exporta Excel con las hojas de tesorería y audita la exportación', async () => {
    const r = await api(contador).getBin('/tesoreria/reportes/tesoreria?desde=2026-03-01&hasta=2026-04-30');
    expect(r.status).toBe(200);
    const libro = XLSX.read(r.body as Buffer, { type: 'buffer' });
    expect(libro.SheetNames).toEqual(['Cuentas', 'Flujo de caja', 'Movimientos', 'Partidas abiertas', 'Conciliaciones']);
    expect((await api(asistente).getBin('/tesoreria/reportes/tesoreria')).status).toBe(403);
    expect((await eventos(e, { condominioId: A, accion: 'tesoreria.reporte_exportado' })).length).toBe(1);
  });
  it('otra copropiedad no ve ni toca las cuentas ni los movimientos', async () => {
    expect((await api(adminB, B).get('/tesoreria/cuentas')).body).toEqual([]);
    expect((await api(adminB, B).get(`/tesoreria/movimientos?cuentaId=${cuenta}`)).body).toEqual([]);
    expect((await api(adminB, B).post('/tesoreria/conciliaciones', { cuentaId: cuenta, periodo: PERIODO })).status).toBe(404);
    expect([403, 404]).toContain((await api(adminB, A).get('/tesoreria/cuentas')).status);
  });
  it('audita la creación de cuentas, la importación, los cruces y las decisiones', async () => {
    for (const accion of ['tesoreria.cuenta_creada', 'tesoreria.extracto_importado', 'tesoreria.movimiento_conciliado', 'tesoreria.cruce_automatico_ejecutado', 'tesoreria.partida_registrada', 'tesoreria.conciliacion_aprobada', 'tesoreria.conciliacion_cerrada', 'tesoreria.conciliacion_reabierta']) {
      expect((await eventos(e, { condominioId: A, accion })).length, accion).toBeGreaterThan(0);
    }
  });
});
