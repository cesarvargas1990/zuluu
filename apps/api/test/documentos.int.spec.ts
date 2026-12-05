/**
 * REQ-006 · Gestión documental. Cubre CA-01 a CA-08 del requerimiento, más permisos de
 * Consejo, validación de formato e integridad del archivo almacenado.
 * Datos ficticios. Requiere `pnpm db:up` + migraciones.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';

// El servicio lee la ruta de almacenamiento al cargar el módulo: debe fijarse antes.
const almacen = await vi.hoisted(async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zulu-docs-')));
  process.env.DOCUMENTOS_STORAGE_PATH = dir;
  return dir;
});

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
let asistente: S;
let contadora: S;
let consejo: S;
let villa66: string;

const PDF = (extra = '') => Buffer.from(`%PDF-1.4\n% oficio ficticio ${extra}\n%%EOF\n`);
const PDF_MIME = 'application/pdf';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const hoja = (filas: string[][]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), 'Hoja1');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
};

const cliente = (s: S, c: string) => {
  const con = (r: ReturnType<Entorno['http']['get']>) =>
    r.set(bearer(s.token)).set('x-condominio-id', c);
  const binario = (r: ReturnType<Entorno['http']['get']>) =>
    con(r)
      .buffer(true)
      .parse((res, cb) => {
        const partes: Buffer[] = [];
        res.on('data', (p: Buffer) => partes.push(p));
        res.on('end', () => cb(null, Buffer.concat(partes)));
      });
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    getBin: (p: string) => binario(e.http.get(`/api/v1${p}`)),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
    patch: (p: string, d: object = {}) => con(e.http.patch(`/api/v1${p}`)).send(d),
    borrar: (p: string) => con(e.http.delete(`/api/v1${p}`)),
    subir: (
      p: string,
      archivo: Buffer,
      nombreArchivo: string,
      mime: string,
      campos: Record<string, string> = {},
    ) => {
      let r = con(e.http.post(`/api/v1${p}`));
      for (const [k, v] of Object.entries(campos)) r = r.field(k, v);
      return r.attach('archivo', archivo, { filename: nombreArchivo, contentType: mime });
    },
  };
};

let secuencia = 0;
async function expediente(s: S, c: string, extra: object = {}) {
  secuencia += 1;
  const r = await cliente(s, c).post('/documentos/expedientes', {
    area: '06',
    codigo: `EXP-${e.sufijo}-${secuencia}`,
    titulo: `Expediente ficticio ${secuencia}`,
    ...extra,
  });
  if (r.status !== 201) throw new Error(`expediente ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string };
}
async function documento(
  s: S,
  c: string,
  expedienteId: string,
  contenido: Buffer = PDF(),
  campos: Record<string, string> = {},
  nombreArchivo = 'oficio.pdf',
  mime = PDF_MIME,
) {
  const r = await cliente(s, c).subir(
    `/documentos/expedientes/${expedienteId}/documentos`,
    contenido,
    nombreArchivo,
    mime,
    { nombre: 'Oficio ficticio', categoria: 'Oficio', ...campos },
  );
  if (r.status !== 201) throw new Error(`documento ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as { id: string };
}
const detalle = async (s: S, c: string, id: string) =>
  (await cliente(s, c).get(`/documentos/expedientes/${id}`)).body as {
    documentos: { id: string; versiones: { id: string; numero: number; sha256: string }[] }[];
    obligaciones: { vencimientoVerificado: boolean }[];
  };

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'A');
  B = await crearCondominio(e, 'B');
  const mk = async (
    alias: string,
    condominioId: string,
    rol: 'ADMINISTRADORA' | 'ASISTENTE' | 'CONTADORA' | 'CONSEJO',
  ): Promise<S> => {
    const u = await crearUsuario(e, alias, {
      roles: [{ condominioId, rol }],
      mfa: rol === 'ADMINISTRADORA' || rol === 'CONTADORA',
    });
    return { ...(await iniciarSesion(e, u)), id: u.id };
  };
  admin = await mk('doc-admin', A, 'ADMINISTRADORA');
  adminB = await mk('doc-adminb', B, 'ADMINISTRADORA');
  asistente = await mk('doc-asistente', A, 'ASISTENTE');
  contadora = await mk('doc-contadora', A, 'CONTADORA');
  consejo = await mk('doc-consejo', A, 'CONSEJO');
  villa66 = (
    await e.owner.unidadPrivada.create({
      data: { condominioId: A, codigo: 'Villa 66', tipo: 'VILLA' },
    })
  ).id;
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.relacionDocumento.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
  rmSync(almacen, { recursive: true, force: true });
});

describe('REQ-006 · gestión documental', () => {
  it('CA-01: carga un PDF en un expediente ambiental y lo recupera por radicado', async () => {
    const exp = await expediente(admin, A, { titulo: 'Oficio CVC vertimientos' });
    await documento(admin, A, exp.id, PDF('cvc'), { radicado: 'RAD-2026-0457' });
    const r = await cliente(admin, A).get('/documentos?buscar=RAD-2026-0457');
    expect(r.status).toBe(200);
    expect((r.body as { id: string }[]).map((x) => x.id)).toEqual([exp.id]);
  });

  it('CA-02: busca por villa, proveedor y palabra clave del contenido', async () => {
    const porVilla = await expediente(admin, A, {
      titulo: 'Reparación cubierta',
      unidadId: villa66,
    });
    const porProveedor = await expediente(admin, A, { titulo: 'Contrato Fortox mantenimiento' });
    const porTexto = await expediente(admin, A, { titulo: 'Soporte técnico' });
    await documento(
      admin,
      A,
      porTexto.id,
      hoja([['Informe de vertimientos', 'Caudal 12 l/s']]),
      {},
      'informe.xlsx',
      XLSX_MIME,
    );
    const ids = async (q: string) =>
      ((await cliente(admin, A).get(`/documentos?buscar=${encodeURIComponent(q)}`)).body as {
        id: string;
      }[]).map((x) => x.id);
    expect(await ids('Villa 66')).toContain(porVilla.id);
    expect(await ids('Fortox')).toEqual([porProveedor.id]);
    expect(await ids('vertimientos')).toContain(porTexto.id);
    expect(await ids('Fortox')).not.toContain(porVilla.id);
  });

  it('CA-03: una nueva versión conserva el original, descargable y con su huella', async () => {
    const exp = await expediente(admin, A);
    const original = PDF('original');
    const doc = await documento(admin, A, exp.id, original);
    const nueva = PDF('corregido');
    const r = await cliente(admin, A).subir(
      `/documentos/expedientes/${exp.id}/documentos/${doc.id}/versiones`,
      nueva,
      'oficio-v2.pdf',
      PDF_MIME,
    );
    expect(r.status).toBe(201);
    const d = await detalle(admin, A, exp.id);
    const versiones = d.documentos[0]!.versiones;
    expect(versiones.map((v) => v.numero)).toEqual([2, 1]);
    const v1 = versiones.find((v) => v.numero === 1)!;
    expect(v1.sha256).toBe(sha(original));
    const bajada = await cliente(admin, A).getBin(
      `/documentos/expedientes/${exp.id}/documentos/${doc.id}/versiones/${v1.id}`,
    );
    expect(bajada.status).toBe(200);
    expect(sha(bajada.body as Buffer)).toBe(sha(original));
  });

  it('HU-05: compara dos versiones e identifica original y vigente', async () => {
    const exp = await expediente(admin, A);
    const doc = await documento(
      admin, A, exp.id, hoja([['Cláusula 1', 'Plazo 30 días'], ['Cláusula 2', 'Pago contado']]),
      {}, 'contrato.xlsx', XLSX_MIME,
    );
    await cliente(admin, A).subir(
      `/documentos/expedientes/${exp.id}/documentos/${doc.id}/versiones`,
      hoja([['Cláusula 1', 'Plazo 30 días'], ['Cláusula 2', 'Pago a 60 días'], ['Cláusula 3', 'Multa']]),
      'contrato-v2.xlsx', XLSX_MIME,
    );
    const [v2, v1] = (await detalle(admin, A, exp.id)).documentos[0]!.versiones;
    const r = await cliente(admin, A).get(
      `/documentos/expedientes/${exp.id}/documentos/${doc.id}/comparar?de=${v1!.id}&a=${v2!.id}`,
    );
    expect(r.status).toBe(200);
    expect(r.body.de).toMatchObject({ numero: 1, esOriginal: true, esVigente: false });
    expect(r.body.a).toMatchObject({ numero: 2, esOriginal: false, esVigente: true });
    expect(r.body.identicas).toBe(false);
    expect(r.body.diferencias).toMatchObject({ nombreArchivo: true, contenido: true });
    expect(r.body.texto).toMatchObject({ disponible: true, lineasAgregadas: 2, lineasEliminadas: 1 });
    expect(r.body.texto.contenido).toBeUndefined();
    const igual = await cliente(admin, A).get(
      `/documentos/expedientes/${exp.id}/documentos/${doc.id}/comparar?de=${v1!.id}&a=${v1!.id}`,
    );
    expect(igual.body.identicas).toBe(true);
    expect(
      await eventos(e, { accion: 'documentos.versiones.comparadas', objetoId: doc.id }),
    ).toHaveLength(2);
    // Sin permiso o desde otro condominio no se compara.
    const otra = await expediente(admin, A, { area: '04' });
    const docJ = await documento(admin, A, otra.id);
    const vj = (await detalle(admin, A, otra.id)).documentos[0]!.versiones[0]!;
    expect(
      (await cliente(contadora, A).get(
        `/documentos/expedientes/${otra.id}/documentos/${docJ.id}/comparar?de=${vj.id}&a=${vj.id}`,
      )).status,
    ).toBe(403);
    expect(
      (await cliente(adminB, B).get(
        `/documentos/expedientes/${exp.id}/documentos/${doc.id}/comparar?de=${v1!.id}&a=${v2!.id}`,
      )).status,
    ).toBe(404);
    expect(
      (await cliente(admin, A).get(
        `/documentos/expedientes/${exp.id}/documentos/${doc.id}/comparar?de=${v1!.id}&a=${vj.id}`,
      )).status,
    ).toBe(404);
  });

  it('CA-04: un perfil sin permiso no lo ve, no lo busca ni lo descarga', async () => {
    const exp = await expediente(admin, A, { area: '04', titulo: 'Caso jurídico reservado' });
    const doc = await documento(admin, A, exp.id, PDF('juridico'), { radicado: 'RAD-JUR-77' });
    const v = (await detalle(admin, A, exp.id)).documentos[0]!.versiones[0]!;
    const c = cliente(contadora, A);
    expect((await c.get(`/documentos/expedientes/${exp.id}`)).status).toBe(403);
    expect(
      (await c.getBin(`/documentos/expedientes/${exp.id}/documentos/${doc.id}/versiones/${v.id}`))
        .status,
    ).toBe(403);
    const busqueda = await c.get('/documentos?buscar=RAD-JUR-77');
    expect(busqueda.status).toBe(200);
    expect(busqueda.body).toEqual([]);
  });

  it('CA-05: otro condominio no accede ni con la URL directa ni cambiando el encabezado', async () => {
    const exp = await expediente(admin, A);
    const doc = await documento(admin, A, exp.id);
    const v = (await detalle(admin, A, exp.id)).documentos[0]!.versiones[0]!;
    const rutaDescarga = `/documentos/expedientes/${exp.id}/documentos/${doc.id}/versiones/${v.id}`;
    expect((await cliente(adminB, B).get(`/documentos/expedientes/${exp.id}`)).status).toBe(404);
    expect((await cliente(adminB, B).getBin(rutaDescarga)).status).toBe(404);
    expect((await cliente(adminB, B).getBin(`/documentos/expedientes/${exp.id}/exportar`)).status).toBe(404);
    // Con el encabezado del otro condominio tampoco: 404 sin revelar que existe.
    expect((await cliente(adminB, A).get(`/documentos/expedientes/${exp.id}`)).status).toBe(404);
    expect((await cliente(adminB, A).get('/documentos')).status).toBe(404);
    expect(((await cliente(adminB, B).get('/documentos')).body as unknown[]).length).toBe(0);
  });

  it('CA-06: exporta el expediente con índice, metadatos y archivos íntegros', async () => {
    const exp = await expediente(admin, A, { titulo: 'Expediente a exportar' });
    const a = PDF('uno');
    const b = hoja([['dato', 'valor']]);
    await documento(admin, A, exp.id, a, { radicado: 'RAD-EXP-1' });
    await documento(admin, A, exp.id, b, {}, 'datos.xlsx', XLSX_MIME);
    const r = await cliente(admin, A).getBin(`/documentos/expedientes/${exp.id}/exportar`);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('application/gzip');
    const dir = mkdtempSync(join(tmpdir(), 'zulu-export-'));
    try {
      const tgz = join(dir, 'expediente.tar.gz');
      writeFileSync(tgz, r.body as Buffer);
      const salida = join(dir, 'x');
      execFileSync('mkdir', [salida]);
      execFileSync('tar', ['-xzf', tgz, '-C', salida]);
      const indice = JSON.parse(readFileSync(join(salida, 'indice.json'), 'utf8')) as {
        documentos: { nombreArchivo: string; sha256: string; radicado: string | null }[];
      };
      expect(indice.documentos).toHaveLength(2);
      for (const d of indice.documentos) {
        expect(sha(readFileSync(join(salida, d.nombreArchivo)))).toBe(d.sha256);
      }
      expect(indice.documentos.map((d) => d.sha256).sort()).toEqual([sha(a), sha(b)].sort());
      expect(readdirSync(salida)).toHaveLength(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('CA-07: audita quién cargó, versionó, descargó y exportó', async () => {
    const exp = await expediente(admin, A);
    const doc = await documento(admin, A, exp.id);
    await cliente(admin, A).subir(
      `/documentos/expedientes/${exp.id}/documentos/${doc.id}/versiones`,
      PDF('v2'),
      'v2.pdf',
      PDF_MIME,
    );
    const v = (await detalle(admin, A, exp.id)).documentos[0]!.versiones[0]!;
    await cliente(admin, A).getBin(
      `/documentos/expedientes/${exp.id}/documentos/${doc.id}/versiones/${v.id}`,
    );
    await cliente(admin, A).getBin(`/documentos/expedientes/${exp.id}/exportar`);
    const cargado = await eventos(e, { accion: 'documentos.archivo.cargado', objetoId: doc.id });
    expect(cargado).toHaveLength(1);
    expect(cargado[0]!.actorId).toBe(admin.id);
    expect(await eventos(e, { accion: 'documentos.version.creada', actorId: admin.id })).not.toHaveLength(0);
    const descargado = await eventos(e, { accion: 'documentos.archivo.descargado', objetoId: doc.id });
    expect(descargado).toHaveLength(1);
    expect(descargado[0]!.actorId).toBe(admin.id);
    expect(
      await eventos(e, { accion: 'documentos.expediente.exportado', objetoId: exp.id }),
    ).toHaveLength(1);
  });

  it('CA-08: un vencimiento sin validar queda "por verificar" y no genera alerta', async () => {
    const exp = await expediente(admin, A, { fechaVencimiento: '2020-01-01' });
    const o = await cliente(admin, A).post(`/documentos/expedientes/${exp.id}/obligaciones`, {
      titulo: 'Presentar informe',
      fechaVencimiento: '2020-01-01',
    });
    expect(o.status).toBe(201);
    expect(o.body.vencimientoVerificado).toBe(false);
    const fila = ((await cliente(admin, A).get('/documentos')).body as { id: string; alerta: string }[]).find(
      (x) => x.id === exp.id,
    );
    expect(fila?.alerta).toBe('POR_VERIFICAR');
    const verificado = await cliente(admin, A).patch(`/documentos/expedientes/${exp.id}`, {
      estado: 'ABIERTO',
      vencimientoVerificado: true,
    });
    expect(verificado.status).toBe(200);
    const despues = ((await cliente(admin, A).get('/documentos')).body as { id: string; alerta: string }[]).find(
      (x) => x.id === exp.id,
    );
    expect(despues?.alerta).toBe('VENCIDO');
  });

  it('rechaza formatos no permitidos y contenido que no coincide con la extensión', async () => {
    const exp = await expediente(admin, A);
    const url = `/documentos/expedientes/${exp.id}/documentos`;
    const campos = { nombre: 'Archivo', categoria: 'Prueba' };
    const exe = await cliente(admin, A).subir(url, Buffer.from('MZ'), 'virus.exe', 'application/octet-stream', campos);
    expect(exe.status).toBe(400);
    const falso = await cliente(admin, A).subir(url, Buffer.from('no soy un pdf'), 'falso.pdf', PDF_MIME, campos);
    expect(falso.status).toBe(400);
    expect(((await detalle(admin, A, exp.id)).documentos)).toHaveLength(0);
  });

  it('un archivo alterado en el almacén no se entrega (validación de integridad)', async () => {
    const exp = await expediente(admin, A);
    const doc = await documento(admin, A, exp.id, PDF('integro'));
    const v = (await detalle(admin, A, exp.id)).documentos[0]!.versiones[0]!;
    const fila = await e.owner.versionDocumento.findFirstOrThrow({ where: { id: v.id } });
    const ruta = join(almacen, fila.rutaPrivada);
    const bueno = readFileSync(ruta);
    writeFileSync(ruta, Buffer.concat([bueno, Buffer.from('alterado')]));
    const r = await cliente(admin, A).getBin(
      `/documentos/expedientes/${exp.id}/documentos/${doc.id}/versiones/${v.id}`,
    );
    expect(r.status).toBe(400);
    writeFileSync(ruta, bueno);
  });

  it('el Consejo solo ve lo compartido y no descarga si se compartió solo para consulta', async () => {
    const exp = await expediente(admin, A, { titulo: 'Expediente para el Consejo' });
    const doc = await documento(admin, A, exp.id);
    const v = (await detalle(admin, A, exp.id)).documentos[0]!.versiones[0]!;
    const c = cliente(consejo, A);
    const rutaDescarga = `/documentos/expedientes/${exp.id}/documentos/${doc.id}/versiones/${v.id}`;
    expect((await c.get(`/documentos/expedientes/${exp.id}`)).status).toBe(403);
    expect(((await c.get('/documentos')).body as unknown[]).length).toBe(0);
    const solo = await cliente(admin, A).post(`/documentos/expedientes/${exp.id}/compartir`, {
      usuarioId: consejo.id,
      puedeDescargar: false,
    });
    expect(solo.status).toBe(201);
    expect((await c.get(`/documentos/expedientes/${exp.id}`)).status).toBe(200);
    expect((await c.getBin(rutaDescarga)).status).toBe(403);
    expect((await c.getBin(`/documentos/expedientes/${exp.id}/exportar`)).status).toBe(403);
    await cliente(admin, A).post(`/documentos/expedientes/${exp.id}/compartir`, {
      usuarioId: consejo.id,
      puedeDescargar: true,
    });
    expect((await c.getBin(rutaDescarga)).status).toBe(200);
    const revocado = await cliente(admin, A).borrar(
      `/documentos/expedientes/${exp.id}/compartir/${consejo.id}`,
    );
    expect(revocado.status).toBe(200);
    expect((await c.getBin(rutaDescarga)).status).toBe(403);
  });

  it('un rol sin permiso de exportar no puede exportar ni generar el informe', async () => {
    const exp = await expediente(admin, A);
    const c = cliente(asistente, A);
    expect((await c.getBin(`/documentos/expedientes/${exp.id}/exportar`)).status).toBe(403);
    expect((await c.getBin(`/documentos/expedientes/${exp.id}/reporte`)).status).toBe(403);
  });
});
