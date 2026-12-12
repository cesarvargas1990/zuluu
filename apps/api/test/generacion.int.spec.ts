/**
 * REQ-019 · Generación de documentos. Plantillas versionadas (modelos editables, variables por módulo), generación con datos del sistema sin inventar
 * lo que falta, edición con historial, aprobación por otra persona, firma administrable, exportación PDF/Word, distribución por correo,
 * roles, aislamiento y auditoría. Datos ficticios.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, crearCondominio, crearEntorno, crearUsuario, eventos, iniciarSesion, type Entorno } from './helpers/entorno';

type S = { token: string; id: string };
let e: Entorno;
let A: string;
let B: string;
let admin: S;
let contador: S;
let asistente: S;
let asesor: S;
let adminB: S;
let admin2: S;
let unidadId: string;
let propietarioId: string;
let sinCorreoId: string;
let pqrsId: string;
let plantillas: { id: string; codigo: string; tipo: string; versionPublicada: number | null }[];

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const api = (s: S, c = A) => {
  const con = (r: ReturnType<Entorno['http']['get']>) => r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    getBin: (p: string) => con(e.http.get(`/api/v1${p}`)).buffer(true).parse((res, cb) => { const x: Buffer[] = []; res.on('data', (d: Buffer) => x.push(d)); res.on('end', () => cb(null, Buffer.concat(x))); }),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
    patch: (p: string, d: object = {}) => con(e.http.patch(`/api/v1${p}`)).send(d),
  };
};
const plantilla = (codigo: string) => plantillas.find((p) => p.codigo === codigo)!;
let seq = 0;
const generar = async (codigo: string, extra: object = {}, quien: S = admin) => {
  const r = await api(quien).post('/generacion/documentos', { plantillaId: plantilla(codigo).id, claveIdempotencia: `gen-prueba-${++seq}-${e.sufijo}`, ...extra });
  if (r.status !== 201) throw new Error(`generar ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string; codigo: string; pendientes: number };
};
const detalle = async (id: string, s: S = admin) => (await api(s).get(`/generacion/documentos/${id}`)).body;
const completa = { unidadId: '', propietarioId: '', manuales: { destino: 'trámite bancario' } };

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (alias: string, condominioId: string, rol: 'ADMINISTRADOR' | 'CONTADOR' | 'ASISTENTE' | 'ASESOR_JURIDICO'): Promise<S> => {
    const u = await crearUsuario(e, alias, { roles: [{ condominioId, rol }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id };
  };
  admin = await mk('gd-admin', A, 'ADMINISTRADOR');
  contador = await mk('gd-contador', A, 'CONTADOR');
  asistente = await mk('gd-asistente', A, 'ASISTENTE');
  asesor = await mk('gd-asesor', A, 'ASESOR_JURIDICO');
  adminB = await mk('gd-adminb', B, 'ADMINISTRADOR');
  admin2 = await mk('gd-admin2', A, 'ADMINISTRADOR');
  await e.owner.condominio.update({ where: { id: A }, data: { ciudad: 'Cali', telefono: '3000000000', correoContacto: 'admin@demo.test', direccion: 'Km 3 vía Demo', membrete: 'Conjunto ficticio · Administración' } });
  const unidad = await e.owner.unidadPrivada.create({ data: { condominioId: A, codigo: `V-12-${e.sufijo}`, tipo: 'VILLA', coeficiente: '0.8125', cuotaMensual: '450000' } });
  unidadId = unidad.id;
  propietarioId = (await e.owner.propietario.create({ data: { condominioId: A, nombre: 'María Ejemplo', tipoDocumento: 'CC', numeroDocumento: '1234567890', correo: `propietario.${e.sufijo}@demo.test` } })).id;
  sinCorreoId = (await e.owner.propietario.create({ data: { condominioId: A, nombre: 'Sin Correo Ficticio' } })).id;
  const obl = await e.owner.obligacion.create({ data: { condominioId: A, numero: 9100 + Number(String(Date.now()).slice(-3)), unidadId, concepto: 'CUOTA_ADMINISTRACION', periodo: '2026-01', fechaEmision: new Date('2026-01-01'), fechaVencimiento: new Date('2026-01-31'), valor: '450000', creadoPor: admin.id } });
  await e.owner.movimientoCartera.create({ data: { condominioId: A, unidadId, obligacionId: obl.id, tipo: 'CARGO', valor: '450000', fecha: new Date('2026-01-01'), creadoPor: admin.id } });
  const dig = await e.owner.expedienteDigital.create({ data: { condominioId: A, area: '08', codigo: `PQ-G-${e.sufijo}`, titulo: 'PQRS demo', creadoPor: admin.id } });
  pqrsId = (await e.owner.pqrsCaso.create({ data: { condominioId: A, numero: 7, tipo: 'PETICION', canal: 'WEB', asunto: 'Solicitud de certificación', descripcion: 'Ficticia', solicitanteNombre: 'María Ejemplo', fechaRadicacion: new Date('2026-12-02'), claveIdempotencia: `pq-${e.sufijo}`, codigoHash: 'h'.repeat(64), expedienteDigitalId: dig.id, creadoPor: admin.id } })).id;
  completa.unidadId = unidadId; completa.propietarioId = propietarioId;
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.genEnvio.deleteMany({ where: enC });
  await e.owner.genExportacion.deleteMany({ where: enC });
  await e.owner.genEvento.deleteMany({ where: enC });
  await e.owner.genDocumentoVersion.deleteMany({ where: enC });
  await e.owner.genDocumento.deleteMany({ where: enC });
  await e.owner.genFirma.deleteMany({ where: enC });
  await e.owner.genPlantillaVersion.deleteMany({ where: enC });
  await e.owner.genPlantilla.deleteMany({ where: enC });
  await e.owner.pqrsCaso.deleteMany({ where: enC });
  await e.owner.movimientoCartera.deleteMany({ where: enC });
  await e.owner.obligacion.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.owner.propietario.deleteMany({ where: enC });
  await e.owner.unidadPrivada.deleteMany({ where: enC });
  await e.cerrar();
});

describe('REQ-019 · plantillas y variables', () => {
  it('ofrece el catálogo de variables agrupado por módulo', async () => {
    const v = (await api(admin).get('/generacion/variables')).body as { clave: string; modulo: string }[];
    expect(new Set(v.map((x) => x.modulo))).toEqual(new Set(['COPROPIEDAD', 'GENERAL', 'PROPIETARIO', 'UNIDAD', 'CARTERA', 'PQRS', 'JURIDICO', 'PROVEEDOR', 'CONTRATO']));
  });
  it('instala los modelos la primera vez, publicados y editables; cada rol ve solo los tipos de sus áreas', async () => {
    plantillas = (await api(admin).get('/generacion/plantillas')).body;
    expect(plantillas).toHaveLength(7);
    expect(plantillas.every((p) => p.versionPublicada === 1)).toBe(true);
    const vistoPor = async (s: S) => ((await api(s).get('/generacion/plantillas')).body as { tipo: string }[]).map((p) => p.tipo);
    const contadorVe = await vistoPor(contador);
    expect(contadorVe).toContain('REQUERIMIENTO_PAGO');
    expect(contadorVe).not.toContain('NOTIFICACION_JURIDICA');
    expect(contadorVe).not.toContain('RESPUESTA_PQRS');
    expect(await vistoPor(asesor)).toContain('NOTIFICACION_JURIDICA');
    expect((await api(admin).get('/generacion/plantillas')).body).toHaveLength(7); // idempotente
  });
  it('rechaza variables que no existen y publica versiones nuevas sin tocar las anteriores', async () => {
    const base = { nombre: 'Aviso de mantenimiento', tipo: 'COMUNICADO', asunto: 'Aviso {{manual.tema}}', contenido: '# AVISO\n\nHola {{propietario.nombre}}, {{manual.detalle}}' };
    expect((await api(admin).post('/generacion/plantillas', { ...base, contenido: 'Hola {{inventada.dato}}' })).status).toBe(409);
    const c = await api(admin).post('/generacion/plantillas', base);
    expect(c.status).toBe(201);
    const id = c.body.id as string;
    expect((await api(admin).post(`/generacion/plantillas/${id}/publicar`)).status).toBe(201);
    expect((await api(admin).patch(`/generacion/plantillas/${id}/borrador`, { asunto: 'x', contenido: 'y' })).status).toBe(409); // ya no hay borrador
    expect((await api(admin).post(`/generacion/plantillas/${id}/versiones`)).status).toBe(201);
    expect((await api(admin).post(`/generacion/plantillas/${id}/versiones`)).status).toBe(409);
    expect((await api(admin).patch(`/generacion/plantillas/${id}/borrador`, { asunto: 'Aviso v2', contenido: '# AVISO\n\nNueva redacción {{manual.detalle}}' })).status).toBe(200);
    expect((await api(admin).post(`/generacion/plantillas/${id}/publicar`)).status).toBe(201);
    const d = (await api(admin).get(`/generacion/plantillas/${id}`)).body;
    expect(d.versiones.map((x: { numero: number; estado: string }) => [x.numero, x.estado])).toEqual([[2, 'PUBLICADA'], [1, 'SUPERADA']]);
    await expect(e.owner.genPlantillaVersion.updateMany({ where: { plantillaId: id, numero: 1 }, data: { contenido: 'alterado' } })).rejects.toThrow(/no se modifica/);
  });
  it('quien no puede editar el área del tipo no crea ni publica plantillas', async () => {
    const d = { nombre: 'Intento', tipo: 'NOTIFICACION_JURIDICA', asunto: 'a', contenido: 'b' };
    expect((await api(contador).post('/generacion/plantillas', d)).status).toBe(403);
    expect((await api(asistente).post(`/generacion/plantillas/${plantilla('MOD-COMUNICADO').id}/publicar`)).status).toBe(403);
  });
});

describe('REQ-019 · generación con datos del sistema', () => {
  it('completa propietario, unidad y cartera, y deja pendiente lo que falta sin inventarlo', async () => {
    const r = await generar('MOD-CERTIFICACION-SALDO', { unidadId, propietarioId });
    expect(r.codigo).toMatch(/^DOC-\d{4}$/);
    expect(r.pendientes).toBe(1); // falta «destino» (manual)
    const d = await detalle(r.id);
    expect(d.estado).toBe('BORRADOR');
    expect(d.contenido).toContain('María Ejemplo');
    expect(d.contenido).toContain('****7890');
    expect(d.contenido).not.toContain('1234567890');
    expect(d.contenido).toContain('$450.000');
    expect(d.contenido).toContain('Cali, ');
    expect(d.contenido).toContain('[PENDIENTE: destino]');
    expect(d.pendientes).toEqual(['destino']);
  });
  it('sin elegir la unidad no inventa cartera: queda pendiente con su motivo', async () => {
    const r = await generar('MOD-REQUERIMIENTO-PAGO', { manuales: { fecha_limite: '31 de diciembre' } });
    const d = await detalle(r.id);
    expect(d.contenido).toContain('[PENDIENTE: Saldo vencido]');
    expect(d.contenido).not.toMatch(/\$0\b/);
  });
  it('genera la respuesta a una PQRS y es idempotente con la misma clave', async () => {
    const clave = `pqrs-${e.sufijo}`;
    const r1 = await generar('MOD-RESPUESTA-PQRS', { pqrsCasoId: pqrsId, manuales: { respuesta: 'Se adjunta la certificación solicitada.' }, claveIdempotencia: clave }, asistente);
    const r2 = await api(asistente).post('/generacion/documentos', { plantillaId: plantilla('MOD-RESPUESTA-PQRS').id, pqrsCasoId: pqrsId, claveIdempotencia: clave });
    expect(r2.body).toMatchObject({ id: r1.id, repetido: true });
    const d = await detalle(r1.id, asistente);
    expect(d.contenido).toContain('PQRS-0007');
    expect(d.contenido).toContain('Sin plazo definido'.length ? '[PENDIENTE: Fecha límite de respuesta]' : '');
  });
  it('no genera tipos de áreas sin permiso', async () => {
    const r = await api(contador).post('/generacion/documentos', { plantillaId: plantilla('MOD-NOTIFICACION-JURIDICA').id });
    expect(r.status).toBe(403);
  });
});

describe('REQ-019 · edición, versiones y aprobación', () => {
  let id: string;
  it('cada guardado crea una versión con su autor y conserva el historial', async () => {
    id = (await generar('MOD-CERTIFICACION-SALDO', { ...completa, manuales: {} }, asistente)).id;
    const d0 = await detalle(id);
    const editado = d0.contenido.replace('[PENDIENTE: destino]', 'trámite bancario');
    expect((await api(asistente).patch(`/generacion/documentos/${id}`, { asunto: d0.asunto, contenido: editado })).body).toMatchObject({ version: 2, sinCambios: false });
    expect((await api(asistente).patch(`/generacion/documentos/${id}`, { asunto: d0.asunto, contenido: editado })).body.sinCambios).toBe(true);
    const d = await detalle(id);
    expect(d.version).toBe(2);
    expect(d.versiones.map((v: { numero: number; origen: string }) => [v.numero, v.origen])).toEqual([[2, 'EDICION'], [1, 'GENERADA']]);
    expect(d.pendientes).toEqual([]);
  });
  it('no aprueba con datos pendientes, sin permiso de aprobación ni un documento que la misma persona elaboró', async () => {
    const pend = await generar('MOD-CERTIFICACION-SALDO', { ...completa, manuales: {} }, asistente);
    await api(asistente).post(`/generacion/documentos/${pend.id}/enviar-revision`);
    const r = await api(admin).post(`/generacion/documentos/${pend.id}/aprobar`, {});
    expect(r.status).toBe(409);
    expect(r.body.message).toContain('Hay datos pendientes de verificar');
    expect((await api(asistente).post(`/generacion/documentos/${id}/enviar-revision`)).status).toBe(201);
    expect((await api(asistente).post(`/generacion/documentos/${id}/aprobar`, {})).status).toBe(403); // sin permiso aprobar
    const propio = await generar('MOD-COMUNICADO', { manuales: { asunto: 'Aviso', mensaje: 'Mensaje' } }, admin2);
    await api(admin2).post(`/generacion/documentos/${propio.id}/enviar-revision`);
    const mismo = await api(admin2).post(`/generacion/documentos/${propio.id}/aprobar`, {});
    expect(mismo.status).toBe(403);
    expect(mismo.body.message).toBe('No puede aprobar un documento que usted elaboró');
    expect((await api(admin).post(`/generacion/documentos/${propio.id}/aprobar`, {})).status).toBe(201);
  });
  it('en revisión no se edita; devolver exige motivo y reabre la edición', async () => {
    expect((await api(asistente).patch(`/generacion/documentos/${id}`, { asunto: 'x', contenido: 'y' })).status).toBe(409);
    expect((await api(admin).post(`/generacion/documentos/${id}/devolver`, {})).status).toBe(400);
    expect((await api(admin).post(`/generacion/documentos/${id}/devolver`, { motivo: 'Ajustar el destino' })).status).toBe(201);
    expect((await detalle(id)).estado).toBe('BORRADOR');
    expect((await api(asistente).post(`/generacion/documentos/${id}/enviar-revision`)).status).toBe(201);
  });
  it('aprueba otra persona y el documento queda inmutable', async () => {
    expect((await api(admin).post(`/generacion/documentos/${id}/aprobar`, {})).status).toBe(201);
    const d = await detalle(id);
    expect(d).toMatchObject({ estado: 'APROBADO', versionAprobada: 2, aprobadoPor: expect.any(String) });
    expect((await api(asistente).patch(`/generacion/documentos/${id}`, { asunto: 'otro', contenido: 'otro' })).status).toBe(409);
    expect((await api(admin).post(`/generacion/documentos/${id}/anular`, { motivo: 'Emitido por error' })).status).toBe(201);
    expect((await detalle(id)).estado).toBe('ANULADO');
  });
});

describe('REQ-019 · firma, exportación y distribución', () => {
  let id: string;
  it('la firma es administrable: solo quien aprueba en el área 01 la registra, valida la imagen y reemplaza la anterior', async () => {
    expect((await api(asistente).post('/generacion/firmas', { usuarioId: contador.id, nombre: 'Contador Ficticio', cargo: 'Contador', imagen: PNG })).status).toBe(403);
    expect((await api(admin).post('/generacion/firmas', { usuarioId: contador.id, nombre: 'Contador Ficticio', cargo: 'Contador', imagen: 'data:image/png;base64,AAAA' })).status).toBe(400);
    expect((await api(admin).post('/generacion/firmas', { usuarioId: contador.id, nombre: 'Contador Ficticio', cargo: 'Contador', imagen: PNG })).status).toBe(201);
    expect((await api(admin).post('/generacion/firmas', { usuarioId: contador.id, nombre: 'Contador Ficticio', cargo: 'Contador general', imagen: PNG })).status).toBe(201);
    const f = (await api(admin).get('/generacion/firmas')).body as { activa: boolean; cargo: string }[];
    expect(f.filter((x) => x.activa)).toHaveLength(1);
    expect(f.find((x) => x.activa)?.cargo).toBe('Contador general');
    expect(JSON.stringify(f)).not.toContain('base64');
  });
  it('exporta PDF y Word solo si está aprobado, con firma de quien aprobó y huella registrada', async () => {
    id = (await generar('MOD-REQUERIMIENTO-PAGO', { unidadId, propietarioId, manuales: { fecha_limite: '31 de diciembre de 2026' } })).id;
    expect((await api(admin).getBin(`/generacion/documentos/${id}/exportar?formato=pdf`)).status).toBe(409);
    const d = await detalle(id);
    expect(d.pendientes).toEqual([]);
    await api(admin).post(`/generacion/documentos/${id}/enviar-revision`);
    expect((await api(contador).post(`/generacion/documentos/${id}/aprobar`, {})).status).toBe(201);
    expect((await detalle(id)).firmado).toBe(true);
    const pdf = await api(contador).getBin(`/generacion/documentos/${id}/exportar?formato=pdf`);
    expect(pdf.status).toBe(200);
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    const word = await api(contador).getBin(`/generacion/documentos/${id}/exportar?formato=word`);
    expect(word.status).toBe(200);
    expect((word.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    expect((await detalle(id)).exportaciones.map((x: { formato: string }) => x.formato)).toEqual(['PDF', 'WORD']);
    expect((await api(admin).getBin(`/generacion/documentos/${id}/exportar?formato=odt`)).status).toBe(400);
  });
  it('distribuye por correo solo documentos aprobados, sin duplicar envíos y avisando quién no tiene correo', async () => {
    const antes = e.mailer.enviados.length;
    const r = await api(admin).post(`/generacion/documentos/${id}/enviar-correo`, { propietarioIds: [propietarioId, sinCorreoId], correos: ['otro@demo.test'] });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ enviados: 2, fallidos: 0, sinCorreo: ['Sin Correo Ficticio'] });
    const enviados = e.mailer.enviados.slice(antes);
    expect(enviados.map((c) => c.para).sort()).toEqual([`propietario.${e.sufijo}@demo.test`, 'otro@demo.test'].sort());
    expect(enviados[0]?.adjuntos?.[0]).toMatchObject({ mimeType: 'application/pdf' });
    const de = await api(admin).post(`/generacion/documentos/${id}/enviar-correo`, { propietarioIds: [propietarioId] });
    expect(de.body).toMatchObject({ enviados: 0, yaEnviados: 1 });
    expect(e.mailer.enviados.length).toBe(antes + 2);
    e.mailer.fallar = true;
    const f = await api(admin).post(`/generacion/documentos/${id}/enviar-correo`, { correos: ['falla@demo.test'] });
    e.mailer.fallar = false;
    expect(f.body).toMatchObject({ enviados: 0, fallidos: 1 });
    const reintento = await api(admin).post(`/generacion/documentos/${id}/enviar-correo`, { correos: ['falla@demo.test'] });
    expect(reintento.body).toMatchObject({ enviados: 1, fallidos: 0 });
    const borrador = await generar('MOD-COMUNICADO', { manuales: { asunto: 'a', mensaje: 'b' } });
    expect((await api(admin).post(`/generacion/documentos/${borrador.id}/enviar-correo`, { correos: ['x@demo.test'] })).status).toBe(409);
    expect((await api(asistente).post(`/generacion/documentos/${id}/enviar-correo`, { correos: ['x@demo.test'] })).status).toBe(403);
  });
});

describe('REQ-019 · aislamiento y auditoría', () => {
  it('otra copropiedad no ve plantillas ni documentos de esta', async () => {
    const lista = (await api(adminB, B).get('/generacion/documentos')).body as unknown[];
    expect(lista).toEqual([]);
    const doc = (await api(admin).get('/generacion/documentos')).body[0];
    expect((await api(adminB, B).get(`/generacion/documentos/${doc.id}`)).status).toBe(404);
    expect((await api(adminB, B).post('/generacion/documentos', { plantillaId: plantilla('MOD-COMUNICADO').id })).status).toBe(404);
  });
  it('lista con filtros por tipo, estado y texto', async () => {
    const todos = (await api(admin).get('/generacion/documentos')).body as { tipo: string; estado: string; codigo: string }[];
    expect(todos.length).toBeGreaterThan(3);
    const aprobados = (await api(admin).get('/generacion/documentos?estado=APROBADO')).body as { estado: string }[];
    expect(aprobados.every((d) => d.estado === 'APROBADO')).toBe(true);
    expect((await api(admin).get(`/generacion/documentos?buscar=${todos[0]!.codigo}`)).body).toHaveLength(1);
  });
  it('audita generación, aprobación, firma, exportación, distribución y consulta, sin guardar correos', async () => {
    for (const accion of ['generacion.modelos_instalados', 'generacion.plantilla_publicada', 'generacion.documento_generado', 'generacion.documento_editado', 'generacion.documento_aprobado', 'generacion.documento_devuelto', 'generacion.documento_anulado', 'generacion.firma_registrada', 'generacion.documento_exportado', 'generacion.documento_distribuido', 'generacion.documento_consultado']) {
      expect((await eventos(e, { condominioId: A, accion })).length, accion).toBeGreaterThan(0);
    }
    const dist = await eventos(e, { condominioId: A, accion: 'generacion.documento_distribuido' });
    expect(JSON.stringify(dist.map((x) => x.despues))).not.toContain('@demo.test');
  });
});
