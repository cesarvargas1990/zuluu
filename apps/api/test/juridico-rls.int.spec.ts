/** P-JUR-3 · comprobación directa de RLS con zulu_app y protección del historial jurídico. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Prisma } from '@prisma/client';
import { bearer, borrarAuditoria, crearCondominio, crearEntorno, crearUsuario, iniciarSesion, type Entorno } from './helpers/entorno';

type S = { token: string; id: string };
type Expediente = { id: string; expedienteDigitalId: string };
let e: Entorno;
let A: string;
let B: string;
let adminA: S;
let adminB: S;
let abogadoA: string;
let abogadoB: string;
let expedienteA: Expediente;
let expedienteB: Expediente;
let actuacionA: string;
let asignacionA: string;

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

const cliente = (s: S, c: string) => {
  const con = (r: ReturnType<Entorno['http']['get']>) => r.set(bearer(s.token)).set('x-condominio-id', c);
  return {
    post: (p: string, d: object = {}) => con(e.http.post(`/api/v1${p}`)).send(d),
  };
};

async function crearAbogado(s: S, c: string, identificacion: string) {
  const r = await cliente(s, c).post('/juridico/abogados', { nombre: `Abogado ${identificacion}`, identificacion, tipo: 'EXTERNO' });
  if (r.status !== 201) throw new Error(`abogado ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body.id as string;
}

async function crearExpediente(s: S, c: string, abogadoId: string, asunto: string): Promise<Expediente> {
  const r = await cliente(s, c).post('/juridico/expedientes', { tipo: 'OTRO', asunto, abogadoId });
  if (r.status !== 201) throw new Error(`expediente ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body as Expediente;
}

async function comoZuluApp<T>(tenantId: string, consulta: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return e.owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL ROLE zulu_app');
    await tx.$queryRaw`SELECT set_config('app.condominio_id', ${tenantId}, true)`;
    return consulta(tx);
  });
}

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'Jurídico RLS A');
  B = await crearCondominio(e, 'Jurídico RLS B');
  const mk = async (alias: string, condominioId: string): Promise<S> => {
    const u = await crearUsuario(e, `jur-rls-${alias}`, { roles: [{ condominioId, rol: 'ADMINISTRADOR' }], mfa: true });
    return { ...(await iniciarSesion(e, u)), id: u.id };
  };
  adminA = await mk('admin-a', A);
  adminB = await mk('admin-b', B);
  abogadoA = await crearAbogado(adminA, A, `RLS-A-${e.sufijo}`);
  abogadoB = await crearAbogado(adminB, B, `RLS-B-${e.sufijo}`);
  expedienteA = await crearExpediente(adminA, A, abogadoA, 'Expediente ficticio tenant A');
  expedienteB = await crearExpediente(adminB, B, abogadoB, 'Expediente ficticio tenant B');
  const r = await cliente(adminA, A).post(`/juridico/expedientes/${expedienteA.id}/actuaciones`, {
    tipo: 'OTRO', fecha: hoy(), descripcion: 'Actuación ficticia protegida por RLS.',
  });
  if (r.status !== 201) throw new Error(`actuación ${r.status}: ${JSON.stringify(r.body)}`);
  actuacionA = r.body.id as string;
  asignacionA = (await e.owner.asignacionAbogado.findFirstOrThrow({ where: { condominioId: A, expedienteId: expedienteA.id } })).id;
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
  await borrarAuditoria(e.owner, enC);
  await e.cerrar();
});

describe('P-JUR-3 · RLS jurídico bajo zulu_app', () => {
  it('con app.condominio_id=B solo devuelve las filas B y oculta las filas A', async () => {
    const visibles = await comoZuluApp(B, async (tx) => {
      const expedientes = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM expediente_juridico WHERE id IN (${expedienteA.id}::uuid, ${expedienteB.id}::uuid)`;
      const abogados = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM abogado WHERE id IN (${abogadoA}::uuid, ${abogadoB}::uuid)`;
      const asignaciones = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM asignacion_abogado WHERE id IN (${asignacionA}::uuid)`;
      const actuaciones = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM actuacion_juridica WHERE id IN (${actuacionA}::uuid)`;
      return { expedientes, abogados, asignaciones, actuaciones };
    });
    expect(visibles.expedientes.map((x) => x.id)).toEqual([expedienteB.id]);
    expect(visibles.abogados.map((x) => x.id)).toEqual([abogadoB]);
    expect(visibles.asignaciones).toEqual([]);
    expect(visibles.actuaciones).toEqual([]);
  });

  it('con app.condominio_id=A sí permite leer sus filas jurídicas', async () => {
    const visibles = await comoZuluApp(A, async (tx) => {
      const expediente = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM expediente_juridico WHERE id = ${expedienteA.id}::uuid`;
      const asignacion = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM asignacion_abogado WHERE id = ${asignacionA}::uuid`;
      const actuacion = await tx.$queryRaw<{ id: string }[]>`SELECT id::text AS id FROM actuacion_juridica WHERE id = ${actuacionA}::uuid`;
      return { expediente, asignacion, actuacion };
    });
    expect(visibles.expediente.map((x) => x.id)).toEqual([expedienteA.id]);
    expect(visibles.asignacion.map((x) => x.id)).toEqual([asignacionA]);
    expect(visibles.actuacion.map((x) => x.id)).toEqual([actuacionA]);
  });

  it('actuaciones y asignaciones de A no se pueden actualizar ni borrar desde el tenant B', async () => {
    const actualizarActuacion = () => comoZuluApp(B, (tx) => tx.$executeRaw`UPDATE actuacion_juridica SET descripcion = 'alteración' WHERE id = ${actuacionA}::uuid`);
    const borrarActuacion = () => comoZuluApp(B, (tx) => tx.$executeRaw`DELETE FROM actuacion_juridica WHERE id = ${actuacionA}::uuid`);
    const actualizarAsignacion = () => comoZuluApp(B, (tx) => tx.$executeRaw`UPDATE asignacion_abogado SET fin = CURRENT_DATE WHERE id = ${asignacionA}::uuid`);
    const borrarAsignacion = () => comoZuluApp(B, (tx) => tx.$executeRaw`DELETE FROM asignacion_abogado WHERE id = ${asignacionA}::uuid`);

    await expect(actualizarActuacion()).rejects.toThrow();
    await expect(borrarActuacion()).rejects.toThrow();
    expect(await actualizarAsignacion()).toBe(0); // RLS no encuentra filas del tenant A bajo B.
    await expect(borrarAsignacion()).rejects.toThrow();
    expect(await e.owner.actuacionJuridica.findUniqueOrThrow({ where: { id: actuacionA } })).toMatchObject({ descripcion: 'Actuación ficticia protegida por RLS.' });
    expect(await e.owner.asignacionAbogado.findUniqueOrThrow({ where: { id: asignacionA } })).toMatchObject({ fin: null });
  });
});
