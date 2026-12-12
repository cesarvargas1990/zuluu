/**
 * Copropiedad DEMO para ver el portal de propietarios (REQ-021). Todo es ficticio.
 * Crea una copropiedad aparte («Conjunto Demo Portal») con usuarios de los tres perfiles y un administrador,
 * unidades, cartera, pagos, zonas, comunicados y medios de pago. No toca ninguna copropiedad real.
 *
 * La contraseña de los usuarios demo NO está en el código: se recibe en PORTAL_DEMO_PASSWORD.
 * Idempotente: si la copropiedad ya existe, solo vuelve a fijar la contraseña de los usuarios demo.
 * Uso (rol owner, DATABASE_URL): PORTAL_DEMO_PASSWORD='…' pnpm --filter @zulu/api exec tsx prisma/seed-portal-demo.ts
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { hashPassword, validarPolitica } from '../src/auth/password';

const prisma = new PrismaClient();
const D = (n: number) => new Prisma.Decimal(n);
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const NIT = 'DEMO-PORTAL-001';

const USUARIOS = {
  admin: { email: 'admin.demo@portal.test', nombre: 'Administrador Demo' },
  propietario: { email: 'propietario.demo@portal.test', nombre: 'Propietario Demo' },
  arrendatario: { email: 'arrendatario.demo@portal.test', nombre: 'Arrendatario Demo' },
  residente: { email: 'residente.demo@portal.test', nombre: 'Residente Demo' },
} as const;

async function main() {
  const clave = process.env.PORTAL_DEMO_PASSWORD;
  if (!clave) throw new Error('Defina PORTAL_DEMO_PASSWORD (contraseña de los usuarios demo).');
  const problema = validarPolitica(clave);
  if (problema) throw new Error(problema);
  const passwordHash = await hashPassword(clave);

  const existente = await prisma.condominio.findUnique({ where: { nit: NIT } });
  const condominio =
    existente ??
    (await prisma.condominio.create({
      data: {
        razonSocial: 'Conjunto Demo Portal (datos ficticios)',
        nit: NIT,
        ciudad: 'Cali',
        direccion: 'Calle 1 # 2-3 (ficticia)',
        representanteLegal: 'Administrador Demo',
        correoContacto: 'contacto.demo@portal.test',
        colorPrimario: '#0b2e1a',
        membrete: 'Conjunto Demo Portal · documento de demostración',
        config: {
          mediosPago: [
            { nombre: 'Transferencia bancaria', instrucciones: 'Cuenta de ahorros demo 000-000000-00 a nombre del Conjunto Demo (ficticia).' },
            { nombre: 'Consignación', instrucciones: 'Convenio demo 12345. Reporte el comprobante en este portal.' },
          ],
        },
      },
    }));
  const condominioId = condominio.id;

  // Usuarios (globales): se crean o se les vuelve a fijar la contraseña.
  const ids: Record<string, string> = {};
  for (const [clave2, u] of Object.entries(USUARIOS)) {
    const x = await prisma.usuario.upsert({
      where: { email: u.email },
      create: { ...u, passwordHash },
      update: { passwordHash, activo: true, intentosFallidos: 0, bloqueadoHasta: null },
    });
    ids[clave2] = x.id;
  }
  await prisma.membresia.upsert({
    where: { condominioId_usuarioId_rol: { condominioId, usuarioId: ids.admin!, rol: 'ADMINISTRADOR' } },
    create: { condominioId, usuarioId: ids.admin!, rol: 'ADMINISTRADOR' },
    update: { activo: true },
  });
  for (const k of ['propietario', 'arrendatario', 'residente'] as const) {
    await prisma.membresia.upsert({
      where: { condominioId_usuarioId_rol: { condominioId, usuarioId: ids[k]!, rol: 'PROPIETARIO' } },
      create: { condominioId, usuarioId: ids[k]!, rol: 'PROPIETARIO' },
      update: { activo: true },
    });
  }
  if (existente) {
    console.log('La copropiedad demo ya existía: se restableció la contraseña de los usuarios demo.');
    return;
  }

  const admin = ids.admin!;
  // Unidades y titulares
  const unidad = (codigo: string, cuota: number) =>
    prisma.unidadPrivada.create({ data: { condominioId, codigo, tipo: 'VILLA', cuotaMensual: D(cuota), areaM2: D(120), coeficiente: D(0.0125) } });
  const [v101, v102, v201] = await Promise.all([unidad('Villa 101', 580000), unidad('Villa 102', 580000), unidad('Villa 201', 620000)]);
  const demo = await prisma.propietario.create({ data: { condominioId, nombre: USUARIOS.propietario.nombre, tipoDocumento: 'CC', numeroDocumento: '1000000001', correo: USUARIOS.propietario.email } });
  const otro = await prisma.propietario.create({ data: { condominioId, nombre: 'Vecino Ficticio', tipoDocumento: 'CC', numeroDocumento: '1000000002' } });
  for (const [p, u] of [[demo, v101], [demo, v102], [otro, v201]] as const) {
    await prisma.titularidad.create({ data: { condominioId, propietarioId: p.id, unidadId: u.id, tipo: 'TITULAR', estado: 'VALIDADO', desde: dia('2025-01-01') } });
  }
  // Accesos al portal
  const acceso = (usuarioId: string, unidadId: string, perfil: string, propietarioId?: string) =>
    prisma.portalAcceso.create({ data: { condominioId, usuarioId, unidadId, perfil, propietarioId: propietarioId ?? null, creadoPor: admin } });
  await acceso(ids.propietario!, v101.id, 'PROPIETARIO', demo.id);
  await acceso(ids.propietario!, v102.id, 'PROPIETARIO', demo.id);
  await acceso(ids.arrendatario!, v101.id, 'ARRENDATARIO');
  await acceso(ids.residente!, v101.id, 'RESIDENTE');

  // Cartera: cuotas jul–dic 2026. V-101 al día salvo diciembre; V-102 en mora desde octubre.
  const periodos = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  let numObl = 0;
  let numRec = 0;
  const cargar = async (u: { id: string }, cuota: number, pagadosHasta: number, propietarioId: string, nombre: string) => {
    for (const [i, periodo] of periodos.entries()) {
      const emision = dia(`${periodo}-01`);
      const o = await prisma.obligacion.create({
        data: { condominioId, numero: ++numObl, unidadId: u.id, concepto: 'CUOTA_ADMINISTRACION', periodo, descripcion: `Cuota de administración ${periodo}`, fechaEmision: emision, fechaVencimiento: dia(`${periodo}-10`), valor: D(cuota), origen: 'GENERACION', creadoPor: admin },
      });
      await prisma.movimientoCartera.create({ data: { condominioId, unidadId: u.id, obligacionId: o.id, tipo: 'CARGO', valor: D(cuota), fecha: emision, descripcion: o.descripcion, creadoPor: admin } });
      if (i >= pagadosHasta) continue;
      const fechaPago = dia(`${periodo}-08`);
      const r = await prisma.recaudo.create({
        data: { condominioId, numero: ++numRec, unidadId: u.id, propietarioId, pagador: nombre, fechaPago, valor: D(cuota), medio: 'TRANSFERENCIA', referencia: `DEMO-${String(numRec).padStart(4, '0')}`, banco: 'Banco Demo', estado: 'VERIFICADO', revisadoPor: admin, revisadoEn: new Date(fechaPago.getTime() + 86_400_000), creadoPor: admin },
      });
      const imp = await prisma.imputacionRecaudo.create({ data: { condominioId, recaudoId: r.id, concepto: 'CUOTA_ADMINISTRACION', periodo, valorObligacion: D(cuota), valorAplicado: D(cuota), obligacionId: o.id } });
      await prisma.movimientoCartera.create({ data: { condominioId, unidadId: u.id, obligacionId: o.id, tipo: 'PAGO', valor: D(cuota), fecha: fechaPago, recaudoId: r.id, imputacionId: imp.id, descripcion: `Pago RC-${String(r.numero).padStart(4, '0')}`, creadoPor: admin } });
    }
  };
  await cargar(v101, 580000, 5, demo.id, demo.nombre); // debe diciembre
  await cargar(v102, 580000, 3, demo.id, demo.nombre); // debe oct, nov y dic
  await cargar(v201, 620000, 6, otro.id, otro.nombre);
  // Intereses de mora de V-102 y un pago reportado por el propietario que aún no se verifica
  const interes = await prisma.obligacion.create({
    data: { condominioId, numero: ++numObl, unidadId: v102.id, concepto: 'INTERESES', periodo: '2026-11', descripcion: 'Intereses de mora (demo)', fechaEmision: dia('2026-11-30'), fechaVencimiento: dia('2026-12-15'), valor: D(18500), origen: 'MANUAL', creadoPor: admin },
  });
  await prisma.movimientoCartera.create({ data: { condominioId, unidadId: v102.id, obligacionId: interes.id, tipo: 'CARGO', valor: D(18500), fecha: dia('2026-11-30'), descripcion: interes.descripcion, creadoPor: admin } });
  await prisma.recaudo.create({
    data: { condominioId, numero: ++numRec, unidadId: v102.id, propietarioId: demo.id, pagador: demo.nombre, fechaPago: dia('2026-12-10'), valor: D(580000), medio: 'CONSIGNACION', referencia: 'DEMO-REPORTE-1', banco: 'Banco Demo', observacion: 'Pago reportado desde el portal (demo).', creadoPor: ids.propietario! },
  });

  // Zonas comunes, comunicados y un visitante
  await prisma.resZona.create({ data: { condominioId, nombre: 'Salón social', descripcion: 'Salón para eventos (demo).', capacidad: 40, horaApertura: '08:00', horaCierre: '22:00', duracionMinMin: 60, duracionMaxMin: 360, anticipacionMinDias: 1, anticipacionMaxDias: 90, tarifa: D(150000), deposito: D(200000), reglas: 'Entregar limpio y sin música después de las 10 p. m.', creadoPor: admin } });
  await prisma.resZona.create({ data: { condominioId, nombre: 'Cancha múltiple', capacidad: 20, horaApertura: '06:00', horaCierre: '21:00', duracionMinMin: 60, duracionMaxMin: 120, anticipacionMinDias: 0, anticipacionMaxDias: 30, creadoPor: admin } });
  await prisma.portalComunicado.create({ data: { condominioId, tipo: 'CIRCULAR', titulo: 'Corte programado de agua', cuerpo: 'El sábado entre las 8:00 a. m. y la 1:00 p. m. habrá suspensión del servicio de agua por mantenimiento de tanques. (Comunicado de demostración.)', creadoPor: admin } });
  await prisma.portalComunicado.create({ data: { condominioId, tipo: 'CONVOCATORIA', titulo: 'Asamblea ordinaria de copropietarios', cuerpo: 'Se convoca a la asamblea ordinaria el último sábado de marzo a las 9:00 a. m. en el salón social. (Convocatoria de demostración.)', creadoPor: admin } });
  await prisma.portalVisitante.create({ data: { condominioId, unidadId: v101.id, solicitanteId: ids.propietario!, nombre: 'Visitante Ficticio', documento: '1000000099', placa: 'DEM123', fechaVisita: dia('2026-12-20'), motivo: 'Visita familiar (demo)' } });

  console.log('Copropiedad demo creada: «Conjunto Demo Portal (datos ficticios)».');
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
