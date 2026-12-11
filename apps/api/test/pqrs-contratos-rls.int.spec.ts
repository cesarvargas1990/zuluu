/** RLS de PQRS y contratos, y permisos de solo inserción de sus historiales. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Prisma } from '@prisma/client';
import { bearer, borrarAuditoria, crearCondominio, crearEntorno, crearUsuario, iniciarSesion, type Entorno } from './helpers/entorno';

type Sesion = { token: string; id: string };
let e: Entorno;
let A: string;
let B: string;
let adminA: Sesion;
let adminB: Sesion;
let casoA: string;
let casoB: string;
let actuacionA: string;
let contratoA: string;
let contratoB: string;
let versionA: string;
const fecha = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

const cliente = (s: Sesion, c: string) => {
  const con = (r: ReturnType<Entorno['http']['get']>) => r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    get: (p: string) => con(e.http.get(`/api/v1${p}`)),
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
  };
};
async function comoZuluApp<T>(condominioId: string | null, consulta: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return e.owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL ROLE zulu_app');
    if (condominioId) await tx.$queryRaw`SELECT set_config('app.condominio_id', ${condominioId}, true)`;
    return consulta(tx);
  });
}

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'PQRS contratos RLS A');
  B = await crearCondominio(e, 'PQRS contratos RLS B');
  const mk = async (alias: string, c: string): Promise<Sesion> => {
    const u = await crearUsuario(e, `pqc-rls-${alias}`, { roles: [{ condominioId: c, rol: 'ADMINISTRADOR' }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id };
  };
  adminA = await mk('admin-a', A);
  adminB = await mk('admin-b', B);
  const radicar = async (s: Sesion, key: string) => {
    const r = await cliente(s, s === adminA ? A : B).post('/pqrs/casos', { tipo: 'PETICION', canal: 'WEB', asunto: `Caso ${key}`, descripcion: 'Descripción ficticia', solicitanteNombre: 'Persona Ficticia', claveIdempotencia: key });
    if (r.status !== 201) throw new Error(`PQRS ${r.status}: ${JSON.stringify(r.body)}`);
    return r.body.id as string;
  };
  casoA = await radicar(adminA, `pqc-a-${e.sufijo}`);
  casoB = await radicar(adminB, `pqc-b-${e.sufijo}`);
  const act = await cliente(adminA, A).post(`/pqrs/casos/${casoA}/actuaciones`, { descripcion: 'Actuación ficticia protegida.' });
  if (act.status !== 201) throw new Error(`actuación ${act.status}: ${JSON.stringify(act.body)}`);
  actuacionA = (await e.owner.pqrsActuacion.findFirstOrThrow({ where: { condominioId: A, casoId: casoA, descripcion: 'Actuación ficticia protegida.' } })).id;
  const crearContrato = async (s: Sesion, c: string, sufijo: string) => {
    const proveedor = await cliente(s, c).post('/contratos/proveedores', { nombre: `Proveedor ficticio ${sufijo}`, nit: `90${e.sufijo}${sufijo === 'A' ? '1' : '2'}` });
    if (proveedor.status !== 201) throw new Error(`proveedor ${proveedor.status}: ${JSON.stringify(proveedor.body)}`);
    const r = await cliente(s, c).post('/contratos', { numero: `CT-RLS-${e.sufijo}-${sufijo}`, proveedorId: proveedor.body.id, objeto: 'Servicio ficticio', valor: '1000', fechaInicio: fecha(), fechaFin: '2027-12-31' });
    if (r.status !== 201) throw new Error(`contrato ${r.status}: ${JSON.stringify(r.body)}`);
    return r.body as { id: string };
  };
  const [ca, cb] = await Promise.all([crearContrato(adminA, A, 'A'), crearContrato(adminB, B, 'B')]);
  contratoA = ca.id;
  contratoB = cb.id;
  const version = await e.owner.contratoVersion.create({ data: { condominioId: A, contratoId: contratoA, version: 1, valor: '1000', fechaInicio: new Date(`${fecha()}T00:00:00Z`), fechaFin: new Date('2027-12-31T00:00:00Z'), creadoPor: adminA.id } });
  versionA = version.id;
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.pqrsRespuesta.deleteMany({ where: enC });
  await e.owner.pqrsActuacion.deleteMany({ where: enC });
  await e.owner.pqrsAsignacion.deleteMany({ where: enC });
  await e.owner.pqrsCaso.deleteMany({ where: enC });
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
  await borrarAuditoria(e.owner, enC);
  await e.cerrar();
});

describe('RLS de PQRS y contratos', () => {
  it('zulu_app con tenant B solo lee sus casos y contratos; sin tenant no ve filas', async () => {
    const b = await comoZuluApp(B, async (tx) => ({
      casos: await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM pqrs_caso WHERE id IN (${casoA}::uuid, ${casoB}::uuid)`,
      contratos: await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM contrato WHERE id IN (${contratoA}::uuid, ${contratoB}::uuid)`,
    }));
    expect(b.casos.map((x) => x.id)).toEqual([casoB]);
    expect(b.contratos.map((x) => x.id)).toEqual([contratoB]);
    const sinTenant = await comoZuluApp(null, async (tx) => ({
      casos: await tx.$queryRaw`SELECT id FROM pqrs_caso WHERE id IN (${casoA}::uuid, ${casoB}::uuid)`,
      contratos: await tx.$queryRaw`SELECT id FROM contrato WHERE id IN (${contratoA}::uuid, ${contratoB}::uuid)`,
    }));
    expect(sinTenant).toEqual({ casos: [], contratos: [] });
  });

  it('los endpoints autenticados de B ocultan los identificadores de A', async () => {
    expect((await cliente(adminB, B).get(`/pqrs/casos/${casoA}`)).status).toBe(404);
    expect((await cliente(adminB, B).get(`/contratos/${contratoA}`)).status).toBe(404);
    expect((await cliente(adminB, B).get('/pqrs/casos')).body.map((x: { id: string }) => x.id)).not.toContain(casoA);
    expect((await cliente(adminB, B).get('/contratos')).body.map((x: { id: string }) => x.id)).not.toContain(contratoA);
  });

  it('zulu_app niega UPDATE y DELETE sobre actuaciones PQRS y versiones de contrato', async () => {
    for (const [tabla, id, asignacion] of [
      ['pqrs_actuacion', actuacionA, `descripcion = 'alterada'`],
      ['contrato_version', versionA, 'valor = 2000'],
    ]) {
      await expect(comoZuluApp(A, (tx) => tx.$executeRawUnsafe(`UPDATE ${tabla} SET ${asignacion} WHERE id = '${id}'::uuid`))).rejects.toThrow();
      await expect(comoZuluApp(A, (tx) => tx.$executeRawUnsafe(`DELETE FROM ${tabla} WHERE id = '${id}'::uuid`))).rejects.toThrow();
    }
    expect(await e.owner.pqrsActuacion.findUniqueOrThrow({ where: { id: actuacionA } })).toMatchObject({ descripcion: 'Actuación ficticia protegida.' });
    expect((await e.owner.contratoVersion.findUniqueOrThrow({ where: { id: versionA } })).valor.toString()).toBe('1000');
  });
});
