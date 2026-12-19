import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CAPACIDADES_POR_PERFIL,
  puedeEnPortal,
  type CapacidadPortal,
  type PerfilPortal, mesesDelPortal
} from '@zulu/shared';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { CarteraService } from '../cartera/cartera.service';
import { contexto } from '../contexto/contexto-solicitud';
import { PqrsService } from '../pqrs/pqrs.service';
import { PrismaService } from '../prisma/prisma.service';
import { RecaudosService, type ArchivoCargado } from '../recaudos/recaudos.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import { ReservasService } from '../reservas/reservas.service';
import { leerEnlacePago, leerMedios } from './portal-admin.service';
import type {
  cancelarReservaDto,
  radicarPqrsDto,
  reportarPagoDto,
  solicitarReservaDto,
  visitanteDto,
} from './portal.reglas';
import type { z } from 'zod';

const SIN_ACCESO = 'Recurso no encontrado.';

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId };
};
const dia = (d: Date) => d.toISOString().slice(0, 10);

interface Acceso {
  id: string;
  unidadId: string;
  codigo: string;
  tipo: string;
  perfil: PerfilPortal;
  propietarioId: string | null;
}

/**
 * Portal del propietario (REQ-021). Todo se acota a las unidades vinculadas al usuario en `portal_acceso`
 * (y, para el perfil propietario, a una titularidad validada y vigente); lo demás responde 404 sin revelar que existe.
 */
