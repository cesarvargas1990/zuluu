import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  diasEntreFechas, evaluarTransicionReserva, horasHabilitadas, instanteLocal, ocupacionPorcentaje, validarSolicitud, validarZona,
  type Accion, type AreaCodigo, type EstadoReserva,
} from '@zulu/shared';
import { randomUUID } from 'node:crypto';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Mailer } from '../auth/mailer';
import { evaluarPermiso } from '../autorizacion/evaluar-permiso';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota, parsearValor } from '../recaudos/recaudos.reglas';
import type { ActualizarZona, CrearZona, Filtros, Radicar } from './reservas.dto';

type Tx = Prisma.TransactionClient;
type FilaZona = Prisma.ResZonaGetPayload<object>;
type FilaReserva = Prisma.ResReservaGetPayload<object>;
const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
/** Hora local de Bogotá (UTC−5) de un instante. */
const local = (d: Date) => new Date(d.getTime() - 5 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');
const diaLocal = (d: Date) => local(d).slice(0, 10);
const TEXTO_EVENTO: Record<string, string> = {
  RADICADA: 'Solicitud radicada', AUTORIZADA: 'Reserva autorizada', RECHAZADA: 'Reserva rechazada', CANCELADA: 'Reserva cancelada', REPROGRAMADA: 'Reserva reprogramada', RECORDATORIO: 'Recordatorio de reserva',
};

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId, roles: c.roles ?? [], membresiaIds: c.membresiaIds ?? [] };
};

