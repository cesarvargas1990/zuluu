import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProgramadorService } from '../src/programador/programador.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { bearer, crearCondominio, crearEntorno, crearUsuario, iniciarSesion, type Entorno } from './helpers/entorno';

let e: Entorno;
let A: string;
let B: string;
let inactiva: string;
let adminA: { token: string; id: string };
let adminB: { token: string; id: string };
let programador: ProgramadorService;
let prisma: PrismaService;

const fecha = (dias: number) => {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const [a, m, d] = hoy.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
};

beforeAll(async () => {
  e = await crearEntorno();
  A = await crearCondominio(e, 'Programador A');
  B = await crearCondominio(e, 'Programador B');
  inactiva = await crearCondominio(e, 'Programador inactiva');
  const ua = await crearUsuario(e, 'prog-a', { roles: [{ condominioId: A, rol: 'ADMINISTRADORA' }], mfa: true });
  const ub = await crearUsuario(e, 'prog-b', { roles: [{ condominioId: B, rol: 'ADMINISTRADORA' }], mfa: true });
  await crearUsuario(e, 'prog-inactiva', { roles: [{ condominioId: inactiva, rol: 'ADMINISTRADORA' }], activo: false });
  adminA = { ...(await iniciarSesion(e, ua)), id: ua.id };
  adminB = { ...(await iniciarSesion(e, ub)), id: ub.id };
  programador = e.app.get(ProgramadorService);
  prisma = e.app.get(PrismaService);
});

afterAll(async () => {
  if (!e) return;
  const enC = { condominioId: { in: e.condominios } };
  await e.owner.tareaAlerta.deleteMany({ where: enC });
  await e.owner.tareaEvento.deleteMany({ where: enC });
  await e.owner.tarea.deleteMany({ where: enC });
  await e.owner.tareaSerie.deleteMany({ where: enC });
  await e.owner.tareaConfig.deleteMany({ where: enC });
  await e.owner.versionDocumento.deleteMany({ where: enC });
  await e.owner.documentoDigital.deleteMany({ where: enC });
  await e.owner.accesoDocumento.deleteMany({ where: enC });
  await e.owner.actuacionDigital.deleteMany({ where: enC });
  await e.owner.obligacionDigital.deleteMany({ where: enC });
  await e.owner.expedienteDigital.deleteMany({ where: enC });
  await e.cerrar();
});

describe('scheduler de alertas', () => {
  it('enumera solo copropiedades activas, ejecuta un ciclo idempotente y aísla tenants', async () => {
    const fuera = await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM app_programador_copropiedades()`;
    expect(fuera).toEqual([]);
    const ids = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.programador', 'true', true)`;
      return tx.$queryRaw<{ id: string }[]>`SELECT id FROM app_programador_copropiedades()`;
    });
    expect(ids.map((x) => x.id)).toContain(A);
    expect(ids.map((x) => x.id)).toContain(B);
    expect(ids.map((x) => x.id)).not.toContain(inactiva);

    const crearTarea = async (sesion: { token: string; id: string }, tenant: string, nombre: string) => e.http
      .post('/api/v1/tareas')
      .set(bearer(sesion.token)).set('x-condominio-id', tenant)
      .send({ titulo: nombre, categoria: 'ADMINISTRATIVA', prioridad: 'MEDIA', responsableId: sesion.id, supervisorId: sesion.id, vencimiento: fecha(-1) });
    const ta = await crearTarea(adminA, A, 'Alerta copropiedad A');
    const tb = await crearTarea(adminB, B, 'Alerta copropiedad B');
    expect(ta.status).toBe(201);
    expect(tb.status).toBe(201);

    const primer = await programador.ejecutarCiclo();
    expect(primer.adquirido).toBe(true);
    const alertasIniciales = await e.owner.tareaAlerta.findMany({ where: { condominioId: { in: [A, B] } }, select: { condominioId: true, tareaId: true, tipo: true } });
    const segundo = await programador.ejecutarCiclo();
    expect(segundo.adquirido).toBe(true);
    const alertasFinales = await e.owner.tareaAlerta.findMany({ where: { condominioId: { in: [A, B] } }, select: { condominioId: true, tareaId: true, tipo: true } });
    expect(alertasFinales).toEqual(alertasIniciales);
    expect(alertasFinales.some((x) => x.condominioId === A && x.tareaId === ta.body.id)).toBe(true);
    expect(alertasFinales.some((x) => x.condominioId === B && x.tareaId === tb.body.id)).toBe(true);
    expect(alertasFinales.every((x) => [A, B].includes(x.condominioId))).toBe(true);
  });

  it('omite el ciclo cuando otra réplica sostiene el advisory lock', async () => {
    await prisma.$transaction(async (tx) => {
      const [{ adquirido } = { adquirido: false }] = await tx.$queryRaw<{ adquirido: boolean }[]>`SELECT pg_try_advisory_lock(7260120071) AS adquirido`;
      expect(adquirido).toBe(true);
      await expect(programador.ejecutarCiclo()).resolves.toMatchObject({ adquirido: false, copropiedades: 0 });
      await tx.$queryRaw`SELECT pg_advisory_unlock(7260120071)`;
    }, { timeout: 30_000 });
  });
});
