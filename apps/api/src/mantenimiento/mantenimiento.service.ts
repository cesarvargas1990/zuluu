import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  alertasOrden, CATEGORIA_EVIDENCIA, checklistCompleto, evaluarTransicionOrden, evidenciasFaltantes, fechasSerie, semaforoOrden, UMBRAL_SEMAFORO_ORDEN,
  type Accion, type EstadoOrden, type FaseEvidencia, type ItemChecklist,
} from '@zulu/shared';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Mailer } from '../auth/mailer';
import { evaluarPermiso } from '../autorizacion/evaluar-permiso';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota, parsearValor } from '../recaudos/recaudos.reglas';
import type { CrearActivo, CrearOrden, CrearPlan, Filtros } from './mantenimiento.dto';

type Tx = Prisma.TransactionClient;
type FilaOrden = Prisma.MantOrdenGetPayload<object>;
const FINALES: EstadoOrden[] = ['CERRADA', 'CANCELADA'];
const fechaDb = (s: string) => new Date(`${s}T12:00:00.000Z`);
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const ETIQUETA_ALERTA: Record<string, string> = {
  ASIGNACION: 'Orden de mantenimiento asignada', PROXIMA: 'Orden de mantenimiento próxima a vencer', VENCIMIENTO: 'Orden de mantenimiento vence hoy',
  VENCIDA: 'Orden de mantenimiento vencida', ESCALAMIENTO: 'Escalamiento: orden vencida de su equipo',
};
const items = (j: Prisma.JsonValue): ItemChecklist[] => (Array.isArray(j) ? (j as unknown as ItemChecklist[]) : []);

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId, roles: c.roles ?? [], membresiaIds: c.membresiaIds ?? [] };
};

