/**
 * REQ-002 (TT-000022) · Cargue masivo de propietarios desde Excel. Datos ficticios.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

type S = { token: string };
let e: Entorno;
let A: string;
let B: string;
let asistente: S;
let admin: S;
let adminB: S;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const cliente = (s: S, c: string) => {
  const con = (r: ReturnType<Entorno['http']['get']>) =>
    r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
    subir: (buffer: Buffer, nombre = 'propietarios.xlsx') =>
      con(e.http.post('/api/v1/importaciones/leer')).attach('archivo', buffer, {
        filename: nombre,
        contentType: XLSX_MIME,
      }),
  };
};
const libro = (filas: unknown[][]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), 'Propietarios');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
};
const COLUMNAS = {
  nombre: 'Nombre',
  unidad: 'Unidad',
  tipoDocumento: 'Tipo documento',
  numeroDocumento: 'Documento',
  correo: 'Correo',
  tipoUnidad: 'Tipo unidad',
};

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  asistente = await iniciarSesion(
    e,
    await crearUsuario(e, 'imp-asistente', { roles: [{ condominioId: A, rol: 'ASISTENTE' }] }),
  );
  admin = await iniciarSesion(
    e,
    await crearUsuario(e, 'imp-admin', {
      roles: [{ condominioId: A, rol: 'ADMINISTRADOR' }],
      mfa: true,
    }),
  );
  adminB = await iniciarSesion(
    e,
    await crearUsuario(e, 'imp-adminb', {
      roles: [{ condominioId: B, rol: 'ADMINISTRADOR' }],
      mfa: true,
    }),
  );
  await e.owner.unidadPrivada.create({ data: { condominioId: A, codigo: 'V-01', tipo: 'VILLA' } });
});
afterAll(() => e.cerrar());

describe('Cargue masivo de propietarios desde Excel', () => {
  let importacionId: string;

  it('lee el Excel, previsualiza con alertas y no crea nada hasta aprobar', async () => {
    const archivo = libro([
      ['Nombre', 'Unidad', 'Tipo documento', 'Documento', 'Correo', 'Tipo unidad'],
      ['Persona Ficticia Uno', 'V-01', 'CC', '1000001', 'uno@ejemplo.test', ''],
      ['Persona Ficticia Dos', 'L-07', 'CC', '1000002', '', 'LOTE'],
      ['Persona Ficticia Tres', 'X-99', 'CC', '1000003', '', ''],
      ['', 'V-01', 'CC', '1000004', '', ''],
      ['Persona Ficticia Uno', 'V-01', 'CC', '1000001', '', ''],
    ]);
    const leido = await cliente(asistente, A).subir(archivo);
    expect(leido.status).toBe(201);
    expect(leido.body.columnas).toEqual(Object.values(COLUMNAS));
    expect(leido.body.filas).toHaveLength(5);

    const vista = await cliente(asistente, A).post('/importaciones/previsualizar', {
      archivo: 'propietarios.xlsx',
      filas: leido.body.filas,
      columnas: COLUMNAS,
    });
    expect(vista.status).toBe(201);
    expect(vista.body.resumen).toEqual({ total: 5, conAlertas: 3, sinAlertas: 2 });
    const alertas = vista.body.filas.map((f: { alertas: string[] }) => f.alertas.length);
    expect(alertas).toEqual([0, 0, 1, 1, 1]);
    expect(vista.body.filas[1]).toMatchObject({
      unidadDesconocida: true,
      datos: { tipoUnidad: 'LOTE' },
    });
    importacionId = vista.body.id;
    expect(await e.owner.propietario.count({ where: { condominioId: A } })).toBe(0);
    expect((await cliente(asistente, A).get('/importaciones/pendientes')).body).toHaveLength(1);
  });

  it('la asistente no aprueba; el administrador sí y solo entran las filas sin observaciones', async () => {
    expect(
      (await cliente(asistente, A).post('/importaciones/aprobar', { id: importacionId })).status,
    ).toBe(403);
    expect(
      (await cliente(adminB, B).post('/importaciones/aprobar', { id: importacionId })).status,
    ).toBe(404);

    const r = await cliente(admin, A).post('/importaciones/aprobar', { id: importacionId });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ propietarios: 2, actualizados: 0, unidades: 1, vinculaciones: 2, omitidas: 3 });

    const lista = await cliente(admin, A).get('/propietarios');
    expect(lista.body.map((p: { nombre: string }) => p.nombre)).toEqual([
      'Persona Ficticia Dos',
      'Persona Ficticia Uno',
    ]);
    const uno = lista.body.find((p: { nombre: string }) => p.nombre === 'Persona Ficticia Uno');
    expect(uno).toMatchObject({ numeroDocumento: '1000001', correo: 'uno@ejemplo.test' });
    expect(uno.titularidades[0]).toMatchObject({
      estado: 'PENDIENTE_VALIDAR',
      unidad: { codigo: 'V-01' },
    });
    expect((await cliente(admin, A).get('/unidades?buscar=L-07')).body[0]).toMatchObject({
      codigo: 'L-07',
      tipo: 'LOTE',
    });

    expect(
      (await cliente(admin, A).post('/importaciones/aprobar', { id: importacionId })).status,
    ).toBe(404);
    expect(
      await eventos(e, { accion: 'propietarios.importacion_aprobada', objetoId: importacionId }),
    ).toHaveLength(1);
    expect(await eventos(e, { accion: 'propietario.importado', condominioId: A })).toHaveLength(2);
    expect((await cliente(adminB, B).get('/propietarios')).body).toEqual([]);
  });

  it('volver a cargar el mismo archivo no duplica propietarios', async () => {
    const leido = await cliente(asistente, A).subir(
      libro([
        ['Nombre', 'Unidad', 'Tipo documento', 'Documento', 'Correo', 'Tipo unidad'],
        ['Persona Ficticia Uno', 'V-01', 'CC', '1000001', '', ''],
      ]),
    );
    const vista = await cliente(asistente, A).post('/importaciones/previsualizar', {
      archivo: 'otra.xlsx',
      filas: leido.body.filas,
      columnas: COLUMNAS,
    });
    expect(vista.body.filas[0]).toMatchObject({ sinCambios: true, cambios: [], alertas: [] });
    expect(
      (await cliente(admin, A).post('/importaciones/aprobar', { id: vista.body.id })).status,
    ).toBe(409);
    const rechazo = await cliente(admin, A).post(`/importaciones/${vista.body.id}/rechazar`);
    expect(rechazo.status).toBe(201);
    expect(await e.owner.propietario.count({ where: { condominioId: A } })).toBe(2);
  });

  it('un propietario con varias unidades entra con todas cuando coinciden nombre y correo', async () => {
    const leido = await cliente(asistente, A).subir(
      libro([
        ['Nombre', 'Unidad', 'Tipo documento', 'Documento', 'Correo', 'Tipo unidad'],
        ['Empresa Ficticia Varias', '301-1', '', '', 'varias@ejemplo.test', 'VILLA'],
        ['Empresa Ficticia Varias', '302-1', '', '', 'VARIAS@ejemplo.test', 'VILLA'],
        ['Persona Ficticia Uno', '303-1', 'CC', '1000001', '', 'VILLA'],
        ['Persona Sin Datos', '304-1', '', '', '', 'VILLA'],
        ['Persona Sin Datos', '305-1', '', '', '', 'VILLA'],
      ]),
    );
    const vista = await cliente(asistente, A).post('/importaciones/previsualizar', {
      archivo: 'varias.xlsx', filas: leido.body.filas, columnas: COLUMNAS,
    });
    expect(vista.body.filas.map((f: { alertas: string[] }) => f.alertas.length)).toEqual([0, 0, 0, 0, 1]);
    const r = await cliente(admin, A).post('/importaciones/aprobar', { id: vista.body.id });
    expect(r.body).toEqual({ propietarios: 2, actualizados: 0, unidades: 4, vinculaciones: 4, omitidas: 1 });
    expect(await e.owner.propietario.count({ where: { condominioId: A, nombre: 'Empresa Ficticia Varias' } })).toBe(1);
  });

  it('permite elegir el tipo de las unidades nuevas, conserva lo que no entra y muestra quién preparó', async () => {
    await e.owner.importacionPropietarios.deleteMany({ where: { condominioId: A } });
    const leido = await cliente(asistente, A).subir(
      libro([
        ['Nombre', 'Unidad', 'Tipo documento', 'Documento', 'Correo', 'Tipo unidad'],
        ['Persona Ficticia Cuatro', '401-1', '', '', 'cuatro@ejemplo.test', ''],
        ['', '402-1', '', '', '', ''],
      ]),
    );
    const vista = await cliente(asistente, A).post('/importaciones/previsualizar', {
      archivo: 'sin-tipo.xlsx', filas: leido.body.filas, columnas: COLUMNAS,
    });
    const pendientes = await cliente(admin, A).get('/importaciones/pendientes');
    expect(pendientes.body[0].creadaPor).toContain('imp-asistente');
    const sinTipo = await cliente(admin, A).post('/importaciones/aprobar', { id: vista.body.id });
    expect(sinTipo.status).toBe(409);
    const r = await cliente(admin, A).post('/importaciones/aprobar', { id: vista.body.id, tipoUnidadPorDefecto: 'VILLA' });
    expect(r.body).toEqual({ propietarios: 1, actualizados: 0, unidades: 1, vinculaciones: 1, omitidas: 1 });
    const quedan = await cliente(admin, A).get('/importaciones/pendientes');
    expect(quedan.body).toHaveLength(1);
    expect(quedan.body[0].resumen).toEqual({ total: 1, conAlertas: 1, sinAlertas: 0 });
    expect(quedan.body[0].archivo).toContain('(pendientes)');
  });

  it('un borrador guardado con el formato antiguo se puede abrir y no se importa a ciegas', async () => {
    const viejo = await e.owner.importacionPropietarios.create({ data: { condominioId: A, creadaPor: (await e.owner.usuario.findFirstOrThrow()).id, archivo: 'viejo.xlsx', filas: [{ fila: 2, nombre: 'Persona Antigua', unidad: '901-1' }], resumen: { total: 1 } } });
    const d = await cliente(admin, A).get(`/importaciones/${viejo.id}`);
    expect(d.body.filas[0]).toMatchObject({ datos: { nombre: 'Persona Antigua', unidad: '901-1' } });
    expect(d.body.filas[0].alertas).toHaveLength(1);
    expect((await cliente(admin, A).post('/importaciones/aprobar', { id: viejo.id })).status).toBe(409);
    expect((await cliente(admin, A).post(`/importaciones/${viejo.id}/rechazar`)).status).toBe(201);
  });

  it('al subir de nuevo el archivo corregido actualiza a los existentes sin duplicar ni borrar datos', async () => {
    const C = await crearCondominio(e, 'C');
    const jefe = await iniciarSesion(e, await crearUsuario(e, 'imp-adminc', { roles: [{ condominioId: C, rol: 'ADMINISTRADOR' }], mfa: true }));
    const cargar = async (filas: unknown[][]) => {
      const leido = await cliente(jefe, C).subir(libro([['Nombre', 'Unidad', 'Tipo documento', 'Documento', 'Correo', 'Tipo unidad'], ...filas]));
      return (await cliente(jefe, C).post('/importaciones/previsualizar', { archivo: 'c.xlsx', filas: leido.body.filas, columnas: COLUMNAS })).body;
    };
    const inicial = await cargar([
      ['Persona Ficticia Cinco', '501-1', '', '', 'cinco@ejemplo.test', 'VILLA'],
      ['Persona Ficticia Seis', '502-1', 'CC', '6000001', 'seis@ejemplo.test', 'VILLA'],
    ]);
    await cliente(jefe, C).post('/importaciones/aprobar', { id: inicial.id });

    const corregido = await cargar([
      ['Persona Ficticia Cinco', '501-1', 'CC', '5000001', '', ''],
      ['Persona Ficticia Seis Corregida', '502-1', 'CC', '6000001', 'nuevo@ejemplo.test', ''],
      ['Persona Totalmente Distinta', '501-1', 'CC', '9999999', '', ''],
    ]);
    expect(corregido.filas[0].cambios.map((c: { campo: string }) => c.campo)).toEqual(['tipoDocumento', 'numeroDocumento']);
    expect(corregido.filas[1].cambios.map((c: { campo: string }) => c.campo)).toEqual(['nombre', 'correo']);
    expect(corregido.filas[2].alertas[0]).toContain('ya tiene como propietario');

    const r = await cliente(jefe, C).post('/importaciones/aprobar', { id: corregido.id, actualizarExistentes: true });
    expect(r.body).toEqual({ propietarios: 0, actualizados: 2, unidades: 0, vinculaciones: 0, omitidas: 1 });
    const lista = await e.owner.propietario.findMany({ where: { condominioId: C }, orderBy: { nombre: 'asc' } });
    expect(lista).toMatchObject([
      { nombre: 'Persona Ficticia Cinco', tipoDocumento: 'CC', numeroDocumento: '5000001', correo: 'cinco@ejemplo.test' },
      { nombre: 'Persona Ficticia Seis Corregida', numeroDocumento: '6000001', correo: 'nuevo@ejemplo.test' },
    ]);
    expect(await eventos(e, { accion: 'propietario.actualizado', condominioId: C })).toHaveLength(2);

    // Si la ficha se editó después de la vista previa, no se pisa.
    const vieja = await cargar([['Persona Ficticia Cinco', '501-1', 'CC', '5000002', '', '']]);
    await e.owner.propietario.update({ where: { id: lista[0]!.id }, data: { numeroDocumento: '5000003' } });
    const tarde = await cliente(jefe, C).post('/importaciones/aprobar', { id: vieja.id, actualizarExistentes: true });
    expect(tarde.body).toMatchObject({ actualizados: 0, omitidas: 1 });
    expect((await e.owner.propietario.findUniqueOrThrow({ where: { id: lista[0]!.id } })).numeroDocumento).toBe('5000003');
  });

  it('la plantilla publicada se puede leer y rechaza archivos de otro tipo', async () => {
    const plantilla = readFileSync(
      join(__dirname, '../../web/public/plantilla-importacion-propietarios.xlsx'),
    );
    const r = await cliente(asistente, A).subir(plantilla);
    expect(r.status).toBe(201);
    expect(r.body.columnas.length).toBeGreaterThan(1);
    expect((await cliente(asistente, A).subir(Buffer.from('%PDF-1.4'), 'lista.pdf')).status).toBe(
      409,
    );
  });
});