@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly cartera: CarteraService,
    private readonly recaudos: RecaudosService,
    private readonly pqrs: PqrsService,
    private readonly reservas: ReservasService,
  ) {}

  /** Vínculos vigentes del usuario. Un propietario que dejó de ser titular pierde el acceso a esa unidad. */
  private async accesos(): Promise<Acceso[]> {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.portalAcceso.findMany({
        where: { condominioId, usuarioId, activo: true, unidad: { activa: true } },
        include: { unidad: { select: { codigo: true, tipo: true } } },
        orderBy: { unidad: { codigo: 'asc' } },
      });
      const hoy = new Date(`${hoyEnBogota()}T00:00:00.000Z`);
      const vigentes: Acceso[] = [];
      for (const a of filas) {
        if (a.perfil === 'PROPIETARIO') {
          const titular = await tx.titularidad.findFirst({
            where: {
              condominioId,
              unidadId: a.unidadId,
              propietarioId: a.propietarioId ?? '',
              estado: 'VALIDADO',
              OR: [{ hasta: null }, { hasta: { gte: hoy } }],
            },
            select: { id: true },
          });
          if (!titular) continue;
        }
        vigentes.push({
          id: a.id,
          unidadId: a.unidadId,
          codigo: a.unidad.codigo,
          tipo: a.unidad.tipo,
          perfil: a.perfil as PerfilPortal,
          propietarioId: a.propietarioId,
        });
      }
      return vigentes;
    });
  }

  private async exigir(unidadId: string, capacidad: CapacidadPortal): Promise<Acceso> {
    const a = (await this.accesos()).find((x) => x.unidadId === unidadId);
    if (!a) throw new NotFoundException(SIN_ACCESO);
    if (!puedeEnPortal(a.perfil, capacidad)) {
      throw new ForbiddenException('Su perfil no permite esta operación.');
    }
    return a;
  }

  private nombreUsuario = async () => {
    const { usuarioId } = ctx();
    const u = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: usuarioId },
      select: { nombre: true, email: true },
    });
    return u;
  };

  async yo() {
    const { condominioId } = ctx();
    const [accesos, c] = await Promise.all([
      this.accesos(),
      this.prisma.withTenant(condominioId, (tx) =>
        tx.condominio.findUniqueOrThrow({
          where: { id: condominioId },
          select: { razonSocial: true, logoData: true, colorPrimario: true, membrete: true, config: true },
        }),
      ),
    ]);
    return {
      copropiedad: {
        razonSocial: c.razonSocial,
        logoData: c.logoData,
        colorPrimario: c.colorPrimario,
        membrete: c.membrete,
      },
      unidades: accesos.map((a) => ({
        unidadId: a.unidadId,
        codigo: a.codigo,
        tipo: a.tipo,
        perfil: a.perfil,
        capacidades: CAPACIDADES_POR_PERFIL[a.perfil],
      })),
      mediosPago: leerMedios(c.config),
      enlacePago: leerEnlacePago(c.config),
    };
  }

  // ── Cartera ──
  async estadoCuenta(unidadId: string) {
    await this.exigir(unidadId, 'estado_cuenta');
    const e = await this.cartera.estadoDeCuenta(unidadId);
    await this.auditar('portal.estado_cuenta_consultado', 'unidad', unidadId);
    // Se publica una proyección explícita: nada de gestiones de cobro, compromisos ni datos de otros titulares.
    return {
      corte: e.corte,
      unidad: e.unidad,
      totales: e.totales,
      obligaciones: e.obligaciones.map((o) => ({
        id: o.id,
        numeroVisible: o.numeroVisible,
        concepto: o.concepto,
        periodo: o.periodo,
        descripcion: o.descripcion,
        fechaEmision: o.fechaEmision,
        fechaVencimiento: o.fechaVencimiento,
        valor: o.valor,
        saldo: o.saldo,
        vencida: o.vencida,
      })),
      movimientos: e.movimientos.map((m) => ({
        id: m.id,
        fecha: m.fecha,
        tipo: m.tipo,
        obligacion: m.obligacion,
        concepto: m.concepto,
        periodo: m.periodo,
        descripcion: m.descripcion,
        recaudo: m.recaudo,
        cargo: m.cargo,
        abono: m.abono,
        saldo: m.saldo,
      })),
      pagosEnRevision: e.recaudosSinVerificar,
    };
  }

  async pagos(unidadId: string) {
    await this.exigir(unidadId, 'estado_cuenta');
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const lista = await tx.recaudo.findMany({
        where: { condominioId, unidadId },
        orderBy: [{ fechaPago: 'desc' }, { numero: 'desc' }],
        take: 300,
        include: { soportes: { select: { id: true } } },
      });
      return lista.map((r) => ({
        id: r.id,
        numeroVisible: `RC-${String(r.numero).padStart(4, '0')}`,
        fechaPago: dia(r.fechaPago),
        periodo: r.periodo,
        valor: r.valor,
        medio: r.medio,
        referencia: r.referencia,
        estado: r.estado,
        observacionVerificacion: r.estado === 'OBSERVADO' ? r.observacionVerificacion : null,
        tieneSoporte: r.soportes.length > 0,
      }));
    });
  }

  /** Un espacio por mes: cuota cargada (si la hay) y los comprobantes reportados. Sin meses futuros. */
  async meses(unidadId: string) {
    await this.exigir(unidadId, 'estado_cuenta');
    const { obligaciones } = await this.cartera.estadoDeCuenta(unidadId);
    const pagos = await this.pagos(unidadId);
    const conDeuda = obligaciones.filter((o) => Number(o.saldo) > 0).map((o) => o.periodo);
    return mesesDelPortal(hoyEnBogota(), conDeuda).map((periodo) => {
      const cuotas = obligaciones.filter((o) => o.periodo === periodo);
      return {
        periodo,
        cuota: cuotas.length
          ? {
              valor: cuotas.reduce((s, o) => s.plus(o.valor), new Prisma.Decimal(0)),
              saldo: cuotas.reduce((s, o) => s.plus(o.saldo), new Prisma.Decimal(0)),
              vencida: cuotas.some((o) => o.vencida && Number(o.saldo) > 0),
            }
          : null,
        comprobantes: pagos.filter((p) => p.periodo === periodo),
      };
    });
  }

  async reportarPago(d: z.infer<typeof reportarPagoDto>, comprobante?: ArchivoCargado) {
    const a = await this.exigir(d.unidadId, 'reportar_pago');
    if (!comprobante) throw new BadRequestException('Seleccione el comprobante.');
    // Los meses anteriores al año en curso solo se admiten si todavía se deben.
    const hoy = hoyEnBogota();
    const conDeuda = d.periodo < `${hoy.slice(0, 4)}-01`
      ? (await this.cartera.estadoDeCuenta(a.unidadId)).obligaciones.filter((o) => Number(o.saldo) > 0).map((o) => o.periodo)
      : [];
    if (!mesesDelPortal(hoy, conDeuda).includes(d.periodo)) {
      throw new BadRequestException('Solo puede subir comprobantes hasta el mes actual, desde enero o de cuotas pendientes.');
    }
    const u = await this.nombreUsuario();
    const r = await this.recaudos.registrar({
      fechaPago: d.fechaPago,
      valor: d.valor,
      medio: d.medio,
      referencia: d.referencia,
      banco: d.banco,
      observacion: d.observacion,
      unidadId: a.unidadId,
      propietarioId: a.propietarioId,
      pagador: u.nombre,
      confirmarDuplicado: true,
    }, { periodo: d.periodo, soporte: comprobante });
    await this.auditar('portal.pago_reportado', 'recaudo', r.id);
    return r;
  }

  async subirSoporte(recaudoId: string, archivo: ArchivoCargado) {
    await this.exigirRecaudoPropio(recaudoId);
    return this.recaudos.subirSoporte(recaudoId, archivo);
  }

  /** Solo el pago reportado por el propio usuario y todavía sin verificar admite comprobante. */
  private async exigirRecaudoPropio(id: string) {
    const { condominioId, usuarioId } = ctx();
    const r = await this.prisma.withTenant(condominioId, (tx) =>
      tx.recaudo.findFirst({ where: { id, condominioId, creadoPor: usuarioId }, select: { unidadId: true, estado: true } }),
    );
    if (!r?.unidadId) throw new NotFoundException(SIN_ACCESO);
    await this.exigir(r.unidadId, 'reportar_pago');
    if (r.estado !== 'PENDIENTE' && r.estado !== 'OBSERVADO') {
      throw new ConflictException('Este pago ya fue procesado y no admite cambios.');
    }
  }

  // ── PQRS ──
  async radicarPqrs(d: z.infer<typeof radicarPqrsDto>) {
    const a = await this.exigir(d.unidadId, 'pqrs');
    const u = await this.nombreUsuario();
    return this.pqrs.radicar({
      tipo: d.tipo,
      canal: 'WEB',
      asunto: d.asunto,
      descripcion: d.descripcion,
      solicitanteNombre: u.nombre,
      solicitanteCorreo: u.email,
      unidadId: a.unidadId,
      propietarioId: a.propietarioId ?? undefined,
      prioridad: 'MEDIA',
      claveIdempotencia: d.claveIdempotencia,
    });
  }

  async misPqrs() {
    const { condominioId, usuarioId } = ctx();
    const unidades = (await this.accesos()).filter((a) => puedeEnPortal(a.perfil, 'pqrs'));
    return this.prisma.withTenant(condominioId, async (tx) => {
      const casos = await tx.pqrsCaso.findMany({
        where: { condominioId, creadoPor: usuarioId, unidadId: { in: unidades.map((u) => u.unidadId) } },
        orderBy: { numero: 'desc' },
        take: 100,
        include: { unidad: { select: { codigo: true } } },
      });
      return casos.map((c) => ({
        id: c.id,
        codigo: `PQRS-${String(c.numero).padStart(4, '0')}`,
        tipo: c.tipo,
        asunto: c.asunto,
        estado: c.estado,
        unidad: c.unidad?.codigo ?? null,
        fechaRadicacion: dia(c.fechaRadicacion),
        fechaVencimiento: c.fechaVencimiento ? dia(c.fechaVencimiento) : null,
      }));
    });
  }

  async detallePqrs(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.pqrsCaso.findFirst({
        where: { id, condominioId, creadoPor: usuarioId },
        include: {
          unidad: { select: { codigo: true } },
          respuestas: { orderBy: { version: 'asc' } },
          actuaciones: { orderBy: { createdAt: 'asc' } },
        },
      });
      if (!c) throw new NotFoundException(SIN_ACCESO);
      return {
        id: c.id,
        codigo: `PQRS-${String(c.numero).padStart(4, '0')}`,
        tipo: c.tipo,
        asunto: c.asunto,
        descripcion: c.descripcion,
        estado: c.estado,
        unidad: c.unidad?.codigo ?? null,
        fechaRadicacion: dia(c.fechaRadicacion),
        fechaVencimiento: c.fechaVencimiento ? dia(c.fechaVencimiento) : null,
        // Historial de comunicaciones: solo lo dirigido al solicitante (nunca notas internas ni respuestas fallidas).
        respuestas: c.respuestas
          .filter((r) => r.estado !== 'FALLIDA')
          .map((r) => ({ version: r.version, canal: r.canal, contenido: r.contenido, fecha: r.createdAt })),
        historial: c.actuaciones
          .filter((x) => ['RADICACION', 'RESPUESTA', 'CIERRE'].includes(String(x.tipo)))
          .map((x) => ({ tipo: x.tipo, descripcion: x.descripcion, fecha: x.createdAt })),
      };
    });
  }

  // ── Reservas ──
  async zonas() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const z = await tx.resZona.findMany({ where: { condominioId, activa: true }, orderBy: { nombre: 'asc' } });
      return z.map((x) => ({
        id: x.id,
        nombre: x.nombre,
        descripcion: x.descripcion,
        capacidad: x.capacidad,
        horaApertura: x.horaApertura,
        horaCierre: x.horaCierre,
        duracionMinMin: x.duracionMinMin,
        duracionMaxMin: x.duracionMaxMin,
        tarifa: x.tarifa,
        deposito: x.deposito,
        reglas: x.reglas,
      }));
    });
  }

  disponibilidad(zonaId: string, fecha: string) {
    return this.reservas.disponibilidad(zonaId, fecha);
  }

  async solicitarReserva(d: z.infer<typeof solicitarReservaDto>) {
    const a = await this.exigir(d.unidadId, 'reservas');
    const u = await this.nombreUsuario();
    return this.reservas.radicar({
      zonaId: d.zonaId,
      unidadId: a.unidadId,
      propietarioId: a.propietarioId ?? undefined,
      solicitante: u.nombre,
      solicitanteCorreo: u.email,
      fecha: d.fecha,
      horaInicio: d.horaInicio,
      horaFin: d.horaFin,
      asistentes: d.asistentes,
      aceptoCondiciones: d.aceptoCondiciones,
      claveIdempotencia: d.claveIdempotencia ?? randomUUID(),
    });
  }

  async misReservas() {
    const { condominioId, usuarioId } = ctx();
    const unidades = (await this.accesos()).filter((a) => puedeEnPortal(a.perfil, 'reservas'));
    return this.prisma.withTenant(condominioId, async (tx) => {
      const lista = await tx.resReserva.findMany({
        where: { condominioId, creadoPor: usuarioId, unidadId: { in: unidades.map((u) => u.unidadId) } },
        orderBy: { inicio: 'desc' },
        take: 100,
        include: { zona: { select: { nombre: true } }, pagos: { select: { concepto: true, estado: true, importe: true } } },
      });
      return lista.map((r) => ({
        id: r.id,
        codigo: r.codigo,
        zona: r.zona.nombre,
        inicio: r.inicio,
        fin: r.fin,
        asistentes: r.asistentes,
        estado: r.estado,
        motivoDecision: r.motivoDecision,
        pagos: r.pagos,
      }));
    });
  }

  async cancelarReserva(id: string, d: z.infer<typeof cancelarReservaDto>) {
    const { condominioId, usuarioId } = ctx();
    const propia = await this.prisma.withTenant(condominioId, (tx) =>
      tx.resReserva.findFirst({ where: { id, condominioId, creadoPor: usuarioId }, select: { unidadId: true } }),
    );
    if (!propia?.unidadId) throw new NotFoundException(SIN_ACCESO);
    await this.exigir(propia.unidadId, 'reservas');
    return this.reservas.cancelar(id, d.motivo);
  }

  // ── Visitantes ──
  async visitantes() {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await tx.portalVisitante.findMany({
        where: { condominioId, solicitanteId: usuarioId },
        orderBy: { fechaVisita: 'desc' },
        take: 100,
        include: { unidad: { select: { codigo: true } } },
      });
      return v.map((x) => ({
        id: x.id,
        unidad: x.unidad.codigo,
        nombre: x.nombre,
        documento: x.documento,
        placa: x.placa,
        fechaVisita: dia(x.fechaVisita),
        motivo: x.motivo,
        estado: x.estado,
        motivoDecision: x.motivoDecision,
      }));
    });
  }

  /** El propietario solo solicita: la Administración autoriza o rechaza (`PortalAdminService.resolverVisitante`). */
  async solicitarVisitante(d: z.infer<typeof visitanteDto>) {
    const a = await this.exigir(d.unidadId, 'visitantes');
    const { condominioId, usuarioId } = ctx();
    if (d.fechaVisita < hoyEnBogota()) {
      throw new ConflictException('La fecha de la visita no puede ser anterior a hoy.');
    }
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await tx.portalVisitante.create({
        data: {
          condominioId,
          unidadId: a.unidadId,
          solicitanteId: usuarioId,
          nombre: d.nombre,
          documento: d.documento ?? null,
          placa: d.placa?.toUpperCase() ?? null,
          fechaVisita: new Date(`${d.fechaVisita}T00:00:00.000Z`),
          motivo: d.motivo ?? null,
        },
      });
      await this.auditoria.registrar(tx, {
        accion: 'portal.visitante_solicitado',
        objetoTipo: 'portal_visitante',
        objetoId: v.id,
        condominioId,
        despues: { unidad: a.codigo, fechaVisita: d.fechaVisita },
      });
      return { id: v.id, estado: v.estado };
    });
  }

  async cancelarVisitante(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await tx.portalVisitante.findFirst({ where: { id, condominioId, solicitanteId: usuarioId } });
      if (!v) throw new NotFoundException(SIN_ACCESO);
      if (v.estado !== 'SOLICITADA' && v.estado !== 'AUTORIZADA') {
        throw new ConflictException(`La solicitud ya está ${v.estado === 'CANCELADA' ? 'cancelada' : 'rechazada'}.`);
      }
      await tx.portalVisitante.update({ where: { id }, data: { estado: 'CANCELADA', canceladoEn: new Date() } });
      await this.auditoria.registrar(tx, {
        accion: 'portal.visitante_cancelado',
        objetoTipo: 'portal_visitante',
        objetoId: id,
        condominioId,
      });
      return { id, estado: 'CANCELADA' };
    });
  }

  // ── Comunicados y novedades ──
  async comunicados() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.portalComunicado.findMany({
        where: { condominioId, anuladoEn: null },
        orderBy: { publicadoEn: 'desc' },
        take: 100,
        select: { id: true, tipo: true, titulo: true, cuerpo: true, publicadoEn: true },
      });
      return c;
    });
  }

  /** Avisos derivados del estado actual (sin persistir): vencimientos, respuestas, decisiones y comunicados recientes. */
  async novedades() {
    const { condominioId, usuarioId } = ctx();
    const accesos = await this.accesos();
    const unidadesCartera = accesos.filter((a) => puedeEnPortal(a.perfil, 'estado_cuenta')).map((a) => a.unidadId);
    const hoy = hoyEnBogota();
    const hace30 = new Date(Date.now() - 30 * 86_400_000);
    return this.prisma.withTenant(condominioId, async (tx) => {
      const [obligaciones, pqrs, reservas, comunicados] = await Promise.all([
        tx.obligacion.findMany({
          where: { condominioId, unidadId: { in: unidadesCartera }, fechaVencimiento: { lte: new Date(`${hoy}T00:00:00.000Z`) } },
          include: { movimientos: { select: { tipo: true, valor: true } }, unidad: { select: { codigo: true } } },
          orderBy: { fechaVencimiento: 'asc' },
          take: 200,
        }),
        tx.pqrsCaso.findMany({
          where: { condominioId, creadoPor: usuarioId, estado: { in: ['RESPONDIDA', 'CERRADA'] }, updatedAt: { gte: hace30 } },
          select: { id: true, numero: true, asunto: true, estado: true, updatedAt: true },
        }),
        tx.resReserva.findMany({
          where: { condominioId, creadoPor: usuarioId, estado: { in: ['AUTORIZADA', 'RECHAZADA'] }, updatedAt: { gte: hace30 } },
          include: { zona: { select: { nombre: true } } },
        }),
        tx.portalComunicado.findMany({
          where: { condominioId, anuladoEn: null, publicadoEn: { gte: hace30 } },
          orderBy: { publicadoEn: 'desc' },
          take: 10,
          select: { id: true, tipo: true, titulo: true, publicadoEn: true },
        }),
      ]);
      const { calcularSaldo } = await import('../cartera/cartera.reglas');
      const vencidas = obligaciones
        .map((o) => ({ o, s: calcularSaldo(o.movimientos, dia(o.fechaVencimiento), hoy) }))
        .filter((x) => x.s.saldo.gt(0));
      return [
        ...vencidas.map(({ o, s }) => ({
          tipo: 'VENCIMIENTO',
          titulo: `Obligación vencida · ${o.unidad.codigo} · ${o.periodo}`,
          detalle: `Saldo pendiente $${s.saldo.toFixed(2)}`,
          fecha: dia(o.fechaVencimiento),
          ruta: '/portal/cuenta',
        })),
        ...pqrs.map((p) => ({
          tipo: 'PQRS',
          titulo: `${p.estado === 'CERRADA' ? 'Caso cerrado' : 'Respuesta a su solicitud'} · PQRS-${String(p.numero).padStart(4, '0')}`,
          detalle: p.asunto,
          fecha: dia(p.updatedAt),
          ruta: `/portal/pqrs/${p.id}`,
        })),
        ...reservas.map((r) => ({
          tipo: 'RESERVA',
          titulo: `Reserva ${r.estado === 'AUTORIZADA' ? 'autorizada' : 'rechazada'} · ${r.zona.nombre}`,
          detalle: r.codigo,
          fecha: dia(r.updatedAt),
          ruta: '/portal/reservas',
        })),
        ...comunicados.map((c) => ({
          tipo: 'COMUNICADO',
          titulo: c.titulo,
          detalle: c.tipo,
          fecha: dia(c.publicadoEn),
          ruta: '/portal/comunicados',
        })),
      ].sort((a, b) => b.fecha.localeCompare(a.fecha));
    });
  }

  private async auditar(accion: string, objetoTipo: string, objetoId: string) {
    const { condominioId } = ctx();
    await this.prisma.withTenant(condominioId, (tx) =>
      this.auditoria.registrar(tx, { accion, objetoTipo, objetoId, condominioId }),
    );
  }
}