@Injectable()
export class MantenimientoService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService, private readonly mailer: Mailer) {}

  // ───────────────────────────── Utilidades ─────────────────────────────

  private async puede(tx: Tx, accion: Accion) {
    const { roles, membresiaIds } = ctx();
    const permisos = await tx.permiso.findMany({ where: { membresiaId: { in: membresiaIds }, revocadoEn: null }, select: { area: true, accion: true, efecto: true, expedienteId: true } });
    return evaluarPermiso({ roles, permisos, area: '05', accion }).permitido;
  }

  private async miembro(tx: Tx, usuarioId: string) {
    const { condominioId } = ctx();
    const m = await tx.membresia.findFirst({ where: { condominioId, usuarioId, activo: true, usuario: { activo: true } }, select: { usuarioId: true } });
    if (!m) throw new NotFoundException('La persona no tiene membresía activa en esta copropiedad.');
  }

  private async nombres(tx: Tx, ids: (string | null | undefined)[]) {
    const lista = [...new Set(ids.filter((x): x is string => !!x))];
    const filas = lista.length ? await tx.usuario.findMany({ where: { id: { in: lista } }, select: { id: true, nombre: true } }) : [];
    return new Map(filas.map((u) => [u.id, u.nombre]));
  }

  private vista(o: FilaOrden & { activoRef?: { codigo: string; nombre: string } }, hoy: string, nombres: Map<string, string>) {
    const plazo = iso(o.plazo)!;
    return {
      id: o.id, codigo: o.codigo, titulo: o.titulo, tipo: o.tipo, prioridad: o.prioridad, estado: o.estado, avance: o.avance,
      activoId: o.activoId, activo: o.activoRef ? `${o.activoRef.codigo} · ${o.activoRef.nombre}` : null, planId: o.planId,
      inicio: iso(o.inicio), plazo, plazoOriginal: iso(o.plazoOriginal), reprogramada: iso(o.plazoOriginal) !== plazo,
      responsableId: o.responsableId, responsable: nombres.get(o.responsableId) ?? null, supervisorId: o.supervisorId, supervisor: o.supervisorId ? nombres.get(o.supervisorId) ?? null : null,
      costoEstimado: o.costoEstimado.toString(), semaforo: semaforoOrden({ estado: o.estado, plazo, hoy }), cerradoEn: iso(o.cerradoEn),
    };
  }

  /** Carga la orden bajo bloqueo de fila y devuelve qué puede hacer quien llama. */
  private async cargar(tx: Tx, id: string) {
    const { condominioId, usuarioId } = ctx();
    const filas = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM mant_orden WHERE id = ${id}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
    if (!filas.length) throw new NotFoundException('No se encontró la orden.');
    const o = await tx.mantOrden.findFirstOrThrow({ where: { condominioId, id } });
    const [leer, editar, aprobar] = await Promise.all([this.puede(tx, 'leer'), this.puede(tx, 'editar'), this.puede(tx, 'aprobar')]);
    const esResp = o.responsableId === usuarioId;
    const esSup = o.supervisorId === usuarioId;
    if (!leer && !esResp && !esSup) throw new NotFoundException('No se encontró la orden.');
    return { o, leer, editar, aprobar, esResp, esSup };
  }

  private exigirAbierta(o: FilaOrden) {
    if (FINALES.includes(o.estado)) throw new ConflictException(o.estado === 'CANCELADA' ? 'La orden está cancelada.' : 'La orden ya está cerrada.');
  }

  private exigirActualizar(c: Awaited<ReturnType<MantenimientoService['cargar']>>) {
    if (!(c.esResp || c.esSup || c.editar)) throw new ForbiddenException('No tiene permiso para actualizar esta orden.');
    this.exigirAbierta(c.o);
  }

  private async evento(tx: Tx, o: { id: string }, accion: string, extra: { anterior?: object; nuevo?: object; motivo?: string } = {}) {
    const { condominioId, usuarioId } = ctx();
    await tx.mantEvento.create({ data: { condominioId, ordenId: o.id, actorId: usuarioId, accion, anterior: extra.anterior, nuevo: extra.nuevo, motivo: extra.motivo ?? null } });
    await this.auditoria.registrar(tx, { accion: `mantenimiento.${accion.toLowerCase()}`, objetoTipo: 'mant_orden', objetoId: o.id, condominioId, despues: { ...extra.nuevo, motivo: extra.motivo } });
  }

  private async evidenciasPresentes(tx: Tx, expedienteId: string): Promise<FaseEvidencia[]> {
    const { condominioId } = ctx();
    const docs = await tx.documentoDigital.findMany({ where: { condominioId, expedienteId, versiones: { some: {} } }, select: { categoria: true } });
    const cats = new Set(docs.map((d) => d.categoria));
    return (Object.entries(CATEGORIA_EVIDENCIA) as [FaseEvidencia, string][]).filter(([, c]) => cats.has(c)).map(([f]) => f);
  }

  private async crearOrdenInterna(tx: Tx, d: {
    activoId: string; planId?: string; fechaPlan?: string; tipo: string; prioridad: string; titulo: string; alcance?: string | null; responsableId: string; supervisorId?: string | null;
    proveedorId?: string | null; contratoId?: string | null; inicio: string; plazo: string; costoEstimado?: Prisma.Decimal; checklist: string[];
  }) {
    const { condominioId, usuarioId } = ctx();
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`mant:${condominioId}`}, 0))`;
    const max = await tx.mantOrden.aggregate({ where: { condominioId }, _max: { consecutivo: true } });
    const consecutivo = (max._max.consecutivo ?? 0) + 1;
    const codigo = `OT-${String(consecutivo).padStart(4, '0')}`;
    const digital = await tx.expedienteDigital.create({ data: { condominioId, area: '05', codigo, titulo: `${codigo} · ${d.titulo.slice(0, 120)}`, asunto: d.titulo.slice(0, 2000), confidencial: false, creadoPor: usuarioId, responsableId: d.responsableId } });
    const o = await tx.mantOrden.create({ data: {
      condominioId, consecutivo, codigo, activoId: d.activoId, planId: d.planId ?? null, fechaPlan: d.fechaPlan ? fechaDb(d.fechaPlan) : null, tipo: d.tipo, prioridad: d.prioridad,
      titulo: d.titulo, alcance: d.alcance ?? null, responsableId: d.responsableId, supervisorId: d.supervisorId ?? null, proveedorId: d.proveedorId ?? null, contratoId: d.contratoId ?? null,
      inicio: fechaDb(d.inicio), plazoOriginal: fechaDb(d.plazo), plazo: fechaDb(d.plazo), costoEstimado: d.costoEstimado ?? new Prisma.Decimal(0),
      checklist: d.checklist.map((item) => ({ item, hecho: false })), expedienteDigitalId: digital.id, creadoPor: usuarioId,
    } });
    await this.evento(tx, o, 'CREADA', { nuevo: { codigo, responsableId: d.responsableId, plazo: d.plazo, tipo: d.tipo } });
    await tx.mantAlerta.createMany({ data: [{ condominioId, ordenId: o.id, destinatarioId: d.responsableId, tipo: 'ASIGNACION', fechaPrevista: fechaDb(d.plazo) }], skipDuplicates: true });
    return o;
  }

  // ───────────────────────────── Activos (14.01) ─────────────────────────────

  async crearActivo(dto: CrearActivo) {
    const { condominioId, usuarioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const a = await tx.mantActivo.create({ data: { condominioId, codigo: dto.codigo.toUpperCase(), nombre: dto.nombre, categoria: dto.categoria, ubicacion: dto.ubicacion ?? null, creadoPor: usuarioId } });
        await this.auditoria.registrar(tx, { accion: 'mantenimiento.activo_creado', objetoTipo: 'mant_activo', objetoId: a.id, condominioId, despues: { codigo: a.codigo } });
        return { id: a.id, codigo: a.codigo, mensaje: 'Activo registrado' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe un activo con ese código.');
      throw e;
    }
  }

  async listarActivos() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.mantActivo.findMany({ where: { condominioId }, orderBy: { codigo: 'asc' }, include: { _count: { select: { ordenes: true } } } });
      return filas.map((a) => ({ id: a.id, codigo: a.codigo, nombre: a.nombre, categoria: a.categoria, ubicacion: a.ubicacion, activo: a.activo, ordenes: a._count.ordenes }));
    });
  }

  /** Historial de intervenciones de un activo (14.07). */
  async historialActivo(activoId: string) {
    const { condominioId, usuarioId } = ctx();
    const hoy = hoyEnBogota();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const a = await tx.mantActivo.findFirst({ where: { condominioId, id: activoId } });
      if (!a) throw new NotFoundException('No se encontró el activo.');
      const verTodas = await this.puede(tx, 'leer');
      const filas = await tx.mantOrden.findMany({
        where: { condominioId, activoId, ...(verTodas ? {} : { OR: [{ responsableId: usuarioId }, { supervisorId: usuarioId }] }) },
        orderBy: { plazo: 'desc' }, include: { activoRef: { select: { codigo: true, nombre: true } }, costos: { select: { importe: true } } },
      });
      const nombres = await this.nombres(tx, filas.flatMap((o) => [o.responsableId, o.supervisorId]));
      return {
        activo: { id: a.id, codigo: a.codigo, nombre: a.nombre, categoria: a.categoria, ubicacion: a.ubicacion },
        ordenes: filas.map((o) => ({ ...this.vista(o, hoy, nombres), costoReal: o.costos.reduce((s, c) => s.add(c.importe), new Prisma.Decimal(0)).toString() })),
      };
    });
  }

  // ───────────────────────────── Planes (14.02) ─────────────────────────────

  async crearPlan(dto: CrearPlan) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      if (!(await tx.mantActivo.findFirst({ where: { condominioId, id: dto.activoId, activo: true }, select: { id: true } }))) throw new NotFoundException('No se encontró el activo.');
      await this.miembro(tx, dto.responsableId);
      if (dto.supervisorId) await this.miembro(tx, dto.supervisorId);
      const p = await tx.mantPlan.create({ data: {
        condominioId, activoId: dto.activoId, nombre: dto.nombre, actividades: dto.actividades ?? null, frecuencia: dto.frecuencia, checklist: dto.checklist, prioridad: dto.prioridad,
        inicio: fechaDb(dto.inicio), fin: dto.fin ? fechaDb(dto.fin) : null, responsableId: dto.responsableId, supervisorId: dto.supervisorId ?? null, proveedorId: dto.proveedorId ?? null, creadoPor: usuarioId,
      } });
      await this.auditoria.registrar(tx, { accion: 'mantenimiento.plan_creado', objetoTipo: 'mant_plan', objetoId: p.id, condominioId, despues: { frecuencia: p.frecuencia } });
      return { id: p.id, mensaje: 'Plan registrado' };
    });
  }

  async listarPlanes() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.mantPlan.findMany({ where: { condominioId }, orderBy: { createdAt: 'desc' }, include: { activoRef: { select: { codigo: true, nombre: true } }, _count: { select: { ordenes: true } } } });
      const nombres = await this.nombres(tx, filas.map((p) => p.responsableId));
      return filas.map((p) => ({ id: p.id, nombre: p.nombre, activo: `${p.activoRef.codigo} · ${p.activoRef.nombre}`, frecuencia: p.frecuencia, inicio: iso(p.inicio), fin: iso(p.fin), vigente: p.activo, responsable: nombres.get(p.responsableId) ?? null, ordenes: p._count.ordenes }));
    });
  }

  /** Genera una sola orden por (plan, fecha): repetir la generación no duplica. */
  async generarPlan(id: string, hasta?: string) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    const limite = hasta ?? new Date(Date.parse(`${hoy}T00:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10);
    const r = await this.prisma.withTenant(condominioId, async (tx) => {
      const p = await tx.mantPlan.findFirst({ where: { condominioId, id } });
      if (!p) throw new NotFoundException('No se encontró el plan.');
      if (!p.activo) throw new ConflictException('El plan está inactivo.');
      const tope = p.fin && iso(p.fin)! < limite ? iso(p.fin)! : limite;
      const lista = Array.isArray(p.checklist) ? (p.checklist as unknown as string[]) : [];
      let creadas = 0;
      let existentes = 0;
      for (const f of fechasSerie(iso(p.inicio)!, p.frecuencia as never, tope)) {
        if (await tx.mantOrden.findFirst({ where: { planId: id, fechaPlan: fechaDb(f) }, select: { id: true } })) { existentes += 1; continue; }
        await this.crearOrdenInterna(tx, { activoId: p.activoId, planId: id, fechaPlan: f, tipo: 'PREVENTIVO', prioridad: p.prioridad, titulo: p.nombre, alcance: p.actividades, responsableId: p.responsableId, supervisorId: p.supervisorId, proveedorId: p.proveedorId, inicio: f, plazo: f, checklist: lista });
        creadas += 1;
      }
      return { creadas, existentes };
    });
    return { ...r, hasta: limite, mensaje: r.creadas ? 'Órdenes generadas' : 'No había órdenes nuevas' };
  }

  // ───────────────────────────── Órdenes (14.03) ─────────────────────────────

  async crear(dto: CrearOrden) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    let costo: Prisma.Decimal | undefined;
    if (dto.costoEstimado !== undefined && dto.costoEstimado !== '') {
      const v = parsearValor(dto.costoEstimado);
      if (!v) throw new ConflictException('Costo no válido');
      costo = v;
    }
    const r = await this.prisma.withTenant(condominioId, async (tx) => {
      if (!(await tx.mantActivo.findFirst({ where: { condominioId, id: dto.activoId, activo: true }, select: { id: true } }))) throw new NotFoundException('No se encontró el activo.');
      await this.miembro(tx, dto.responsableId);
      if (dto.supervisorId) await this.miembro(tx, dto.supervisorId);
      if (dto.proveedorId && !(await tx.proveedor.findFirst({ where: { condominioId, id: dto.proveedorId }, select: { id: true } }))) throw new NotFoundException('No se encontró el proveedor.');
      if (dto.contratoId && !(await tx.contrato.findFirst({ where: { condominioId, id: dto.contratoId }, select: { id: true } }))) throw new NotFoundException('No se encontró el contrato.');
      const o = await this.crearOrdenInterna(tx, { ...dto, inicio: dto.inicio ?? hoy, costoEstimado: costo });
      const alertas = await tx.mantAlerta.findMany({ where: { condominioId, ordenId: o.id, estado: 'PENDIENTE' }, select: { id: true } });
      return { id: o.id, codigo: o.codigo, estado: o.estado, expedienteDigitalId: o.expedienteDigitalId, mensaje: 'Orden creada', alertas: alertas.map((a) => a.id) };
    });
    if (r.alertas.length) await this.despachar(r.alertas);
    const { alertas: _a, ...salida } = r;
    void _a;
    return salida;
  }

  private async consultar(tx: Tx, f: Filtros, condominioId: string, usuarioId: string) {
    const verTodas = await this.puede(tx, 'leer');
    return tx.mantOrden.findMany({
      where: {
        condominioId,
        ...(verTodas ? {} : { OR: [{ responsableId: usuarioId }, { supervisorId: usuarioId }] }),
        ...(f.activoId ? { activoId: f.activoId } : {}), ...(f.responsableId ? { responsableId: f.responsableId } : {}), ...(f.tipo ? { tipo: f.tipo } : {}), ...(f.estado ? { estado: f.estado } : {}),
        ...(f.desde || f.hasta ? { plazo: { ...(f.desde ? { gte: fechaDb(f.desde) } : {}), ...(f.hasta ? { lte: fechaDb(f.hasta) } : {}) } } : {}),
        ...(f.buscar ? { AND: [{ OR: [{ titulo: { contains: f.buscar, mode: 'insensitive' } }, { codigo: { contains: f.buscar, mode: 'insensitive' } }] }] } : {}),
      },
      orderBy: [{ plazo: 'asc' }, { consecutivo: 'asc' }], take: 500, include: { activoRef: { select: { codigo: true, nombre: true } } },
    });
  }

  async listar(f: Filtros) {
    const { condominioId, usuarioId } = ctx();
    const hoy = hoyEnBogota();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await this.consultar(tx, f, condominioId, usuarioId);
      const nombres = await this.nombres(tx, filas.flatMap((o) => [o.responsableId, o.supervisorId]));
      return filas.map((o) => this.vista(o, hoy, nombres));
    });
  }

  async calendario(desde: string, hasta: string) {
    const lista = await this.listar({ desde, hasta });
    const porDia: Record<string, typeof lista> = {};
    for (const o of lista) (porDia[o.plazo] ??= []).push(o);
    return { desde, hasta, dias: Object.entries(porDia).sort(([a], [b]) => a.localeCompare(b)).map(([fecha, ordenes]) => ({ fecha, ordenes })) };
  }

  async detalle(id: string) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { o, editar, aprobar, esResp, esSup } = await this.cargar(tx, id);
      const activo = await tx.mantActivo.findFirstOrThrow({ where: { condominioId, id: o.activoId }, select: { codigo: true, nombre: true, ubicacion: true } });
      const [eventos, costos, revisiones, alertas, fases] = await Promise.all([
        tx.mantEvento.findMany({ where: { condominioId, ordenId: id }, orderBy: { createdAt: 'asc' } }),
        tx.mantCosto.findMany({ where: { condominioId, ordenId: id }, orderBy: { createdAt: 'asc' } }),
        tx.mantRevision.findMany({ where: { condominioId, ordenId: id }, orderBy: { createdAt: 'asc' } }),
        tx.mantAlerta.findMany({ where: { condominioId, ordenId: id }, orderBy: { createdAt: 'asc' } }),
        this.evidenciasPresentes(tx, o.expedienteDigitalId),
      ]);
      const nombres = await this.nombres(tx, [o.responsableId, o.supervisorId, ...eventos.map((e) => e.actorId), ...revisiones.map((r) => r.supervisorId), ...alertas.map((a) => a.destinatarioId)]);
      const costoReal = costos.reduce((s, c) => s.add(c.importe), new Prisma.Decimal(0));
      const abierta = !FINALES.includes(o.estado);
      const puedeRevisar = o.estado === 'EN_REVISION' && o.responsableId !== ctx().usuarioId && (esSup || aprobar);
      return {
        ...this.vista({ ...o, activoRef: activo }, hoy, nombres), alcance: o.alcance, diagnostico: o.diagnostico, trabajoRealizado: o.trabajoRealizado, checklist: items(o.checklist),
        proveedorId: o.proveedorId, contratoId: o.contratoId, gastoSolicitudId: o.gastoSolicitudId, excepcionCierre: o.excepcionCierre, expedienteDigitalId: o.expedienteDigitalId,
        ubicacion: activo.ubicacion, evidencias: fases, evidenciasFaltantes: evidenciasFaltantes(fases), costoReal: costoReal.toString(),
        costos: costos.map((c) => ({ id: c.id, tipo: c.tipo, descripcion: c.descripcion, importe: c.importe.toString(), fecha: c.createdAt })),
        revisiones: revisiones.map((r) => ({ id: r.id, supervisor: nombres.get(r.supervisorId) ?? null, decision: r.decision, observacion: r.observacion, fecha: r.createdAt })),
        puede: {
          actualizar: (esResp || esSup || editar) && abierta, programar: editar && abierta, revisar: puedeRevisar,
          enviarRevision: (esResp || esSup || editar) && (o.estado === 'EN_EJECUCION'), iniciar: (esResp || esSup || editar) && o.estado === 'PROGRAMADA',
        },
        eventos: eventos.map((e) => ({ id: e.id, accion: e.accion, actor: nombres.get(e.actorId) ?? null, anterior: e.anterior, nuevo: e.nuevo, motivo: e.motivo, fecha: e.createdAt })),
        alertas: alertas.map((a) => ({ id: a.id, tipo: a.tipo, destinatario: nombres.get(a.destinatarioId) ?? null, estado: a.estado, intentos: a.intentos, detalle: a.detalle })),
      };
    });
  }

  async reprogramar(id: string, dto: { plazo: string; motivo: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { o, editar } = await this.cargar(tx, id);
      if (!editar) throw new ForbiddenException('No tiene permiso para reprogramar.');
      this.exigirAbierta(o);
      if (dto.plazo < iso(o.inicio)!) throw new ConflictException('Fecha inválida');
      await tx.mantOrden.update({ where: { id }, data: { plazo: fechaDb(dto.plazo) } });
      await this.evento(tx, o, 'REPROGRAMADA', { anterior: { plazo: iso(o.plazo) }, nuevo: { plazo: dto.plazo }, motivo: dto.motivo });
      return { id, plazo: dto.plazo, plazoOriginal: iso(o.plazoOriginal), mensaje: 'Orden reprogramada' };
    });
  }

  async reasignar(id: string, dto: { responsableId: string; motivo: string }) {
    const { condominioId } = ctx();
    const alertas = await this.prisma.withTenant(condominioId, async (tx) => {
      const { o, editar } = await this.cargar(tx, id);
      if (!editar) throw new ForbiddenException('No tiene permiso para reasignar.');
      this.exigirAbierta(o);
      if (dto.responsableId === o.responsableId) throw new ConflictException('La orden ya está asignada a esa persona.');
      await this.miembro(tx, dto.responsableId);
      await tx.mantOrden.update({ where: { id }, data: { responsableId: dto.responsableId } });
      await this.evento(tx, o, 'REASIGNADA', { anterior: { responsableId: o.responsableId }, nuevo: { responsableId: dto.responsableId }, motivo: dto.motivo });
      await tx.mantAlerta.createMany({ data: [{ condominioId, ordenId: id, destinatarioId: dto.responsableId, tipo: 'ASIGNACION', fechaPrevista: o.plazo }], skipDuplicates: true });
      return (await tx.mantAlerta.findMany({ where: { condominioId, ordenId: id, destinatarioId: dto.responsableId, tipo: 'ASIGNACION', estado: 'PENDIENTE' }, select: { id: true } })).map((a) => a.id);
    });
    if (alertas.length) await this.despachar(alertas);
    return { id, mensaje: 'Orden reasignada' };
  }

  async vincularGasto(id: string, gastoSolicitudId: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { o, editar } = await this.cargar(tx, id);
      if (!editar) throw new ForbiddenException('No tiene permiso para vincular el gasto.');
      this.exigirAbierta(o);
      const g = await tx.gastoSolicitud.findFirst({ where: { condominioId, id: gastoSolicitudId }, select: { id: true, codigo: true } });
      if (!g) throw new NotFoundException('No se encontró la solicitud de gasto.');
      await tx.mantOrden.update({ where: { id }, data: { gastoSolicitudId } });
      await this.evento(tx, o, 'GASTO_VINCULADO', { anterior: { gastoSolicitudId: o.gastoSolicitudId }, nuevo: { gastoSolicitudId, codigo: g.codigo } });
      return { id, gastoSolicitudId, mensaje: 'Gasto vinculado' };
    });
  }

  // ───────────────────────────── Ejecución y cierre (14.04–14.06) ─────────────────────────────

  async iniciar(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      this.exigirActualizar(c);
      const tr = evaluarTransicionOrden(c.o.estado, 'EN_EJECUCION');
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      await tx.mantOrden.update({ where: { id }, data: { estado: 'EN_EJECUCION' } });
      await this.evento(tx, c.o, 'INICIADA', { anterior: { estado: c.o.estado }, nuevo: { estado: 'EN_EJECUCION' } });
      return { id, estado: 'EN_EJECUCION', mensaje: 'Orden en ejecución' };
    });
  }

  async registrarAvance(id: string, dto: { avance?: number; diagnostico?: string; trabajoRealizado?: string; checklist?: { item: string; hecho: boolean }[]; comentario?: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      this.exigirActualizar(c);
      if (c.o.estado === 'PROGRAMADA') throw new ConflictException('Inicie la orden antes de registrar el avance.');
      const data: Prisma.MantOrdenUpdateInput = {};
      if (dto.avance !== undefined) data.avance = dto.avance;
      if (dto.diagnostico !== undefined) data.diagnostico = dto.diagnostico;
      if (dto.trabajoRealizado !== undefined) data.trabajoRealizado = dto.trabajoRealizado;
      if (dto.checklist) data.checklist = dto.checklist;
      await tx.mantOrden.update({ where: { id }, data });
      await this.evento(tx, c.o, 'AVANCE', { anterior: { avance: c.o.avance }, nuevo: { avance: dto.avance ?? c.o.avance, checklistHecho: dto.checklist?.filter((i) => i.hecho).length }, motivo: dto.comentario });
      return { id, mensaje: 'Avance registrado' };
    });
  }

  async agregarCosto(id: string, dto: { tipo: string; descripcion: string; importe: string | number }) {
    const { condominioId, usuarioId } = ctx();
    const v = parsearValor(dto.importe);
    if (!v) throw new ConflictException('Costo no válido');
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      this.exigirActualizar(c);
      const costo = await tx.mantCosto.create({ data: { condominioId, ordenId: id, tipo: dto.tipo, descripcion: dto.descripcion, importe: v, creadoPor: usuarioId } });
      await this.evento(tx, c.o, 'COSTO', { nuevo: { tipo: dto.tipo, importe: v.toString() } });
      const suma = await tx.mantCosto.findMany({ where: { condominioId, ordenId: id }, select: { importe: true } });
      return { id: costo.id, costoReal: suma.reduce((s, x) => s.add(x.importe), new Prisma.Decimal(0)).toString(), mensaje: 'Costo registrado' };
    });
  }

  async comentar(id: string, texto: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      await this.evento(tx, c.o, 'COMENTARIO', { motivo: texto });
      return { id, mensaje: 'Comentario registrado' };
    });
  }

  async enviarRevision(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      this.exigirActualizar(c);
      const tr = evaluarTransicionOrden(c.o.estado, 'EN_REVISION');
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      if (!c.o.diagnostico?.trim() || !c.o.trabajoRealizado?.trim()) throw new ConflictException('Registre el diagnóstico y el trabajo realizado antes de enviar a revisión.');
      if (!checklistCompleto(items(c.o.checklist))) throw new ConflictException('Complete el checklist antes de enviar a revisión.');
      await tx.mantOrden.update({ where: { id }, data: { estado: 'EN_REVISION', avance: 100 } });
      await this.evento(tx, c.o, 'REVISION', { anterior: { estado: c.o.estado }, nuevo: { estado: 'EN_REVISION' } });
      return { id, estado: 'EN_REVISION', mensaje: 'Orden enviada a revisión' };
    });
  }

  /** Aprobar cierra la orden; devolver la regresa a ejecución con motivo. Nunca el responsable ejecutor. */
  async revisar(id: string, dto: { decision: 'APROBADA' | 'DEVUELTA'; observacion?: string; excepcion?: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      if (c.o.estado !== 'EN_REVISION') throw new ConflictException('La orden no está en revisión.');
      if (c.o.responsableId === usuarioId || !(c.esSup || c.aprobar)) throw new ForbiddenException('No tiene permiso para aprobar');
      if (dto.decision === 'DEVUELTA') {
        if (!dto.observacion || dto.observacion.trim().length < 3) throw new ConflictException('Indique motivo de devolución');
        await tx.mantOrden.update({ where: { id }, data: { estado: 'EN_EJECUCION' } });
        await tx.mantRevision.create({ data: { condominioId, ordenId: id, supervisorId: usuarioId, decision: 'DEVUELTA', observacion: dto.observacion } });
        await this.evento(tx, c.o, 'DEVUELTA', { anterior: { estado: 'EN_REVISION' }, nuevo: { estado: 'EN_EJECUCION' }, motivo: dto.observacion });
        return { id, estado: 'EN_EJECUCION', mensaje: 'Orden devuelta' };
      }
      const faltan = evidenciasFaltantes(await this.evidenciasPresentes(tx, c.o.expedienteDigitalId));
      if (faltan.length) {
        if (!dto.excepcion || dto.excepcion.trim().length < 3) throw new ConflictException('Evidencia requerida');
        if (!c.aprobar) throw new ForbiddenException('Solo quien tiene permiso de aprobación puede documentar una excepción.');
      }
      const hoy = hoyEnBogota();
      await tx.mantOrden.update({ where: { id }, data: { estado: 'CERRADA', cerradoEn: fechaDb(hoy), excepcionCierre: faltan.length ? dto.excepcion! : null } });
      await tx.mantRevision.create({ data: { condominioId, ordenId: id, supervisorId: usuarioId, decision: 'APROBADA', observacion: dto.observacion ?? null } });
      await this.evento(tx, c.o, 'CERRADA', { anterior: { estado: 'EN_REVISION' }, nuevo: { estado: 'CERRADA', cerradoEn: hoy, oportuna: hoy <= iso(c.o.plazoOriginal)!, excepcion: faltan.length ? faltan : undefined }, motivo: faltan.length ? dto.excepcion : undefined });
      return { id, estado: 'CERRADA', mensaje: 'Orden cerrada' };
    });
  }

  async cancelar(id: string, motivo: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      if (!c.editar) throw new ForbiddenException('No tiene permiso para cancelar.');
      const tr = evaluarTransicionOrden(c.o.estado, 'CANCELADA');
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      await tx.mantOrden.update({ where: { id }, data: { estado: 'CANCELADA' } });
      await this.evento(tx, c.o, 'CANCELADA', { anterior: { estado: c.o.estado }, nuevo: { estado: 'CANCELADA' }, motivo });
      return { id, estado: 'CANCELADA', mensaje: 'Orden cancelada' };
    });
  }

  // ───────────────────────────── Alertas ─────────────────────────────

  async listarAlertas() {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const verTodas = await this.puede(tx, 'leer');
      const filas = await tx.mantAlerta.findMany({ where: { condominioId, ...(verTodas ? {} : { destinatarioId: usuarioId }) }, orderBy: { createdAt: 'desc' }, take: 200, include: { orden: { select: { codigo: true, titulo: true, plazo: true } } } });
      const nombres = await this.nombres(tx, filas.map((a) => a.destinatarioId));
      return filas.map((a) => ({ id: a.id, tipo: a.tipo, ordenId: a.ordenId, codigo: a.orden.codigo, titulo: a.orden.titulo, plazo: iso(a.orden.plazo), destinatario: nombres.get(a.destinatarioId) ?? null, estado: a.estado, intentos: a.intentos, detalle: a.detalle }));
    });
  }

  async procesarAlertas() {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    const preparado = await this.prisma.withTenant(condominioId, async (tx) => {
      const activas = await tx.mantOrden.findMany({ where: { condominioId, estado: { notIn: FINALES } } });
      const filas: Prisma.MantAlertaCreateManyInput[] = [];
      let sinDestino = 0;
      for (const o of activas) {
        for (const tipo of alertasOrden({ estado: o.estado, plazo: iso(o.plazo)!, hoy, umbral: UMBRAL_SEMAFORO_ORDEN, diasEscalamiento: 1 })) {
          const destinatarioId = tipo === 'ESCALAMIENTO' ? o.supervisorId : o.responsableId;
          if (!destinatarioId) { sinDestino += 1; continue; }
          filas.push({ condominioId, ordenId: o.id, destinatarioId, tipo, fechaPrevista: fechaDb(hoy) });
        }
      }
      if (filas.length) await tx.mantAlerta.createMany({ data: filas, skipDuplicates: true });
      const pendientes = await tx.mantAlerta.findMany({ where: { condominioId, estado: { in: ['PENDIENTE', 'FALLIDA'] }, orden: { estado: { notIn: FINALES } } }, select: { id: true } });
      return { pendientes: pendientes.map((p) => p.id), sinDestino, debidas: filas.length };
    });
    const r = await this.despachar(preparado.pendientes);
    return { debidas: preparado.debidas, ...r, sinDestino: preparado.sinDestino };
  }

  private async despachar(ids: string[]) {
    const { condominioId } = ctx();
    const alertas = await this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.mantAlerta.findMany({ where: { condominioId, id: { in: ids }, estado: { in: ['PENDIENTE', 'FALLIDA'] } }, include: { orden: true } });
      const usuarios = await tx.usuario.findMany({ where: { id: { in: [...new Set(filas.map((f) => f.destinatarioId))] } }, select: { id: true, email: true, activo: true } });
      const mapa = new Map(usuarios.map((u) => [u.id, u]));
      return filas.map((a) => ({ a, email: mapa.get(a.destinatarioId)?.activo ? mapa.get(a.destinatarioId)!.email : null }));
    });
    const resultados: { id: string; estado: 'ENVIADA' | 'FALLIDA'; detalle: string }[] = [];
    for (const { a, email } of alertas) {
      if (!email) { resultados.push({ id: a.id, estado: 'FALLIDA', detalle: 'El destinatario no tiene correo activo.' }); continue; }
      try {
        const tipo = ETIQUETA_ALERTA[a.tipo] ?? a.tipo;
        await this.mailer.enviar({ para: email, asunto: `${tipo}: ${a.orden.codigo}`, texto: `${tipo}. ${a.orden.codigo} · ${a.orden.titulo}. Plazo: ${iso(a.orden.plazo)}.` });
        resultados.push({ id: a.id, estado: 'ENVIADA', detalle: 'El servidor de correo aceptó el mensaje.' });
      } catch {
        resultados.push({ id: a.id, estado: 'FALLIDA', detalle: 'El servidor de correo no aceptó el mensaje.' });
      }
    }
    await this.prisma.withTenant(condominioId, async (tx) => {
      for (const r of resultados) {
        const a = await tx.mantAlerta.update({ where: { id: r.id }, data: { estado: r.estado, detalle: r.detalle, intentos: { increment: 1 }, enviadaEn: r.estado === 'ENVIADA' ? new Date() : null } });
        await this.auditoria.registrar(tx, { accion: r.estado === 'ENVIADA' ? 'mantenimiento.alerta_enviada' : 'mantenimiento.alerta_fallida', objetoTipo: 'mant_alerta', objetoId: a.id, condominioId, actorId: a.destinatarioId, despues: { tipo: a.tipo, intentos: a.intentos } });
      }
    });
    return { enviadas: resultados.filter((r) => r.estado === 'ENVIADA').length, fallidas: resultados.filter((r) => r.estado === 'FALLIDA').length };
  }

  // ───────────────────────────── Tablero y reportes (14.07) ─────────────────────────────

  async tablero() {
    const { condominioId, usuarioId } = ctx();
    const hoy = hoyEnBogota();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await this.consultar(tx, {}, condominioId, usuarioId);
      const semaforos: Record<string, number> = { ROJO: 0, AMARILLO: 0, VERDE: 0, AZUL: 0, GRIS: 0 };
      const porEstado: Record<string, number> = {};
      const porTipo: Record<string, number> = {};
      for (const o of filas) {
        semaforos[semaforoOrden({ estado: o.estado, plazo: iso(o.plazo)!, hoy })]! += 1;
        porEstado[o.estado] = (porEstado[o.estado] ?? 0) + 1;
        porTipo[o.tipo] = (porTipo[o.tipo] ?? 0) + 1;
      }
      const cerradas = filas.filter((o) => o.estado === 'CERRADA');
      const oportunas = cerradas.filter((o) => o.cerradoEn && iso(o.cerradoEn)! <= iso(o.plazoOriginal)!).length;
      const costos = await tx.mantCosto.findMany({ where: { condominioId, orden: { id: { in: filas.map((o) => o.id) } } }, select: { importe: true } });
      return {
        total: filas.length, semaforos, porEstado, porTipo, mias: filas.filter((o) => o.responsableId === usuarioId && !FINALES.includes(o.estado)).length,
        cumplimiento: cerradas.length ? Math.round((oportunas / cerradas.length) * 1000) / 10 : null, cerradas: cerradas.length,
        costoReal: costos.reduce((s, c) => s.add(c.importe), new Prisma.Decimal(0)).toString(),
      };
    });
  }

  async excel(f: Filtros) {
    const { condominioId } = ctx();
    const lista = await this.listar(f);
    const filas = lista.map((o) => ({ Código: o.codigo, Título: o.titulo, Activo: o.activo ?? '', Tipo: o.tipo, Prioridad: o.prioridad, Estado: o.estado, Responsable: o.responsable ?? '', Plazo: o.plazo, 'Plazo original': o.plazoOriginal ?? '', Semáforo: o.semaforo, 'Costo estimado': o.costoEstimado, Cierre: o.cerradoEn ?? '' }));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas), 'Órdenes');
    await this.prisma.withTenant(condominioId, (tx) => this.auditoria.registrar(tx, { accion: 'mantenimiento.exportada', objetoTipo: 'mant_orden', objetoId: condominioId, condominioId, despues: { registros: filas.length } }));
    return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
