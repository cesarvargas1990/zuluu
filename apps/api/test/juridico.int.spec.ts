/**
 * REQ-008 · Gestión jurídica. Cubre CA-01 a CA-07: consecutivo, abogados y reasignación,
 * actuaciones, estados y cierre, agenda de vencimientos, documentos, cartera de solo lectura,
 * visibilidad por asignación y aislamiento entre copropiedades. Datos ficticios.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  bearer,
  crearCondominio,
  crearEntorno,
  crearUsuario,
  eventos,
  iniciarSesion,
  type Entorno,
} from './helpers/entorno';

type S = { token: string; id: string };
let e: Entorno;
let A: string;
let B: string;
let admin: S;
let adminB: S;
let asesor1: S;
let asesor2: S;
let asesorSinFicha: S;
let contadora: S;
let abogado1: string;
let abogado2: string;
let abogadoExterno: string;
let unidadA: string;
let unidadB: string;
let obligacionA: string;
let obligacionB: string;

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const enDias = (n: number) => {
  const [a, m, d] = hoy().split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};

const cliente = (s: S, c: string) => {
  const con = (r: ReturnType<Entorno['http']['get']>) =>
    r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    getBin: (p: string) =>
      con(e.http.get(`/api/v1${p}`))
        .buffer(true)
        .parse((res, cb) => {
          const partes: Buffer[] = [];
          res.on('data', (x: Buffer) => partes.push(x));
          res.on('end', () => cb(null, Buffer.concat(partes)));
        }),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
    patch: (p: string, d: object = {}) => con(e.http.patch(`/api/v1${p}`)).send(d),
    borrar: (p: string) => con(e.http.delete(`/api/v1${p}`)),
    subir: (p: string, archivo: Buffer, nombre: string, mime: string, campos: Record<string, string>) => {
      let r = con(e.http.post(`/api/v1${p}`));
      for (const [k, v] of Object.entries(campos)) r = r.field(k, v);
      return r.attach('archivo', archivo, { filename: nombre, contentType: mime });
    },
  };
};

const datos = (extra: object = {}) => ({ tipo: 'COBRO', asunto: 'Cobro jurídico ficticio', ...extra });
async function expediente(s: S = admin, extra: object = {}) {
  const r = await cliente(s, A).post('/juridico/expedientes', datos(extra));
  if (r.status !== 201) throw new Error(`expediente ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string; numero: number; codigo: string; estado: string; expedienteDigitalId: string };
}
const detalle = async (s: S, id: string, c = A) => cliente(s, c).get(`/juridico/expedientes/${id}`);
async function nuevoAbogado(s: S, extra: object) {
  const r = await cliente(s, A).post('/juridico/abogados', extra);
  if (r.status !== 201) throw new Error(`abogado ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body.id as string;
}

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (
    alias: string,
    condominioId: string,
    rol: 'ADMINISTRADORA' | 'ASESOR_JURIDICO' | 'CONTADORA',
  ): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: rol !== 'ASESOR_JURIDICO' || true });
    return { ...(await iniciarSesion(e, u)), id: u.id };
  };
  admin = await mk('jur-admin', A, 'ADMINISTRADORA');
  adminB = await mk('jur-adminb', B, 'ADMINISTRADORA');
  asesor1 = await mk('jur-asesor1', A, 'ASESOR_JURIDICO');
  asesor2 = await mk('jur-asesor2', A, 'ASESOR_JURIDICO');
  asesorSinFicha = await mk('jur-asesor-sin-ficha', A, 'ASESOR_JURIDICO');
  contadora = await mk('jur-contadora', A, 'CONTADORA');
  abogado1 = await nuevoAbogado(admin, { nombre: 'Abogada Uno', identificacion: 'ID-001', tipo: 'INTERNO', usuarioId: asesor1.id, tarjetaProfesional: 'TP-1' });
  abogado2 = await nuevoAbogado(admin, { nombre: 'Abogado Dos', identificacion: 'ID-002', tipo: 'EXTERNO', usuarioId: asesor2.id });
  abogadoExterno = await nuevoAbogado(admin, { nombre: 'Abogado Externo', identificacion: 'ID-003', tipo: 'EXTERNO' });
  unidadA = (await e.owner.unidadPrivada.create({ data: { condominioId: A, codigo: 'Villa 12', tipo: 'VILLA' } })).id;
  unidadB = (await e.owner.unidadPrivada.create({ data: { condominioId: B, codigo: 'Villa 99', tipo: 'VILLA' } })).id;
  const mkObl = async (c: string, unidadId: string, numero: number) =>
    (await e.owner.obligacion.create({
      data: { condominioId: c, numero, unidadId, concepto: 'CUOTA_ADMINISTRACION', periodo: '2026-09', fechaEmision: new Date('2026-09-01'), fechaVencimiento: new Date('2026-09-10'), valor: 550000, creadoPor: admin.id },
    })).id;
  obligacionA = await mkObl(A, unidadA, 1);
  obligacionB = await mkObl(B, unidadB, 1);
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.obligacionJuridica.deleteMany({ where: enC });
  await e.owner.actuacionJuridica.deleteMany({ where: enC });
  await e.owner.asignacionAbogado.deleteMany({ where: enC });
  await e.owner.expedienteJuridico.deleteMany({ where: enC });
  await e.owner.abogado.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('REQ-008 · expedientes (CA-01)', () => {
  it('genera consecutivo único, estado ABIERTO, expediente digital vinculado y lo lista', async () => {
    const a = await expediente(admin, { asunto: 'Mora de la Villa 12', unidadId: unidadA });
    const b = await expediente(admin, { tipo: 'CONVIVENCIA', asunto: 'Ruido nocturno' });
    expect(a.codigo).toMatch(/^JUR-\d{4}$/);
    expect(b.numero).toBe(a.numero + 1);
    expect(a.estado).toBe('ABIERTO');
    const digital = await e.owner.expedienteDigital.findFirstOrThrow({ where: { id: a.expedienteDigitalId } });
    expect(digital).toMatchObject({ area: '04', confidencial: true, codigo: a.codigo, condominioId: A });
    const lista = await cliente(admin, A).get('/juridico/expedientes?buscar=Mora');
    expect(lista.status).toBe(200);
    expect((lista.body as { id: string }[]).map((x) => x.id)).toEqual([a.id]);
    const porTipo = await cliente(admin, A).get('/juridico/expedientes?tipo=CONVIVENCIA');
    expect((porTipo.body as { id: string }[]).some((x) => x.id === b.id)).toBe(true);
    expect((porTipo.body as { id: string }[]).some((x) => x.id === a.id)).toBe(false);
    const porCodigo = await cliente(admin, A).get(`/juridico/expedientes?buscar=${a.codigo}`);
    expect((porCodigo.body as { id: string }[]).map((x) => x.id)).toEqual([a.id]);
  });

  it('el consecutivo no se repite con creaciones simultáneas', async () => {
    const r = await Promise.all(Array.from({ length: 5 }, (_, i) => expediente(admin, { asunto: `Concurrente ${i + 1}` })));
    expect(new Set(r.map((x) => x.numero)).size).toBe(5);
  });

  it('rechaza datos incompletos o de otra copropiedad', async () => {
    expect((await cliente(admin, A).post('/juridico/expedientes', { tipo: 'COBRO', asunto: ' ' })).status).toBe(400);
    expect((await cliente(admin, A).post('/juridico/expedientes', { tipo: 'INVENTADO', asunto: 'Asunto válido' })).status).toBe(400);
    expect((await cliente(admin, A).post('/juridico/expedientes', datos({ unidadId: unidadB }))).status).toBe(404);
    expect((await cliente(admin, A).post('/juridico/expedientes', datos({ obligacionCarteraId: obligacionB }))).status).toBe(404);
  });

  it('un perfil sin permiso del área jurídica no entra', async () => {
    expect((await cliente(contadora, A).get('/juridico/expedientes')).status).toBe(403);
    expect((await cliente(contadora, A).post('/juridico/expedientes', datos())).status).toBe(403);
  });
});

describe('REQ-008 · abogados y asignaciones (CA-02)', () => {
  it('valida identificación única, usuario con membresía y abogado activo', async () => {
    expect((await cliente(admin, A).post('/juridico/abogados', { nombre: 'Repetido', identificacion: 'ID-001', tipo: 'EXTERNO' })).status).toBe(409);
    expect((await cliente(admin, A).post('/juridico/abogados', { nombre: 'Sin membresía', identificacion: 'ID-777', tipo: 'INTERNO', usuarioId: adminB.id })).status).toBe(404);
    const inactivo = await nuevoAbogado(admin, { nombre: 'Inactivo', identificacion: 'ID-888', tipo: 'EXTERNO' });
    expect((await cliente(admin, A).patch(`/juridico/abogados/${inactivo}`, { activo: false })).status).toBe(200);
    const exp = await expediente();
    expect((await cliente(admin, A).post(`/juridico/expedientes/${exp.id}/asignaciones`, { abogadoId: inactivo, motivo: 'Prueba' })).status).toBe(409);
    const lista = await cliente(admin, A).get('/juridico/abogados');
    expect((lista.body as { identificacion: string }[]).map((x) => x.identificacion)).toEqual(expect.arrayContaining(['ID-001', 'ID-002', 'ID-003']));
  });

  it('reasignar conserva el historial y revoca el acceso anterior, también a los documentos', async () => {
    const exp = await expediente(admin, { abogadoId: abogado1 });
    expect((await detalle(asesor1, exp.id)).status).toBe(200);
    expect((await detalle(asesor2, exp.id)).status).toBe(404);
    expect((await cliente(asesor2, A).get('/juridico/expedientes')).body).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: exp.id })]));
    expect((await cliente(asesor1, A).get(`/documentos/expedientes/${exp.expedienteDigitalId}`)).status).toBe(200);
    expect((await cliente(asesor2, A).get(`/documentos/expedientes/${exp.expedienteDigitalId}`)).status).toBe(403);

    const r = await cliente(admin, A).post(`/juridico/expedientes/${exp.id}/asignaciones`, { abogadoId: abogado2, motivo: 'Cambio de apoderado' });
    expect(r.status).toBe(201);
    const d = (await detalle(admin, exp.id)).body;
    expect(d.asignaciones).toHaveLength(2);
    const previa = d.asignaciones.find((x: { abogado: { id: string } }) => x.abogado.id === abogado1);
    const vigente = d.asignaciones.find((x: { abogado: { id: string } }) => x.abogado.id === abogado2);
    expect(previa.fin).not.toBeNull();
    expect(vigente.fin).toBeNull();
    expect(d.actuaciones.some((a: { tipo: string }) => a.tipo === 'ASIGNACION')).toBe(true);

    expect((await detalle(asesor1, exp.id)).status).toBe(404);
    expect((await cliente(asesor1, A).get(`/documentos/expedientes/${exp.expedienteDigitalId}`)).status).toBe(403);
    expect((await detalle(asesor2, exp.id)).status).toBe(200);
    expect((await cliente(asesor2, A).get(`/documentos/expedientes/${exp.expedienteDigitalId}`)).status).toBe(200);
  });

  it('un asesor crea expedientes solo si tiene ficha de abogado, y queda asignado', async () => {
    expect((await cliente(asesorSinFicha, A).post('/juridico/expedientes', datos())).status).toBe(403);
    const propio = await expediente(asesor1, { asunto: 'Creado por la abogada' });
    const d = (await detalle(asesor1, propio.id)).body;
    expect(d.asignaciones).toHaveLength(1);
    expect(d.asignaciones[0].abogado.id).toBe(abogado1);
    expect((await detalle(asesor2, propio.id)).status).toBe(404);
  });
});

describe('REQ-008 · actuaciones (CA-03)', () => {
  it('se ordenan cronológicamente con fecha, autor y tipo; no se editan ni se borran', async () => {
    const exp = await expediente(admin, { abogadoId: abogado1 });
    const url = `/juridico/expedientes/${exp.id}/actuaciones`;
    expect((await cliente(asesor1, A).post(url, { tipo: 'AUDIENCIA', fecha: '2026-11-20', descripcion: 'Audiencia de conciliación' })).status).toBe(201);
    expect((await cliente(asesor1, A).post(url, { tipo: 'DEMANDA', fecha: '2026-10-01', descripcion: 'Presentación de demanda', radicado: 'R-123' })).status).toBe(201);
    const d = (await detalle(asesor1, exp.id)).body;
    const manuales = d.actuaciones.filter((a: { tipo: string }) => a.tipo !== 'ASIGNACION');
    expect(manuales.map((a: { tipo: string }) => a.tipo)).toEqual(['DEMANDA', 'AUDIENCIA']);
    expect(manuales[0]).toMatchObject({ radicado: 'R-123', autorId: asesor1.id, autor: 'jur-asesor1', fecha: '2026-10-01' });
    expect((await cliente(asesor1, A).post(url, { tipo: 'CAMBIO_ESTADO', fecha: '2026-11-20', descripcion: 'Manual no permitido' })).status).toBe(400);
    expect((await cliente(asesor1, A).patch(`${url}/${manuales[0].id}`, { descripcion: 'x' })).status).toBe(404);
    expect((await cliente(asesor1, A).borrar(`${url}/${manuales[0].id}`)).status).toBe(404);
    expect((await cliente(asesor2, A).post(url, { tipo: 'OTRO', fecha: '2026-11-20', descripcion: 'No asignado' })).status).toBe(404);
  });
});

describe('REQ-008 · estados y cierre (CA-06)', () => {
  it('aplica transiciones, motivo obligatorio, pendientes y reapertura con aprobación', async () => {
    const exp = await expediente(admin, { abogadoId: abogado1 });
    const estado = (s: S, body: object) => cliente(s, A).post(`/juridico/expedientes/${exp.id}/estado`, body);
    expect((await estado(asesor1, { estado: 'EN_GESTION' })).status).toBe(400);
    expect((await estado(asesor1, { estado: 'ARCHIVADO', motivo: 'Salto inválido' })).status).toBe(409);
    expect((await estado(asesor1, { estado: 'EN_GESTION', motivo: 'Se inicia gestión' })).status).toBe(201);

    const o = await cliente(asesor1, A).post(`/juridico/expedientes/${exp.id}/obligaciones`, { titulo: 'Contestar requerimiento', fechaLimite: enDias(3) });
    expect(o.status).toBe(201);
    expect((await estado(asesor1, { estado: 'CERRADO', motivo: 'Terminado' })).status).toBe(400); // sin resultado
    const bloqueado = await estado(asesor1, { estado: 'CERRADO', motivo: 'Terminado', resultado: 'Pago total' });
    expect(bloqueado.status).toBe(409);
    expect(bloqueado.body.message).toContain('Existen obligaciones pendientes de resolución');
    const cerrado = await estado(asesor1, { estado: 'CERRADO', motivo: 'Terminado', resultado: 'Pago total', tratamientoPendientes: 'Pendiente cancelada por pago' });
    expect(cerrado.status).toBe(201);
    const d = (await detalle(admin, exp.id)).body;
    expect(d.expediente).toMatchObject({ estado: 'CERRADO', resultadoCierre: 'Pago total', cerradoPor: asesor1.id });
    expect(d.expediente.fechaCierre).toBe(hoy());
    expect(d.obligaciones[0]).toMatchObject({ estado: 'CANCELADA', evidenciaCumplimiento: 'Pendiente cancelada por pago' });
    expect(d.actuaciones.filter((a: { tipo: string }) => a.tipo === 'CAMBIO_ESTADO')).toHaveLength(2);

    expect((await estado(asesor1, { estado: 'EN_GESTION', motivo: 'Reabrir' })).status).toBe(403);
    expect((await estado(admin, { estado: 'EN_GESTION', motivo: 'Reapertura autorizada' })).status).toBe(201);
    expect((await detalle(admin, exp.id)).body.expediente).toMatchObject({ estado: 'EN_GESTION', resultadoCierre: null, fechaCierre: null });
  });

  it('el cierre no modifica la cartera vinculada y el detalle la muestra de solo lectura', async () => {
    const exp = await expediente(admin, { tipo: 'COBRO', obligacionCarteraId: obligacionA, unidadId: unidadA });
    const movimientos = await e.owner.movimientoCartera.count({ where: { condominioId: A } });
    const d0 = (await detalle(admin, exp.id)).body;
    expect(d0.cartera).toMatchObject({ numeroVisible: 'OBL-00001', concepto: 'CUOTA_ADMINISTRACION', periodo: '2026-09', valor: '550000.00' });
    expect(d0.expediente.unidad).toMatchObject({ codigo: 'Villa 12' });
    const r = await cliente(admin, A).post(`/juridico/expedientes/${exp.id}/estado`, { estado: 'CERRADO', motivo: 'Cobro resuelto', resultado: 'Acuerdo de pago' });
    expect(r.status).toBe(201);
    expect(await e.owner.movimientoCartera.count({ where: { condominioId: A } })).toBe(movimientos);
    const o = await e.owner.obligacion.findFirstOrThrow({ where: { id: obligacionA } });
    expect(o.valor.toString()).toBe('550000');
  });
});

describe('REQ-008 · vencimientos y agenda (CA-04)', () => {
  it('lista vencidas y próximas, exige evidencia para cumplir y no reabre lo cerrado', async () => {
    const exp = await expediente(admin, { abogadoId: abogado1, asunto: 'Expediente de agenda' });
    const url = `/juridico/expedientes/${exp.id}/obligaciones`;
    const mk = async (titulo: string, fechaLimite?: string) => {
      const r = await cliente(asesor1, A).post(url, { titulo, ...(fechaLimite ? { fechaLimite } : {}) });
      expect(r.status).toBe(201);
      expect(r.body.confirmada).toBe(false);
      return r.body.id as string;
    };
    const vencida = await mk('Vencida', '2020-01-01');
    const proxima = await mk('Próxima', enDias(3));
    const lejana = await mk('Lejana', enDias(30));
    await mk('Sin fecha');
    const agenda = await cliente(asesor1, A).get('/juridico/agenda');
    const filas = (agenda.body as { titulo: string; estadoVencimiento: string; expedienteId: string }[]).filter((x) => x.expedienteId === exp.id);
    expect(filas.map((x) => [x.titulo, x.estadoVencimiento])).toEqual([['Vencida', 'VENCIDA'], ['Próxima', 'PROXIMA']]);
    const amplia = await cliente(asesor1, A).get('/juridico/agenda?dias=40');
    expect((amplia.body as { titulo: string; expedienteId: string }[]).filter((x) => x.expedienteId === exp.id).map((x) => x.titulo)).toEqual(['Vencida', 'Próxima', 'Lejana']);
    expect((await cliente(asesor2, A).get('/juridico/agenda')).body).not.toEqual(expect.arrayContaining([expect.objectContaining({ expedienteId: exp.id })]));

    const confirmada = await cliente(asesor1, A).patch(`${url}/${proxima}`, { confirmada: true });
    expect(confirmada.status).toBe(200);
    expect(confirmada.body.confirmada).toBe(true);

    expect((await cliente(asesor1, A).patch(`${url}/${proxima}`, { estado: 'CUMPLIDA' })).status).toBe(400);
    const cumplida = await cliente(asesor1, A).patch(`${url}/${proxima}`, { estado: 'CUMPLIDA', evidenciaCumplimiento: 'Escrito radicado el día de hoy' });
    expect(cumplida.status).toBe(200);
    expect(cumplida.body.cumplidaEn).not.toBeNull();
    expect((await cliente(asesor1, A).patch(`${url}/${proxima}`, { estado: 'ABIERTA' })).status).toBe(409);
    const despues = await cliente(asesor1, A).get('/juridico/agenda');
    expect((despues.body as { titulo: string; expedienteId: string }[]).filter((x) => x.expedienteId === exp.id).map((x) => x.titulo)).toEqual(['Vencida']);
    expect((await cliente(asesor1, A).patch(`${url}/${lejana}`, { estado: 'CANCELADA' })).status).toBe(400);
    expect((await cliente(asesor1, A).patch(`${url}/${vencida}`, { prioridad: 'URGENTE' })).status).toBe(200);
  });
});

describe('REQ-008 · documentos (CA-05)', () => {
  it('el repositorio es el expediente digital REQ-006: carga, versión y descarga restringida', async () => {
    const exp = await expediente(admin, { abogadoId: abogado1 });
    const pdf = (t: string) => Buffer.from(`%PDF-1.4\n% ${t}\n%%EOF\n`);
    const subida = await cliente(asesor1, A).subir(`/documentos/expedientes/${exp.expedienteDigitalId}/documentos`, pdf('poder'), 'poder.pdf', 'application/pdf', { nombre: 'Poder', categoria: 'Poder' });
    expect(subida.status).toBe(201);
    const nueva = await cliente(asesor1, A).subir(`/documentos/expedientes/${exp.expedienteDigitalId}/documentos/${subida.body.id}/versiones`, pdf('poder v2'), 'poder2.pdf', 'application/pdf', {});
    expect(nueva.status).toBe(201);
    const d = (await cliente(asesor1, A).get(`/documentos/expedientes/${exp.expedienteDigitalId}`)).body;
    expect(d.documentos[0].versiones.map((v: { numero: number }) => v.numero)).toEqual([2, 1]);
    const v1 = d.documentos[0].versiones[1].id;
    const ruta = `/documentos/expedientes/${exp.expedienteDigitalId}/documentos/${subida.body.id}/versiones/${v1}`;
    expect((await cliente(asesor1, A).getBin(ruta)).status).toBe(200);
    expect((await cliente(asesor2, A).getBin(ruta)).status).toBe(403);
    expect((await cliente(contadora, A).getBin(ruta)).status).toBe(403);
  });
});

describe('REQ-008 · tablero, reportes y auditoría (CA-07)', () => {
  it('el tablero y el listado Excel solo cuentan lo visible', async () => {
    const mio = await expediente(admin, { abogadoId: abogado2, asunto: 'Visible solo para el abogado dos', tipo: 'CONTRACTUAL' });
    const t2 = (await cliente(asesor2, A).get('/juridico/tablero')).body;
    const tAdmin = (await cliente(admin, A).get('/juridico/tablero')).body;
    expect(tAdmin.total).toBeGreaterThan(t2.total);
    expect(t2.porTipo.CONTRACTUAL).toBeGreaterThanOrEqual(1);
    expect(t2.porAbogado.map((x: { nombre: string }) => x.nombre)).toEqual(['Abogado Dos']);
    expect(tAdmin.porEstado).toEqual(expect.objectContaining({ ABIERTO: expect.any(Number) }));

    const xlsx = await cliente(asesor2, A).getBin('/juridico/reportes/listado');
    expect(xlsx.status).toBe(200);
    const filas = XLSX.utils.sheet_to_json<Record<string, string>>(
      XLSX.read(xlsx.body as Buffer, { type: 'buffer' }).Sheets[XLSX.read(xlsx.body as Buffer, { type: 'buffer' }).SheetNames[0]!]!,
    );
    expect(filas.map((f) => f['Asunto'])).toContain('Visible solo para el abogado dos');
    expect(filas.every((f) => f['Abogado vigente'] === 'Abogado Dos')).toBe(true);
    expect(filas.length).toBe(t2.total);
    void mio;
    expect((await cliente(contadora, A).getBin('/juridico/reportes/listado')).status).toBe(403);
  });

  it('registra la bitácora de cada cambio relevante', async () => {
    const exp = await expediente(admin, { abogadoId: abogado1 });
    await detalle(admin, exp.id);
    await cliente(admin, A).post(`/juridico/expedientes/${exp.id}/actuaciones`, { tipo: 'COMUNICACION', fecha: hoy(), descripcion: 'Carta enviada' });
    await cliente(admin, A).post(`/juridico/expedientes/${exp.id}/estado`, { estado: 'EN_GESTION', motivo: 'Inicio' });
    const o = await cliente(admin, A).post(`/juridico/expedientes/${exp.id}/obligaciones`, { titulo: 'Obligación auditada' });
    await cliente(admin, A).patch(`/juridico/expedientes/${exp.id}/obligaciones/${o.body.id}`, { estado: 'CUMPLIDA', evidenciaCumplimiento: 'Hecho' });
    await cliente(admin, A).get('/juridico/reportes/listado');
    for (const accion of ['juridico.expediente_creado', 'juridico.expediente_consultado', 'juridico.abogado_asignado', 'juridico.actuacion_registrada', 'juridico.estado_cambiado', 'juridico.obligacion_creada', 'juridico.obligacion_cumplida']) {
      const ev = await eventos(e, { accion, objetoId: accion === 'juridico.obligacion_creada' || accion === 'juridico.obligacion_cumplida' ? o.body.id : undefined, condominioId: A });
      expect(ev.length, accion).toBeGreaterThan(0);
      expect(ev.some((x) => x.actorId === admin.id), accion).toBe(true);
    }
    expect((await eventos(e, { accion: 'juridico.listado_exportado', condominioId: A })).length).toBeGreaterThan(0);
  });
});

describe('REQ-008 · aislamiento entre copropiedades (CA-07)', () => {
  it('otra copropiedad no ve ni toca nada, ni con el encabezado equivocado', async () => {
    const exp = await expediente(admin, { abogadoId: abogado1 });
    expect((await detalle(adminB, exp.id, B)).status).toBe(404);
    expect((await detalle(adminB, exp.id, A)).status).toBe(404);
    expect((await cliente(adminB, B).post(`/juridico/expedientes/${exp.id}/actuaciones`, { tipo: 'OTRO', fecha: hoy(), descripcion: 'Intruso' })).status).toBe(404);
    expect((await cliente(adminB, B).post(`/juridico/expedientes/${exp.id}/asignaciones`, { abogadoId: abogado1, motivo: 'Intruso' })).status).toBe(404);
    expect(((await cliente(adminB, B).get('/juridico/expedientes')).body as unknown[]).length).toBe(0);
    expect(((await cliente(adminB, B).get('/juridico/agenda')).body as unknown[]).length).toBe(0);
    expect(((await cliente(adminB, B).get('/juridico/abogados')).body as unknown[]).length).toBe(0);
    expect((await cliente(adminB, B).get('/juridico/tablero')).body.total).toBe(0);
    void abogadoExterno;
  });
});