@Injectable()
export class ReservasService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService, private readonly mailer: Mailer) {}

  // ───────────────────────────── Utilidades ─────────────────────────────

  private async puede(tx: Tx, area: AreaCodigo, accion: Accion) {
    const { roles, membresiaIds } = ctx();
    const permisos = await tx.permiso.findMany({ where: { membresiaId: { in: membresiaIds }, revocadoEn: null }, select: { area: true, accion: true, efecto: true, expedienteId: true } });
    return evaluarPermiso({ roles, permisos, area, accion }).permitido;
  }

  private reglas(z: FilaZona) {
    return { capacidad: z.capacidad, horaApertura: z.horaApertura, horaCierre: z.horaCierre, duracionMinMin: z.duracionMinMin, duracionMaxMin: z.duracionMaxMin, anticipacionMinDias: z.anticipacionMinDias, anticipacionMaxDias: z.anticipacionMaxDias };
  }

  private dinero(v: string | number, mensaje: string) {
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.]/g, '') || 'x');
    if (n === 0 || String(v) === '0') return new Prisma.Decimal(0);
    const d = parsearValor(v);
    if (!d) throw new ConflictException(mensaje);
    return d;
  }

  private async evento(tx: Tx, reservaId: string, accion: string, extra: { anterior?: object; nuevo?: object; motivo?: string } = {}) {
    const { condominioId, usuarioId } = ctx();
    await tx.resEvento.create({ data: { condominioId, reservaId, actorId: usuarioId, accion, anterior: extra.anterior, nuevo: extra.nuevo, motivo: extra.motivo ?? null } });
    await this.auditoria.registrar(tx, { accion: `reserva.${accion.toLowerCase()}`, objetoTipo: 'res_reserva', objetoId: reservaId, condominioId, despues: { ...extra.nuevo, motivo: extra.motivo } });
  }

  private async bloquearZona(tx: Tx, zonaId: string) {
    const { condominioId } = ctx();
    const f = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM res_zona WHERE id = ${zonaId}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
    if (!f.length) throw new NotFoundException('No se encontró la zona.');
  }

  private async cargarReserva(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const informe = await tx.resReserva.findFirst({ where: { condominioId, id }, select: { zonaId: true } });
    if (!informe) throw new NotFoundException('No se encontró la reserva.');
    // Orden fijo (zona y luego reserva) para evitar bloqueos mutuos entre decisiones concurrentes.
    await this.bloquearZona(tx, informe.zonaId);
    await tx.$queryRaw`SELECT id FROM res_reserva WHERE id = ${id}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
    const r = await tx.resReserva.findFirstOrThrow({ where: { condominioId, id }, include: { zona: true, pagos: true } });
    return r;
  }

  /** Conflictos de una franja con reservas autorizadas y bloqueos activos (RN-02). */
  private async conflictos(tx: Tx, zonaId: string, franja: { inicio: Date; fin: Date }, excluirReservaId?: string) {
    const { condominioId } = ctx();
    const [reservas, bloqueos] = await Promise.all([
      tx.resReserva.findMany({ where: { condominioId, zonaId, estado: 'AUTORIZADA', inicio: { lt: franja.fin }, fin: { gt: franja.inicio }, ...(excluirReservaId ? { NOT: { id: excluirReservaId } } : {}) }, select: { id: true, codigo: true, inicio: true, fin: true } }),
      tx.resBloqueo.findMany({ where: { condominioId, zonaId, activo: true, inicio: { lt: franja.fin }, fin: { gt: franja.inicio } }, select: { id: true, inicio: true, fin: true } }),
    ]);
    return { reservas, bloqueos, hay: reservas.length + bloqueos.length > 0 };
  }

  private exigirLibre(c: { hay: boolean }) {
    if (c.hay) throw new ConflictException('Franja no disponible');
  }

  private async notificar(tx: Tx, r: { id: string; solicitanteCorreo: string | null; propietarioId: string | null }, evento: string) {
    const { condominioId } = ctx();
    let correo = r.solicitanteCorreo;
    if (!correo && r.propietarioId) correo = (await tx.propietario.findFirst({ where: { condominioId, id: r.propietarioId }, select: { correo: true } }))?.correo ?? null;
    await tx.resNotificacion.createMany({ data: [{ condominioId, reservaId: r.id, evento, destinatario: correo }], skipDuplicates: true });
    return (await tx.resNotificacion.findMany({ where: { condominioId, reservaId: r.id, evento, estado: { in: ['PENDIENTE', 'FALLIDA'] } }, select: { id: true } })).map((n) => n.id);
  }

  /** Envía fuera de la transacción; un fallo queda registrado y se reintenta, nunca se oculta. */
  private async despachar(ids: string[]) {
    if (!ids.length) return { enviadas: 0, fallidas: 0 };
    const { condominioId } = ctx();
    const filas = await this.prisma.withTenant(condominioId, (tx) => tx.resNotificacion.findMany({ where: { condominioId, id: { in: ids }, estado: { in: ['PENDIENTE', 'FALLIDA'] } }, include: { reserva: { select: { codigo: true, inicio: true, fin: true, zona: { select: { nombre: true } } } } } }));
    const res: { id: string; estado: 'ENVIADA' | 'FALLIDA'; detalle: string }[] = [];
    for (const n of filas) {
      if (!n.destinatario) { res.push({ id: n.id, estado: 'FALLIDA', detalle: 'La reserva no tiene correo de contacto.' }); continue; }
      try {
        await this.mailer.enviar({ para: n.destinatario, asunto: `${TEXTO_EVENTO[n.evento] ?? n.evento}: ${n.reserva.codigo}`, texto: `${TEXTO_EVENTO[n.evento] ?? n.evento}. ${n.reserva.codigo} · ${n.reserva.zona.nombre} · ${local(n.reserva.inicio)} a ${local(n.reserva.fin).slice(11)}.` });
        res.push({ id: n.id, estado: 'ENVIADA', detalle: 'El servidor de correo aceptó el mensaje.' });
      } catch { res.push({ id: n.id, estado: 'FALLIDA', detalle: 'El servidor de correo no aceptó el mensaje.' }); }
    }
    await this.prisma.withTenant(condominioId, async (tx) => {
      for (const r of res) await tx.resNotificacion.update({ where: { id: r.id }, data: { estado: r.estado, detalle: r.detalle, intentos: { increment: 1 }, enviadaEn: r.estado === 'ENVIADA' ? new Date() : null } });
    });
    return { enviadas: res.filter((r) => r.estado === 'ENVIADA').length, fallidas: res.filter((r) => r.estado === 'FALLIDA').length };
  }

  // ───────────────────────────── Zonas (16.01) ─────────────────────────────

  private armarZona(base: Partial<FilaZona> & Record<string, unknown>, dto: CrearZona | ActualizarZona) {
    const tarifa = dto.tarifa === undefined ? new Prisma.Decimal((base.tarifa as Prisma.Decimal | undefined) ?? 0) : this.dinero(dto.tarifa, 'Tarifa inválida');
    const deposito = dto.deposito === undefined ? new Prisma.Decimal((base.deposito as Prisma.Decimal | undefined) ?? 0) : this.dinero(dto.deposito, 'Tarifa inválida');
    const d = { ...base, ...Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) } as FilaZona;
    const v = validarZona({ capacidad: d.capacidad, horaApertura: d.horaApertura, horaCierre: d.horaCierre, duracionMinMin: d.duracionMinMin, duracionMaxMin: d.duracionMaxMin, anticipacionMinDias: d.anticipacionMinDias, anticipacionMaxDias: d.anticipacionMaxDias, tarifa: tarifa.toNumber(), deposito: deposito.toNumber() });
    if (!v.ok) throw new ConflictException(v.mensaje);
    return { ...Object.fromEntries(Object.entries(dto).filter(([k, v]) => v !== undefined && k !== 'tarifa' && k !== 'deposito')), tarifa, deposito };
  }

  async crearZona(dto: CrearZona) {
    const { condominioId, usuarioId } = ctx();
    const datos = this.armarZona({}, dto);
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const z = await tx.resZona.create({ data: { ...(datos as Prisma.ResZonaUncheckedCreateInput), condominioId, creadoPor: usuarioId } });
        await this.auditoria.registrar(tx, { accion: 'reserva.zona_creada', objetoTipo: 'res_zona', objetoId: z.id, condominioId, despues: { nombre: z.nombre } });
        return { id: z.id, mensaje: 'Zona registrada' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe una zona con ese nombre.');
      throw e;
    }
  }

  async actualizarZona(id: string, dto: ActualizarZona) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquearZona(tx, id);
      const z = await tx.resZona.findFirstOrThrow({ where: { condominioId, id } });
      const datos = this.armarZona(z as never, dto);
      await tx.resZona.update({ where: { id }, data: datos as Prisma.ResZonaUncheckedUpdateInput });
      await this.auditoria.registrar(tx, { accion: 'reserva.zona_actualizada', objetoTipo: 'res_zona', objetoId: id, condominioId, antes: { nombre: z.nombre, capacidad: z.capacidad }, despues: { cambios: Object.keys(dto) } });
      return { id, mensaje: 'Zona actualizada' };
    });
  }

  private vistaZona(z: FilaZona) {
    return { id: z.id, nombre: z.nombre, descripcion: z.descripcion, capacidad: z.capacidad, horaApertura: z.horaApertura, horaCierre: z.horaCierre, duracionMinMin: z.duracionMinMin, duracionMaxMin: z.duracionMaxMin, anticipacionMinDias: z.anticipacionMinDias, anticipacionMaxDias: z.anticipacionMaxDias, tarifa: z.tarifa.toString(), deposito: z.deposito.toString(), reglas: z.reglas, activa: z.activa };
  }

  async listarZonas() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => (await tx.resZona.findMany({ where: { condominioId }, orderBy: { nombre: 'asc' } })).map((z) => this.vistaZona(z)));
  }

  // ───────────────────────────── Disponibilidad y solicitudes (16.02) ─────────────────────────────

  /** Calendario del día: solo franjas y códigos (minimización de datos para consulta de acceso). */
  async disponibilidad(zonaId: string, fecha: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const z = await tx.resZona.findFirst({ where: { condominioId, id: zonaId } });
      if (!z) throw new NotFoundException('No se encontró la zona.');
      const dia = { inicio: instanteLocal(fecha, '00:00'), fin: new Date(instanteLocal(fecha, '00:00').getTime() + 86_400_000) };
      const [reservas, bloqueos] = await Promise.all([
        tx.resReserva.findMany({ where: { condominioId, zonaId, estado: { in: ['AUTORIZADA', 'PENDIENTE', 'FINALIZADA'] }, inicio: { lt: dia.fin }, fin: { gt: dia.inicio } }, orderBy: { inicio: 'asc' }, select: { codigo: true, estado: true, inicio: true, fin: true } }),
        tx.resBloqueo.findMany({ where: { condominioId, zonaId, activo: true, inicio: { lt: dia.fin }, fin: { gt: dia.inicio } }, orderBy: { inicio: 'asc' }, select: { motivo: true, origen: true, inicio: true, fin: true } }),
      ]);
      const franja = (d: Date) => local(d).slice(11);
      return {
        zona: { id: z.id, nombre: z.nombre, horaApertura: z.horaApertura, horaCierre: z.horaCierre, capacidad: z.capacidad },
        fecha,
        ocupado: [
          ...reservas.map((r) => ({ tipo: r.estado === 'PENDIENTE' ? 'SOLICITUD' : 'RESERVA', estado: r.estado, codigo: r.codigo, horaInicio: franja(r.inicio), horaFin: franja(r.fin), garantiza: r.estado !== 'PENDIENTE' })),
          ...bloqueos.map((b) => ({ tipo: 'BLOQUEO', estado: b.origen, codigo: null, horaInicio: franja(b.inicio), horaFin: franja(b.fin), garantiza: true })),
        ].sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)),
      };
    });
  }

  async radicar(dto: Radicar) {
    const { condominioId, usuarioId } = ctx();
    const clave = dto.claveIdempotencia ?? randomUUID();
    const hoy = hoyEnBogota();
    let ids: string[] = [];
    try {
      const r = await this.prisma.withTenant(condominioId, async (tx) => {
        const previa = await tx.resReserva.findFirst({ where: { condominioId, claveIdempotencia: clave } });
        if (previa) return { id: previa.id, codigo: previa.codigo, estado: previa.estado, repetida: true, mensaje: 'Solicitud radicada' };
        const z = await tx.resZona.findFirst({ where: { condominioId, id: dto.zonaId } });
        if (!z) throw new NotFoundException('No se encontró la zona.');
        if (!z.activa) throw new ConflictException('La zona no está disponible para reservas.');
        const v = validarSolicitud(this.reglas(z), { fecha: dto.fecha, horaInicio: dto.horaInicio, horaFin: dto.horaFin, asistentes: dto.asistentes, hoy });
        if (!v.ok) throw new ConflictException(v.mensaje);
        if (dto.unidadId && !(await tx.unidadPrivada.findFirst({ where: { condominioId, id: dto.unidadId }, select: { id: true } }))) throw new NotFoundException('No se encontró el inmueble.');
        if (dto.propietarioId && !(await tx.propietario.findFirst({ where: { condominioId, id: dto.propietarioId }, select: { id: true } }))) throw new NotFoundException('No se encontró el propietario.');
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reserva:${condominioId}`}, 0))`;
        const max = await tx.resReserva.aggregate({ where: { condominioId }, _max: { consecutivo: true } });
        const consecutivo = (max._max.consecutivo ?? 0) + 1;
        const codigo = `RES-${String(consecutivo).padStart(4, '0')}`;
        const digital = await tx.expedienteDigital.create({ data: { condominioId, area: '01', codigo, titulo: `${codigo} · ${z.nombre}`.slice(0, 240), asunto: `Reserva de ${z.nombre}`, confidencial: false, creadoPor: usuarioId } });
        const res = await tx.resReserva.create({ data: {
          condominioId, consecutivo, codigo, zonaId: z.id, unidadId: dto.unidadId ?? null, propietarioId: dto.propietarioId ?? null, solicitante: dto.solicitante, solicitanteCorreo: dto.solicitanteCorreo ?? null,
          inicio: instanteLocal(dto.fecha, dto.horaInicio), fin: instanteLocal(dto.fecha, dto.horaFin), asistentes: dto.asistentes, aceptoCondiciones: dto.aceptoCondiciones, claveIdempotencia: clave, expedienteDigitalId: digital.id, creadoPor: usuarioId,
        } });
        const pagos: Prisma.ResPagoCreateManyInput[] = [];
        if (z.tarifa.gt(0)) pagos.push({ condominioId, reservaId: res.id, concepto: 'COBRO', importe: z.tarifa });
        if (z.deposito.gt(0)) pagos.push({ condominioId, reservaId: res.id, concepto: 'DEPOSITO', importe: z.deposito });
        if (pagos.length) await tx.resPago.createMany({ data: pagos, skipDuplicates: true });
        await this.evento(tx, res.id, 'RADICADA', { nuevo: { codigo, zona: z.nombre, inicio: local(res.inicio), fin: local(res.fin), asistentes: dto.asistentes } });
        ids = await this.notificar(tx, res, 'RADICADA');
        return { id: res.id, codigo, estado: res.estado, repetida: false, mensaje: 'Solicitud radicada' };
      });
      await this.despachar(ids);
      return r;
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('La solicitud ya fue radicada.');
      throw e;
    }
  }

  // ───────────────────────────── Consulta ─────────────────────────────

  private vistaReserva(r: FilaReserva & { zona: { nombre: string } }, nombres?: Map<string, string>) {
    return {
      id: r.id, codigo: r.codigo, zonaId: r.zonaId, zona: r.zona.nombre, solicitante: r.solicitante, unidadId: r.unidadId, propietarioId: r.propietarioId, fecha: diaLocal(r.inicio), horaInicio: local(r.inicio).slice(11), horaFin: local(r.fin).slice(11),
      asistentes: r.asistentes, estado: r.estado, version: r.version, motivoDecision: r.motivoDecision, decididoPor: r.decididoPor ? nombres?.get(r.decididoPor) ?? null : null,
      reprogramacion: r.propuestaInicio && r.propuestaFin ? { fecha: diaLocal(r.propuestaInicio), horaInicio: local(r.propuestaInicio).slice(11), horaFin: local(r.propuestaFin).slice(11), motivo: r.propuestaMotivo } : null,
    };
  }

  private async consultar(tx: Tx, f: Filtros) {
    const { condominioId } = ctx();
    return tx.resReserva.findMany({
      where: {
        condominioId, ...(f.zonaId ? { zonaId: f.zonaId } : {}), ...(f.estado ? { estado: f.estado } : {}),
        ...(f.desde || f.hasta ? { inicio: { ...(f.desde ? { gte: instanteLocal(f.desde, '00:00') } : {}), ...(f.hasta ? { lt: new Date(instanteLocal(f.hasta, '00:00').getTime() + 86_400_000) } : {}) } } : {}),
        ...(f.buscar ? { OR: [{ codigo: { contains: f.buscar, mode: 'insensitive' } }, { solicitante: { contains: f.buscar, mode: 'insensitive' } }] } : {}),
      },
      orderBy: [{ inicio: 'asc' }], take: 500, include: { zona: { select: { nombre: true } } },
    });
  }

  async listar(f: Filtros) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => (await this.consultar(tx, f)).map((r) => this.vistaReserva(r)));
  }

  async detalle(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const r = await tx.resReserva.findFirst({ where: { condominioId, id }, include: { zona: true, pagos: { orderBy: { concepto: 'asc' } } } });
      if (!r) throw new NotFoundException('No se encontró la reserva.');
      const [eventos, novedades, notificaciones] = await Promise.all([
        tx.resEvento.findMany({ where: { condominioId, reservaId: id }, orderBy: { createdAt: 'asc' } }),
        tx.resNovedad.findMany({ where: { condominioId, reservaId: id }, orderBy: { createdAt: 'asc' } }),
        tx.resNotificacion.findMany({ where: { condominioId, reservaId: id }, orderBy: { createdAt: 'asc' } }),
      ]);
      const ids = [r.decididoPor, r.creadoPor, ...eventos.map((e) => e.actorId), ...novedades.map((n) => n.creadoPor), ...r.pagos.map((p) => p.validadoPor)].filter((x): x is string => !!x);
      const us = ids.length ? await tx.usuario.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, nombre: true } }) : [];
      const nombres = new Map(us.map((u) => [u.id, u.nombre]));
      const [editar, aprobar, finanzas] = await Promise.all([this.puede(tx, '01', 'editar'), this.puede(tx, '01', 'aprobar'), this.puede(tx, '02', 'aprobar')]);
      const abierta = r.estado === 'PENDIENTE' || r.estado === 'AUTORIZADA';
      const pagoExigido = r.pagos.length > 0;
      const dato = pagoExigido && r.pagos.every((p) => p.estado === 'VALIDADO');
      return {
        ...this.vistaReserva(r, nombres), solicitanteCorreo: r.solicitanteCorreo, expedienteDigitalId: r.expedienteDigitalId, zonaDetalle: this.vistaZona(r.zona),
        pagos: r.pagos.map((p) => ({ concepto: p.concepto, importe: p.importe.toString(), referencia: p.referencia, soporte: p.soporte, estado: p.estado, validadoPor: p.validadoPor ? nombres.get(p.validadoPor) ?? null : null, validadoEn: p.validadoEn })),
        pagosCompletos: !pagoExigido || dato,
        puede: { autorizar: aprobar && r.estado === 'PENDIENTE', rechazar: aprobar && r.estado === 'PENDIENTE', cancelar: editar && abierta, reprogramar: editar && abierta, confirmarReprogramacion: aprobar && r.estado === 'AUTORIZADA' && !!r.propuestaInicio, finalizar: editar && r.estado === 'AUTORIZADA' && new Date() >= r.fin, pagos: editar && abierta, validarPagos: finanzas, novedades: editar },
        eventos: eventos.map((e) => ({ id: e.id, accion: e.accion, actor: nombres.get(e.actorId) ?? null, anterior: e.anterior, nuevo: e.nuevo, motivo: e.motivo, fecha: e.createdAt })),
        novedades: novedades.map((n) => ({ id: n.id, tipo: n.tipo, descripcion: n.descripcion, autor: nombres.get(n.creadoPor) ?? null, fecha: n.createdAt })),
        notificaciones: notificaciones.map((n) => ({ id: n.id, evento: n.evento, estado: n.estado, intentos: n.intentos, detalle: n.detalle })),
      };
    });
  }

  // ───────────────────────────── Autorización (16.03) ─────────────────────────────

  async autorizar(id: string) {
    const { condominioId, usuarioId } = ctx();
    let ids: string[] = [];
    const r = await this.prisma.withTenant(condominioId, async (tx) => {
      const res = await this.cargarReserva(tx, id);
      const tr = evaluarTransicionReserva(res.estado as EstadoReserva, 'AUTORIZADA');
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      this.exigirLibre(await this.conflictos(tx, res.zonaId, res, id));
      if (res.pagos.some((p) => p.estado !== 'VALIDADO')) throw new ConflictException('Pago pendiente de validación');
      await tx.resReserva.update({ where: { id }, data: { estado: 'AUTORIZADA', decididoPor: usuarioId, motivoDecision: null } });
      await this.evento(tx, id, 'AUTORIZADA', { anterior: { estado: res.estado }, nuevo: { estado: 'AUTORIZADA', inicio: local(res.inicio), fin: local(res.fin) } });
      ids = await this.notificar(tx, res, 'AUTORIZADA');
      return { id, codigo: res.codigo, estado: 'AUTORIZADA', mensaje: 'Reserva autorizada' };
    });
    await this.despachar(ids);
    return r;
  }

  async rechazar(id: string, motivo: string) {
    const { condominioId, usuarioId } = ctx();
    let ids: string[] = [];
    const r = await this.prisma.withTenant(condominioId, async (tx) => {
      const res = await this.cargarReserva(tx, id);
      const tr = evaluarTransicionReserva(res.estado as EstadoReserva, 'RECHAZADA');
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      await tx.resReserva.update({ where: { id }, data: { estado: 'RECHAZADA', decididoPor: usuarioId, motivoDecision: motivo } });
      await this.evento(tx, id, 'RECHAZADA', { anterior: { estado: res.estado }, nuevo: { estado: 'RECHAZADA' }, motivo });
      ids = await this.notificar(tx, res, 'RECHAZADA');
      return { id, estado: 'RECHAZADA', mensaje: 'Reserva rechazada' };
    });
    await this.despachar(ids);
    return r;
  }

  async cancelar(id: string, motivo: string) {
    const { condominioId, usuarioId } = ctx();
    let ids: string[] = [];
    const r = await this.prisma.withTenant(condominioId, async (tx) => {
      const res = await this.cargarReserva(tx, id);
      const tr = evaluarTransicionReserva(res.estado as EstadoReserva, 'CANCELADA');
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      await tx.resReserva.update({ where: { id }, data: { estado: 'CANCELADA', decididoPor: usuarioId, motivoDecision: motivo, propuestaInicio: null, propuestaFin: null, propuestaMotivo: null } });
      await this.evento(tx, id, 'CANCELADA', { anterior: { estado: res.estado }, nuevo: { estado: 'CANCELADA' }, motivo });
      ids = await this.notificar(tx, res, 'CANCELADA');
      return { id, estado: 'CANCELADA', mensaje: 'Reserva cancelada' };
    });
    await this.despachar(ids);
    return r;
  }

  async finalizar(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const res = await this.cargarReserva(tx, id);
      const tr = evaluarTransicionReserva(res.estado as EstadoReserva, 'FINALIZADA', { ahora: new Date(), fin: res.fin });
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      await tx.resReserva.update({ where: { id }, data: { estado: 'FINALIZADA' } });
      await this.evento(tx, id, 'FINALIZADA', { anterior: { estado: res.estado }, nuevo: { estado: 'FINALIZADA' } });
      return { id, estado: 'FINALIZADA', mensaje: 'Reserva finalizada' };
    });
  }

  // ───────────────────────────── Reprogramación (16.05) ─────────────────────────────

  /** La reserva original sigue vigente hasta que se confirme la nueva franja (RN-05). */
  async reprogramar(id: string, dto: { fecha: string; horaInicio: string; horaFin: string; motivo: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const res = await this.cargarReserva(tx, id);
      if (res.estado !== 'PENDIENTE' && res.estado !== 'AUTORIZADA') throw new ConflictException('Solo se reprograma una reserva pendiente o autorizada.');
      const v = validarSolicitud(this.reglas(res.zona), { fecha: dto.fecha, horaInicio: dto.horaInicio, horaFin: dto.horaFin, asistentes: res.asistentes, hoy: hoyEnBogota() });
      if (!v.ok) throw new ConflictException(v.mensaje);
      const nueva = { inicio: instanteLocal(dto.fecha, dto.horaInicio), fin: instanteLocal(dto.fecha, dto.horaFin) };
      this.exigirLibre(await this.conflictos(tx, res.zonaId, nueva, id));
      await tx.resReserva.update({ where: { id }, data: { propuestaInicio: nueva.inicio, propuestaFin: nueva.fin, propuestaMotivo: dto.motivo } });
      await this.evento(tx, id, 'REPROGRAMACION_PROPUESTA', { anterior: { inicio: local(res.inicio), fin: local(res.fin) }, nuevo: { inicio: local(nueva.inicio), fin: local(nueva.fin) }, motivo: dto.motivo });
      return { id, estado: res.estado, mensaje: 'Reprogramación propuesta' };
    });
  }

  async confirmarReprogramacion(id: string) {
    const { condominioId } = ctx();
    let ids: string[] = [];
    const r = await this.prisma.withTenant(condominioId, async (tx) => {
      const res = await this.cargarReserva(tx, id);
      if (!res.propuestaInicio || !res.propuestaFin) throw new ConflictException('No hay una reprogramación propuesta.');
      const nueva = { inicio: res.propuestaInicio, fin: res.propuestaFin };
      // Si hay conflicto, la reserva original permanece intacta y la propuesta queda disponible para descartar o ajustar.
      if (res.estado === 'AUTORIZADA') this.exigirLibre(await this.conflictos(tx, res.zonaId, nueva, id));
      await tx.resReserva.update({ where: { id }, data: { inicio: nueva.inicio, fin: nueva.fin, version: { increment: 1 }, propuestaInicio: null, propuestaFin: null, propuestaMotivo: null } });
      await this.evento(tx, id, 'REPROGRAMADA', { anterior: { inicio: local(res.inicio), fin: local(res.fin), version: res.version }, nuevo: { inicio: local(nueva.inicio), fin: local(nueva.fin), version: res.version + 1 }, motivo: res.propuestaMotivo ?? undefined });
      // Una nueva franja se notifica como evento distinto por versión: el evento es único por (reserva, evento).
      ids = await this.notificar(tx, res, `REPROGRAMADA_V${res.version + 1}`);
      return { id, version: res.version + 1, mensaje: 'Reserva reprogramada' };
    });
    await this.despachar(ids);
    return r;
  }

  async descartarReprogramacion(id: string, motivo: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const res = await this.cargarReserva(tx, id);
      if (!res.propuestaInicio) throw new ConflictException('No hay una reprogramación propuesta.');
      await tx.resReserva.update({ where: { id }, data: { propuestaInicio: null, propuestaFin: null, propuestaMotivo: null } });
      await this.evento(tx, id, 'REPROGRAMACION_DESCARTADA', { motivo });
      return { id, mensaje: 'Reprogramación descartada' };
    });
  }

  // ───────────────────────────── Pagos y soportes (16.04) ─────────────────────────────

  async registrarPago(id: string, dto: { concepto: 'COBRO' | 'DEPOSITO'; referencia: string; soporte?: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const res = await this.cargarReserva(tx, id);
      if (res.estado !== 'PENDIENTE' && res.estado !== 'AUTORIZADA') throw new ConflictException('La reserva ya no admite pagos.');
      const pago = res.pagos.find((p) => p.concepto === dto.concepto);
      if (!pago) throw new NotFoundException('La zona no exige este concepto.');
      if (pago.estado === 'VALIDADO' || pago.estado === 'DEVUELTO') throw new ConflictException('El pago ya fue validado.');
      await tx.resPago.update({ where: { id: pago.id }, data: { referencia: dto.referencia, soporte: dto.soporte ?? pago.soporte, estado: 'PENDIENTE' } });
      await this.evento(tx, id, 'PAGO_REGISTRADO', { nuevo: { concepto: dto.concepto, referencia: dto.referencia } });
      return { id, concepto: dto.concepto, mensaje: 'Pago registrado' };
    });
  }

  /** Validar o devolver compete a finanzas (`aprobar` en el área 02). Una devolución sin soporte no se registra. */
  async decidirPago(id: string, dto: { concepto: 'COBRO' | 'DEPOSITO'; decision: 'VALIDADO' | 'RECHAZADO' | 'DEVUELTO'; soporte?: string; motivo?: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      if (!(await this.puede(tx, '02', 'aprobar'))) throw new ForbiddenException('No tiene permiso para validar pagos.');
      const res = await this.cargarReserva(tx, id);
      const pago = res.pagos.find((p) => p.concepto === dto.concepto);
      if (!pago) throw new NotFoundException('La zona no exige este concepto.');
      if (dto.decision === 'VALIDADO') {
        if (!pago.referencia) throw new ConflictException('Registre la referencia del pago antes de validarlo.');
        if (pago.estado === 'VALIDADO' || pago.estado === 'DEVUELTO') throw new ConflictException('El pago ya fue validado.');
      }
      if (dto.decision === 'RECHAZADO' && (!dto.motivo || dto.motivo.trim().length < 3)) throw new ConflictException('Indique el motivo');
      if (dto.decision === 'DEVUELTO') {
        if (dto.concepto !== 'DEPOSITO' || pago.estado !== 'VALIDADO') throw new ConflictException('Solo se devuelve un depósito validado.');
        if (!dto.soporte) throw new ConflictException('La devolución requiere soporte.');
        if (res.estado === 'PENDIENTE' || res.estado === 'AUTORIZADA') throw new ConflictException('Finalice o cancele la reserva antes de devolver el depósito.');
      }
      await tx.resPago.update({ where: { id: pago.id }, data: { estado: dto.decision, soporte: dto.soporte ?? pago.soporte, validadoPor: usuarioId, validadoEn: new Date() } });
      await this.evento(tx, id, `PAGO_${dto.decision}`, { anterior: { estado: pago.estado }, nuevo: { concepto: dto.concepto, estado: dto.decision }, motivo: dto.motivo });
      return { id, concepto: dto.concepto, estado: dto.decision, mensaje: dto.decision === 'VALIDADO' ? 'Pago validado' : dto.decision === 'DEVUELTO' ? 'Depósito devuelto' : 'Pago rechazado' };
    });
  }

  // ───────────────────────────── Bloqueos y novedades (16.05) ─────────────────────────────

  async crearBloqueo(dto: { zonaId: string; fecha: string; horaInicio: string; horaFin: string; motivo: string; origen: string; ordenId?: string }) {
    const { condominioId, usuarioId } = ctx();
    if (dto.horaInicio >= dto.horaFin) throw new ConflictException('Franja inválida');
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquearZona(tx, dto.zonaId);
      const franja = { inicio: instanteLocal(dto.fecha, dto.horaInicio), fin: instanteLocal(dto.fecha, dto.horaFin) };
      if (dto.ordenId && !(await tx.mantOrden.findFirst({ where: { condominioId, id: dto.ordenId }, select: { id: true } }))) throw new NotFoundException('No se encontró la orden de mantenimiento.');
      // Un bloqueo nunca desplaza una reserva autorizada: primero debe cancelarse o reprogramarse de forma explícita.
      this.exigirLibre(await this.conflictos(tx, dto.zonaId, franja));
      const b = await tx.resBloqueo.create({ data: { condominioId, zonaId: dto.zonaId, inicio: franja.inicio, fin: franja.fin, motivo: dto.motivo, origen: dto.origen, ordenId: dto.ordenId ?? null, creadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'reserva.bloqueo_creado', objetoTipo: 'res_bloqueo', objetoId: b.id, condominioId, despues: { zonaId: dto.zonaId, inicio: local(franja.inicio), fin: local(franja.fin), origen: dto.origen } });
      return { id: b.id, mensaje: 'Franja bloqueada' };
    });
  }

  async listarBloqueos(zonaId?: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.resBloqueo.findMany({ where: { condominioId, ...(zonaId ? { zonaId } : {}) }, orderBy: { inicio: 'desc' }, take: 200, include: { zona: { select: { nombre: true } } } });
      return filas.map((b) => ({ id: b.id, zona: b.zona.nombre, fecha: diaLocal(b.inicio), horaInicio: local(b.inicio).slice(11), horaFin: local(b.fin).slice(11), motivo: b.motivo, origen: b.origen, ordenId: b.ordenId, activo: b.activo }));
    });
  }

  async liberarBloqueo(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const b = await tx.resBloqueo.findFirst({ where: { condominioId, id } });
      if (!b) throw new NotFoundException('No se encontró el bloqueo.');
      if (!b.activo) throw new ConflictException('El bloqueo ya está liberado.');
      await tx.resBloqueo.update({ where: { id }, data: { activo: false, liberadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'reserva.bloqueo_liberado', objetoTipo: 'res_bloqueo', objetoId: id, condominioId });
      return { id, mensaje: 'Bloqueo liberado' };
    });
  }

  async registrarNovedad(id: string, dto: { tipo: string; descripcion: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      if (!(await tx.resReserva.findFirst({ where: { condominioId, id }, select: { id: true } }))) throw new NotFoundException('No se encontró la reserva.');
      const n = await tx.resNovedad.create({ data: { condominioId, reservaId: id, tipo: dto.tipo, descripcion: dto.descripcion, creadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'reserva.novedad_registrada', objetoTipo: 'res_reserva', objetoId: id, condominioId, despues: { tipo: dto.tipo, novedadId: n.id } });
      return { id: n.id, mensaje: 'Novedad registrada' };
    });
  }

  // ───────────────────────────── Recordatorios, tablero y reportes (16.05, 16.06) ─────────────────────────────

  /** Recordatorio único por reserva para las que inician en las próximas 24 horas. */
  async procesarRecordatorios() {
    const { condominioId } = ctx();
    const ahora = new Date();
    const ids = await this.prisma.withTenant(condominioId, async (tx) => {
      const proximas = await tx.resReserva.findMany({ where: { condominioId, estado: 'AUTORIZADA', inicio: { gt: ahora, lte: new Date(ahora.getTime() + 86_400_000) } }, select: { id: true, solicitanteCorreo: true, propietarioId: true } });
      const salida: string[] = [];
      for (const r of proximas) salida.push(...(await this.notificar(tx, r, 'RECORDATORIO')));
      return salida;
    });
    const r = await this.despachar(ids);
    return { ...r, reservas: ids.length };
  }

  async tablero(desde: string, hasta: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const zonas = await tx.resZona.findMany({ where: { condominioId }, orderBy: { nombre: 'asc' } });
      const filas = await this.consultar(tx, { desde, hasta });
      const porEstado: Record<string, number> = {};
      for (const r of filas) porEstado[r.estado] = (porEstado[r.estado] ?? 0) + 1;
      const dias = diasEntreFechas(desde, hasta) + 1;
      const porZona = zonas.map((z) => {
        const efectivas = filas.filter((r) => r.zonaId === z.id && (r.estado === 'AUTORIZADA' || r.estado === 'FINALIZADA'));
        const horas = efectivas.reduce((s, r) => s + (r.fin.getTime() - r.inicio.getTime()) / 3_600_000, 0);
        const total = filas.filter((r) => r.zonaId === z.id);
        return { zonaId: z.id, zona: z.nombre, solicitudes: total.length, reservas: efectivas.length, canceladas: total.filter((r) => r.estado === 'CANCELADA').length, horasOcupadas: Math.round(horas * 100) / 100, horasHabilitadas: horasHabilitadas(z, desde, hasta), ocupacion: ocupacionPorcentaje(horas, horasHabilitadas(z, desde, hasta)) };
      });
      const pendientes = await tx.resReserva.count({ where: { condominioId, estado: 'PENDIENTE' } });
      return { desde, hasta, dias, total: filas.length, porEstado, pendientes, canceladas: porEstado['CANCELADA'] ?? 0, porZona };
    });
  }

  async calendario(desde: string, hasta: string) {
    const lista = await this.listar({ desde, hasta });
    const porDia: Record<string, typeof lista> = {};
    for (const r of lista.filter((x) => x.estado !== 'CANCELADA' && x.estado !== 'RECHAZADA')) (porDia[r.fecha] ??= []).push(r);
    return { desde, hasta, dias: Object.entries(porDia).sort(([a], [b]) => a.localeCompare(b)).map(([fecha, reservas]) => ({ fecha, reservas })) };
  }

  async excel(f: Filtros) {
    const { condominioId } = ctx();
    const lista = await this.listar(f);
    const filas = lista.map((r) => ({ Código: r.codigo, Zona: r.zona, Fecha: r.fecha, Inicio: r.horaInicio, Fin: r.horaFin, Solicitante: r.solicitante, Asistentes: r.asistentes, Estado: r.estado, Versión: r.version }));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas), 'Reservas');
    await this.prisma.withTenant(condominioId, (tx) => this.auditoria.registrar(tx, { accion: 'reserva.exportada', objetoTipo: 'res_reserva', objetoId: condominioId, condominioId, despues: { registros: filas.length } }));
    return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
