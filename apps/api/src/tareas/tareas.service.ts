import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  alertasDebidas, calcularSemaforo, DIAS_ESCALAMIENTO_PROPUESTO, evaluarTransicionTarea, fechasSerie, UMBRAL_SEMAFORO_PROPUESTO,
  type Accion, type EstadoTarea, type TipoAlertaTarea,
} from '@zulu/shared';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Mailer } from '../auth/mailer';
import { evaluarPermiso } from '../autorizacion/evaluar-permiso';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import type { CrearSerie, CrearTarea, Filtros } from './tareas.dto';

type Tx = Prisma.TransactionClient;
type FilaTarea = Prisma.TareaGetPayload<object>;
const FINALES: EstadoTarea[] = ['FINALIZADA', 'CANCELADA'];
const fechaDb = (s: string) => new Date(`${s}T12:00:00.000Z`);
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const ETIQUETA_ALERTA: Record<string, string> = {
  ASIGNACION: 'Tarea asignada', PROXIMA: 'Tarea próxima a vencer', VENCIMIENTO: 'Tarea vence hoy', VENCIDA: 'Tarea vencida', ESCALAMIENTO: 'Escalamiento: tarea vencida de su equipo',
};

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId, roles: c.roles ?? [], membresiaIds: c.membresiaIds ?? [] };
};

@Injectable()
export class TareasService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService, private readonly mailer: Mailer) {}

  // ───────────────────────────── Utilidades ─────────────────────────────

  private async puede(tx: Tx, accion: Accion) {
    const { roles, membresiaIds } = ctx();
    const permisos = await tx.permiso.findMany({ where: { membresiaId: { in: membresiaIds }, revocadoEn: null }, select: { area: true, accion: true, efecto: true, expedienteId: true } });
    return evaluarPermiso({ roles, permisos, area: '01', accion }).permitido;
  }

  private async config(tx: Tx) {
    const { condominioId } = ctx();
    const c = await tx.tareaConfig.findUnique({ where: { condominioId } });
    return { umbralSemaforo: c?.umbralSemaforo ?? UMBRAL_SEMAFORO_PROPUESTO, diasEscalamiento: c?.diasEscalamiento ?? DIAS_ESCALAMIENTO_PROPUESTO, requiereValidacion: c?.requiereValidacion ?? false, requiereEvidencia: c?.requiereEvidencia ?? false };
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

  private vista(t: FilaTarea, hoy: string, umbral: number, nombres: Map<string, string>) {
    const venc = iso(t.vencimiento)!;
    return {
      id: t.id, codigo: t.codigo, titulo: t.titulo, categoria: t.categoria, origen: t.origen, referencia: t.referencia, prioridad: t.prioridad, estado: t.estado, avance: t.avance,
      inicio: iso(t.inicio), vencimiento: venc, vencimientoOriginal: iso(t.vencimientoOriginal), reprogramada: iso(t.vencimientoOriginal) !== venc,
      responsableId: t.responsableId, responsable: nombres.get(t.responsableId) ?? null, supervisorId: t.supervisorId, supervisor: t.supervisorId ? nombres.get(t.supervisorId) ?? null : null,
      semaforo: calcularSemaforo({ estado: t.estado, vencimiento: venc, hoy, umbral }), cerradoEn: iso(t.cerradoEn), serieId: t.serieId,
    };
  }

  /** Carga la tarea bajo bloqueo de fila y devuelve qué puede hacer quien llama. */
  private async cargar(tx: Tx, id: string) {
    const { condominioId, usuarioId } = ctx();
    const filas = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM tarea WHERE id = ${id}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
    if (!filas.length) throw new NotFoundException('No se encontró la tarea.');
    const t = await tx.tarea.findFirstOrThrow({ where: { condominioId, id } });
    const [leer, editar, aprobar] = await Promise.all([this.puede(tx, 'leer'), this.puede(tx, 'editar'), this.puede(tx, 'aprobar')]);
    const esResp = t.responsableId === usuarioId;
    const esSup = t.supervisorId === usuarioId;
    if (!leer && !esResp && !esSup) throw new NotFoundException('No se encontró la tarea.');
    return { t, leer, editar, aprobar, esResp, esSup };
  }

  private exigirAbierta(t: FilaTarea) {
    if (FINALES.includes(t.estado)) throw new ConflictException(t.estado === 'CANCELADA' ? 'La tarea está cancelada.' : 'La tarea ya está finalizada; reábrala con motivo.');
  }

  private async evento(tx: Tx, t: { id: string }, accion: string, extra: { anterior?: object; nuevo?: object; motivo?: string } = {}) {
    const { condominioId, usuarioId } = ctx();
    await tx.tareaEvento.create({ data: { condominioId, tareaId: t.id, actorId: usuarioId, accion, anterior: extra.anterior, nuevo: extra.nuevo, motivo: extra.motivo ?? null } });
    await this.auditoria.registrar(tx, { accion: `tarea.${accion.toLowerCase()}`, objetoTipo: 'tarea', objetoId: t.id, condominioId, despues: { ...extra.nuevo, motivo: extra.motivo } });
  }

  private async alertaAsignacion(tx: Tx, tareaId: string, destinatarioId: string, vencimiento: string) {
    const { condominioId } = ctx();
    await tx.tareaAlerta.createMany({ data: [{ condominioId, tareaId, destinatarioId, tipo: 'ASIGNACION', fechaPrevista: fechaDb(vencimiento) }], skipDuplicates: true });
  }

  private async crearInstancia(tx: Tx, d: {
    titulo: string; descripcion?: string | null; categoria: string; origen?: string; referencia?: string | null; prioridad: string; responsableId: string; supervisorId?: string | null;
    inicio: string; vencimiento: string; requiereEvidencia: boolean; requiereValidacion: boolean; serieId?: string; fechaSerie?: string;
  }) {
    const { condominioId, usuarioId } = ctx();
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`tarea:${condominioId}`}, 0))`;
    const max = await tx.tarea.aggregate({ where: { condominioId }, _max: { consecutivo: true } });
    const consecutivo = (max._max.consecutivo ?? 0) + 1;
    const codigo = `TAR-${String(consecutivo).padStart(4, '0')}`;
    const digital = await tx.expedienteDigital.create({ data: { condominioId, area: '01', codigo, titulo: `${codigo} · ${d.titulo.slice(0, 120)}`, asunto: d.titulo.slice(0, 2000), confidencial: false, creadoPor: usuarioId, responsableId: d.responsableId } });
    const t = await tx.tarea.create({ data: {
      condominioId, consecutivo, codigo, titulo: d.titulo, descripcion: d.descripcion ?? null, categoria: d.categoria, origen: d.origen ?? 'MANUAL', referencia: d.referencia ?? null, prioridad: d.prioridad,
      responsableId: d.responsableId, supervisorId: d.supervisorId ?? null, inicio: fechaDb(d.inicio), vencimientoOriginal: fechaDb(d.vencimiento), vencimiento: fechaDb(d.vencimiento),
      requiereEvidencia: d.requiereEvidencia, requiereValidacion: d.requiereValidacion, serieId: d.serieId ?? null, fechaSerie: d.fechaSerie ? fechaDb(d.fechaSerie) : null, expedienteDigitalId: digital.id, creadoPor: usuarioId,
    } });
    await this.evento(tx, t, 'CREADA', { nuevo: { codigo, responsableId: d.responsableId, vencimiento: d.vencimiento } });
    await this.alertaAsignacion(tx, t.id, d.responsableId, d.vencimiento);
    return t;
  }

  // ───────────────────────────── Configuración ─────────────────────────────

  async obtenerConfig() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, (tx) => this.config(tx));
  }

  async actualizarConfig(dto: { umbralSemaforo?: number; diasEscalamiento?: number; requiereValidacion?: boolean; requiereEvidencia?: boolean }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await tx.tareaConfig.upsert({ where: { condominioId }, update: { ...dto, actualizadoPor: usuarioId }, create: { condominioId, ...dto, actualizadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'tarea.config_actualizada', objetoTipo: 'tarea_config', objetoId: condominioId, condominioId, despues: dto });
      return this.config(tx);
    });
  }

  // ───────────────────────────── Tareas (12.01, 12.02) ─────────────────────────────

  async crear(dto: CrearTarea) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    try {
      const r = await this.prisma.withTenant(condominioId, async (tx) => {
        if (dto.origen && dto.origen !== 'MANUAL' && dto.referencia) {
          const previa = await tx.tarea.findFirst({ where: { condominioId, origen: dto.origen, referencia: dto.referencia } });
          if (previa) return { id: previa.id, codigo: previa.codigo, estado: previa.estado, expedienteDigitalId: previa.expedienteDigitalId, repetida: true, mensaje: 'Tarea asignada', alertas: [] as string[] };
        }
        await this.miembro(tx, dto.responsableId);
        if (dto.supervisorId) await this.miembro(tx, dto.supervisorId);
        const cfg = await this.config(tx);
        const t = await this.crearInstancia(tx, {
          ...dto, inicio: dto.inicio ?? hoy, requiereEvidencia: dto.requiereEvidencia ?? cfg.requiereEvidencia, requiereValidacion: dto.requiereValidacion ?? cfg.requiereValidacion,
        });
        const alertas = await tx.tareaAlerta.findMany({ where: { condominioId, tareaId: t.id, estado: 'PENDIENTE' }, select: { id: true } });
        return { id: t.id, codigo: t.codigo, estado: t.estado, expedienteDigitalId: t.expedienteDigitalId, repetida: false, mensaje: 'Tarea asignada', alertas: alertas.map((a) => a.id) };
      });
      if (r.alertas.length) await this.despachar(r.alertas);
      const { alertas: _a, ...salida } = r;
      void _a;
      return salida;
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('La tarea de origen ya fue registrada.');
      throw e;
    }
  }

  async listar(f: Filtros) {
    const { condominioId, usuarioId } = ctx();
    const hoy = hoyEnBogota();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const cfg = await this.config(tx);
      const filas = await this.consultar(tx, f, condominioId, usuarioId);
      const nombres = await this.nombres(tx, filas.flatMap((t) => [t.responsableId, t.supervisorId]));
      return filas.map((t) => this.vista(t, hoy, cfg.umbralSemaforo, nombres));
    });
  }

  private async consultar(tx: Tx, f: Filtros, condominioId: string, usuarioId: string) {
    const verTodas = await this.puede(tx, 'leer');
    return tx.tarea.findMany({
      where: {
        condominioId,
        ...(verTodas ? {} : { OR: [{ responsableId: usuarioId }, { supervisorId: usuarioId }] }),
        ...(f.responsableId ? { responsableId: f.responsableId } : {}), ...(f.origen ? { origen: f.origen } : {}), ...(f.estado ? { estado: f.estado } : {}),
        ...(f.desde || f.hasta ? { vencimiento: { ...(f.desde ? { gte: fechaDb(f.desde) } : {}), ...(f.hasta ? { lte: fechaDb(f.hasta) } : {}) } } : {}),
        ...(f.buscar ? { OR: [{ titulo: { contains: f.buscar, mode: 'insensitive' } }, { codigo: { contains: f.buscar, mode: 'insensitive' } }] } : {}),
      },
      orderBy: [{ vencimiento: 'asc' }, { consecutivo: 'asc' }], take: 500,
    });
  }

  async detalle(id: string) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { t, editar, aprobar, esResp, esSup } = await this.cargar(tx, id);
      const cfg = await this.config(tx);
      const [eventos, alertas, evidencias] = await Promise.all([
        tx.tareaEvento.findMany({ where: { condominioId, tareaId: id }, orderBy: { createdAt: 'asc' } }),
        tx.tareaAlerta.findMany({ where: { condominioId, tareaId: id }, orderBy: { createdAt: 'asc' } }),
        tx.documentoDigital.count({ where: { condominioId, expedienteId: t.expedienteDigitalId, versiones: { some: {} } } }),
      ]);
      const nombres = await this.nombres(tx, [t.responsableId, t.supervisorId, ...eventos.map((e) => e.actorId), ...alertas.map((a) => a.destinatarioId)]);
      return {
        ...this.vista(t, hoy, cfg.umbralSemaforo, nombres), descripcion: t.descripcion, requiereEvidencia: t.requiereEvidencia, requiereValidacion: t.requiereValidacion, evidencias, expedienteDigitalId: t.expedienteDigitalId,
        puede: {
          actualizar: (esResp || esSup || editar) && !FINALES.includes(t.estado),
          cerrar: t.requiereValidacion ? esSup || aprobar : esResp || esSup || editar || aprobar,
          reasignar: editar && !FINALES.includes(t.estado), reabrir: (editar || aprobar || esSup) && (t.estado === 'FINALIZADA' || t.estado === 'EN_REVISION'),
        },
        eventos: eventos.map((e) => ({ id: e.id, accion: e.accion, actor: nombres.get(e.actorId) ?? null, anterior: e.anterior, nuevo: e.nuevo, motivo: e.motivo, fecha: e.createdAt })),
        alertas: alertas.map((a) => ({ id: a.id, tipo: a.tipo, destinatario: nombres.get(a.destinatarioId) ?? null, estado: a.estado, intentos: a.intentos, detalle: a.detalle })),
      };
    });
  }

  async reasignar(id: string, dto: { responsableId: string; motivo: string }) {
    const { condominioId } = ctx();
    const alertas = await this.prisma.withTenant(condominioId, async (tx) => {
      const { t, editar } = await this.cargar(tx, id);
      if (!editar) throw new ForbiddenException('No tiene permiso para reasignar.');
      this.exigirAbierta(t);
      if (dto.responsableId === t.responsableId) throw new ConflictException('La tarea ya está asignada a esa persona.');
      await this.miembro(tx, dto.responsableId);
      await tx.tarea.update({ where: { id }, data: { responsableId: dto.responsableId } });
      await this.evento(tx, t, 'REASIGNADA', { anterior: { responsableId: t.responsableId }, nuevo: { responsableId: dto.responsableId }, motivo: dto.motivo });
      await this.alertaAsignacion(tx, id, dto.responsableId, iso(t.vencimiento)!);
      return (await tx.tareaAlerta.findMany({ where: { condominioId, tareaId: id, destinatarioId: dto.responsableId, tipo: 'ASIGNACION', estado: 'PENDIENTE' }, select: { id: true } })).map((a) => a.id);
    });
    if (alertas.length) await this.despachar(alertas);
    return { id, mensaje: 'Tarea reasignada' };
  }

  async reprogramar(id: string, dto: { vencimiento: string; motivo: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const { t, editar } = await this.cargar(tx, id);
      if (!editar) throw new ForbiddenException('No tiene permiso para reprogramar.');
      this.exigirAbierta(t);
      if (dto.vencimiento < iso(t.inicio)!) throw new ConflictException('Fecha límite inválida');
      await tx.tarea.update({ where: { id }, data: { vencimiento: fechaDb(dto.vencimiento) } });
      await this.evento(tx, t, 'REPROGRAMADA', { anterior: { vencimiento: iso(t.vencimiento) }, nuevo: { vencimiento: dto.vencimiento }, motivo: dto.motivo });
      return { id, vencimiento: dto.vencimiento, vencimientoOriginal: iso(t.vencimientoOriginal), mensaje: 'Tarea reprogramada' };
    });
  }

  // ───────────────────────────── Seguimiento y cierre (12.04) ─────────────────────────────

  private exigirActualizar(c: Awaited<ReturnType<TareasService['cargar']>>) {
    if (!(c.esResp || c.esSup || c.editar)) throw new ForbiddenException('No tiene permiso para actualizar esta tarea.');
    this.exigirAbierta(c.t);
  }

  async cambiarEstado(id: string, dto: { estado: 'EN_CURSO' | 'BLOQUEADA' | 'PENDIENTE'; motivo?: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      this.exigirActualizar(c);
      const tr = evaluarTransicionTarea(c.t.estado, dto.estado);
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      if (dto.estado === 'BLOQUEADA' && !dto.motivo) throw new ConflictException('Indique el motivo del bloqueo.');
      await tx.tarea.update({ where: { id }, data: { estado: dto.estado } });
      await this.evento(tx, c.t, 'ESTADO', { anterior: { estado: c.t.estado }, nuevo: { estado: dto.estado }, motivo: dto.motivo });
      return { id, estado: dto.estado };
    });
  }

  async registrarAvance(id: string, dto: { avance: number; comentario?: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      this.exigirActualizar(c);
      const estado: EstadoTarea = c.t.estado === 'PENDIENTE' && dto.avance > 0 ? 'EN_CURSO' : c.t.estado;
      await tx.tarea.update({ where: { id }, data: { avance: dto.avance, estado } });
      await this.evento(tx, c.t, 'AVANCE', { anterior: { avance: c.t.avance, estado: c.t.estado }, nuevo: { avance: dto.avance, estado }, motivo: dto.comentario });
      return { id, avance: dto.avance, estado, mensaje: 'Avance registrado' };
    });
  }

  async comentar(id: string, texto: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      await this.evento(tx, c.t, 'COMENTARIO', { motivo: texto });
      return { id, mensaje: 'Comentario registrado' };
    });
  }

  private async validarCierre(tx: Tx, t: FilaTarea) {
    const { condominioId } = ctx();
    if (t.avance < 100) throw new ConflictException('Registre un avance de 100 % antes de cerrar.');
    if (t.requiereEvidencia && !(await tx.documentoDigital.count({ where: { condominioId, expedienteId: t.expedienteDigitalId, versiones: { some: {} } } }))) throw new ConflictException('Evidencia requerida');
  }

  async enviarRevision(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      this.exigirActualizar(c);
      const tr = evaluarTransicionTarea(c.t.estado, 'EN_REVISION');
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      await this.validarCierre(tx, c.t);
      await tx.tarea.update({ where: { id }, data: { estado: 'EN_REVISION' } });
      await this.evento(tx, c.t, 'REVISION', { anterior: { estado: c.t.estado }, nuevo: { estado: 'EN_REVISION' } });
      return { id, estado: 'EN_REVISION', mensaje: 'Tarea enviada a revisión' };
    });
  }

  async cerrar(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      const permitido = c.t.requiereValidacion ? c.esSup || c.aprobar : c.esResp || c.esSup || c.editar || c.aprobar;
      if (!permitido) throw new ForbiddenException('No tiene permiso para cerrar');
      this.exigirAbierta(c.t);
      const tr = evaluarTransicionTarea(c.t.estado, 'FINALIZADA');
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      await this.validarCierre(tx, c.t);
      const hoy = hoyEnBogota();
      await tx.tarea.update({ where: { id }, data: { estado: 'FINALIZADA', cerradoEn: fechaDb(hoy) } });
      await this.evento(tx, c.t, 'CERRADA', { anterior: { estado: c.t.estado }, nuevo: { estado: 'FINALIZADA', cerradoEn: hoy, oportuna: hoy <= iso(c.t.vencimientoOriginal)! } });
      return { id, estado: 'FINALIZADA', mensaje: 'Tarea finalizada' };
    });
  }

  async reabrir(id: string, motivo: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      if (!(c.editar || c.aprobar || c.esSup)) throw new ForbiddenException('No tiene permiso para reabrir.');
      const tr = evaluarTransicionTarea(c.t.estado, 'EN_CURSO');
      if (!tr.ok || c.t.estado === 'BLOQUEADA' || c.t.estado === 'PENDIENTE') throw new ConflictException('Solo se reabre una tarea finalizada o en revisión.');
      await tx.tarea.update({ where: { id }, data: { estado: 'EN_CURSO', cerradoEn: null } });
      await this.evento(tx, c.t, 'REABIERTA', { anterior: { estado: c.t.estado }, nuevo: { estado: 'EN_CURSO' }, motivo });
      return { id, estado: 'EN_CURSO', mensaje: 'Tarea reabierta' };
    });
  }

  async cancelar(id: string, motivo: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargar(tx, id);
      if (!c.editar) throw new ForbiddenException('No tiene permiso para cancelar.');
      const tr = evaluarTransicionTarea(c.t.estado, 'CANCELADA');
      if (!tr.ok) throw new ConflictException(tr.mensaje);
      await tx.tarea.update({ where: { id }, data: { estado: 'CANCELADA' } });
      await this.evento(tx, c.t, 'CANCELADA', { anterior: { estado: c.t.estado }, nuevo: { estado: 'CANCELADA' }, motivo });
      return { id, estado: 'CANCELADA', mensaje: 'Tarea cancelada' };
    });
  }

  // ───────────────────────────── Series y calendario (12.05) ─────────────────────────────

  async crearSerie(dto: CrearSerie) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.miembro(tx, dto.responsableId);
      if (dto.supervisorId) await this.miembro(tx, dto.supervisorId);
      const s = await tx.tareaSerie.create({ data: { condominioId, titulo: dto.titulo, descripcion: dto.descripcion ?? null, categoria: dto.categoria, prioridad: dto.prioridad, frecuencia: dto.frecuencia, inicio: fechaDb(dto.inicio), fin: dto.fin ? fechaDb(dto.fin) : null, responsableId: dto.responsableId, supervisorId: dto.supervisorId ?? null, creadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'tarea.serie_creada', objetoTipo: 'tarea_serie', objetoId: s.id, condominioId, despues: { frecuencia: s.frecuencia } });
      return { id: s.id, mensaje: 'Serie registrada' };
    });
  }

  async listarSeries() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.tareaSerie.findMany({ where: { condominioId }, orderBy: { createdAt: 'desc' }, include: { _count: { select: { tareas: true } } } });
      const nombres = await this.nombres(tx, filas.map((s) => s.responsableId));
      return filas.map((s) => ({ id: s.id, titulo: s.titulo, frecuencia: s.frecuencia, inicio: iso(s.inicio), fin: iso(s.fin), activa: s.activa, responsable: nombres.get(s.responsableId) ?? null, instancias: s._count.tareas }));
    });
  }

  async generarSerie(id: string, hasta?: string) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    const limite = hasta ?? new Date(Date.parse(`${hoy}T00:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10);
    const alertas: string[] = [];
    const r = await this.prisma.withTenant(condominioId, async (tx) => {
      const s = await tx.tareaSerie.findFirst({ where: { condominioId, id } });
      if (!s) throw new NotFoundException('No se encontró la serie.');
      if (!s.activa) throw new ConflictException('La serie está inactiva.');
      const cfg = await this.config(tx);
      const tope = s.fin && iso(s.fin)! < limite ? iso(s.fin)! : limite;
      let creadas = 0;
      let existentes = 0;
      for (const f of fechasSerie(iso(s.inicio)!, s.frecuencia as never, tope)) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`tarea:${condominioId}`}, 0))`;
        if (await tx.tarea.findFirst({ where: { serieId: id, fechaSerie: fechaDb(f) }, select: { id: true } })) { existentes += 1; continue; }
        const t = await this.crearInstancia(tx, { titulo: s.titulo, descripcion: s.descripcion, categoria: s.categoria, prioridad: s.prioridad, responsableId: s.responsableId, supervisorId: s.supervisorId, inicio: f, vencimiento: f, requiereEvidencia: cfg.requiereEvidencia, requiereValidacion: cfg.requiereValidacion, serieId: id, fechaSerie: f, origen: 'MANUAL' });
        creadas += 1;
        void t;
      }
      return { creadas, existentes };
    });
    void alertas;
    return { ...r, hasta: limite, mensaje: r.creadas ? 'Instancias generadas' : 'No había instancias nuevas' };
  }

  async calendario(desde: string, hasta: string) {
    const lista = await this.listar({ desde, hasta });
    const porDia: Record<string, typeof lista> = {};
    for (const t of lista) (porDia[t.vencimiento] ??= []).push(t);
    return { desde, hasta, dias: Object.entries(porDia).sort(([a], [b]) => a.localeCompare(b)).map(([fecha, tareas]) => ({ fecha, tareas })) };
  }

  // ───────────────────────────── Alertas (12.03) ─────────────────────────────

  async listarAlertas() {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const verTodas = await this.puede(tx, 'leer');
      const filas = await tx.tareaAlerta.findMany({ where: { condominioId, ...(verTodas ? {} : { destinatarioId: usuarioId }) }, orderBy: { createdAt: 'desc' }, take: 200, include: { tarea: { select: { codigo: true, titulo: true, vencimiento: true, estado: true } } } });
      const nombres = await this.nombres(tx, filas.map((a) => a.destinatarioId));
      return filas.map((a) => ({ id: a.id, tipo: a.tipo, tareaId: a.tareaId, codigo: a.tarea.codigo, titulo: a.tarea.titulo, vencimiento: iso(a.tarea.vencimiento), destinatario: nombres.get(a.destinatarioId) ?? null, estado: a.estado, intentos: a.intentos, detalle: a.detalle, enviadaEn: a.enviadaEn }));
    });
  }

  /** Crea las alertas debidas hoy (únicas por tarea, tipo y destinatario) y envía las pendientes o fallidas. */
  async procesarAlertas() {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    const preparado = await this.prisma.withTenant(condominioId, async (tx) => {
      const cfg = await this.config(tx);
      const activas = await tx.tarea.findMany({ where: { condominioId, estado: { notIn: FINALES } } });
      const filas: Prisma.TareaAlertaCreateManyInput[] = [];
      let sinDestino = 0;
      for (const t of activas) {
        for (const tipo of alertasDebidas({ estado: t.estado, vencimiento: iso(t.vencimiento)!, hoy, umbral: cfg.umbralSemaforo, diasEscalamiento: cfg.diasEscalamiento })) {
          const destinatarioId = tipo === 'ESCALAMIENTO' ? t.supervisorId : t.responsableId;
          if (!destinatarioId) { sinDestino += 1; continue; }
          filas.push({ condominioId, tareaId: t.id, destinatarioId, tipo, fechaPrevista: fechaDb(hoy) });
        }
      }
      if (filas.length) await tx.tareaAlerta.createMany({ data: filas, skipDuplicates: true });
      const pendientes = await tx.tareaAlerta.findMany({ where: { condominioId, estado: { in: ['PENDIENTE', 'FALLIDA'] }, tarea: { estado: { notIn: FINALES } } }, select: { id: true } });
      return { pendientes: pendientes.map((p) => p.id), sinDestino, debidas: filas.length };
    });
    const r = await this.despachar(preparado.pendientes);
    return { debidas: preparado.debidas, ...r, sinDestino: preparado.sinDestino };
  }

  /** Envía fuera de la transacción: un fallo queda registrado y se reintenta, nunca se oculta. */
  private async despachar(ids: string[]) {
    const { condominioId } = ctx();
    const alertas = await this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.tareaAlerta.findMany({ where: { condominioId, id: { in: ids }, estado: { in: ['PENDIENTE', 'FALLIDA'] } }, include: { tarea: true } });
      const usuarios = await tx.usuario.findMany({ where: { id: { in: [...new Set(filas.map((f) => f.destinatarioId))] } }, select: { id: true, email: true, activo: true } });
      const mapa = new Map(usuarios.map((u) => [u.id, u]));
      return filas.map((a) => ({ a, email: mapa.get(a.destinatarioId)?.activo ? mapa.get(a.destinatarioId)!.email : null }));
    });
    const resultados: { id: string; estado: 'ENVIADA' | 'FALLIDA'; detalle: string }[] = [];
    for (const { a, email } of alertas) {
      if (!email) { resultados.push({ id: a.id, estado: 'FALLIDA', detalle: 'El destinatario no tiene correo activo.' }); continue; }
      try {
        const tipo = ETIQUETA_ALERTA[a.tipo] ?? a.tipo;
        await this.mailer.enviar({ para: email, asunto: `${tipo}: ${a.tarea.codigo}`, texto: `${tipo}. ${a.tarea.codigo} · ${a.tarea.titulo}. Fecha límite: ${iso(a.tarea.vencimiento)}.` });
        resultados.push({ id: a.id, estado: 'ENVIADA', detalle: 'El servidor de correo aceptó el mensaje.' });
      } catch {
        resultados.push({ id: a.id, estado: 'FALLIDA', detalle: 'El servidor de correo no aceptó el mensaje.' });
      }
    }
    await this.prisma.withTenant(condominioId, async (tx) => {
      for (const r of resultados) {
        const a = await tx.tareaAlerta.update({ where: { id: r.id }, data: { estado: r.estado, detalle: r.detalle, intentos: { increment: 1 }, enviadaEn: r.estado === 'ENVIADA' ? new Date() : null } });
        await this.auditoria.registrar(tx, { accion: r.estado === 'ENVIADA' ? 'tarea.alerta_enviada' : 'tarea.alerta_fallida', objetoTipo: 'tarea_alerta', objetoId: a.id, condominioId, actorId: a.destinatarioId, despues: { tipo: a.tipo, intentos: a.intentos } });
      }
    });
    return { enviadas: resultados.filter((r) => r.estado === 'ENVIADA').length, fallidas: resultados.filter((r) => r.estado === 'FALLIDA').length };
  }

  // ───────────────────────────── Tablero y reportes (12.06) ─────────────────────────────

  async tablero() {
    const { condominioId, usuarioId } = ctx();
    const hoy = hoyEnBogota();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const cfg = await this.config(tx);
      const filas = await this.consultar(tx, {}, condominioId, usuarioId);
      const semaforos: Record<string, number> = { ROJO: 0, AMARILLO: 0, VERDE: 0, AZUL: 0, GRIS: 0 };
      const porEstado: Record<string, number> = {};
      for (const t of filas) {
        semaforos[calcularSemaforo({ estado: t.estado, vencimiento: iso(t.vencimiento)!, hoy, umbral: cfg.umbralSemaforo })]! += 1;
        porEstado[t.estado] = (porEstado[t.estado] ?? 0) + 1;
      }
      const finalizadas = filas.filter((t) => t.estado === 'FINALIZADA');
      const oportunas = finalizadas.filter((t) => t.cerradoEn && iso(t.cerradoEn)! <= iso(t.vencimientoOriginal)!).length;
      return {
        total: filas.length, semaforos, porEstado, mias: filas.filter((t) => t.responsableId === usuarioId && !FINALES.includes(t.estado)).length,
        cierreOportuno: finalizadas.length ? Math.round((oportunas / finalizadas.length) * 1000) / 10 : null, finalizadas: finalizadas.length, config: cfg,
      };
    });
  }

  async excel(f: Filtros) {
    const { condominioId } = ctx();
    const lista = await this.listar(f);
    const filas = lista.map((t) => ({ Código: t.codigo, Título: t.titulo, Origen: t.origen, Prioridad: t.prioridad, Estado: t.estado, Avance: t.avance, Responsable: t.responsable ?? '', Vencimiento: t.vencimiento, 'Vencimiento original': t.vencimientoOriginal ?? '', Semáforo: t.semaforo, Cierre: t.cerradoEn ?? '' }));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas), 'Tareas');
    await this.prisma.withTenant(condominioId, (tx) => this.auditoria.registrar(tx, { accion: 'tarea.exportada', objetoTipo: 'tarea', objetoId: condominioId, condominioId, despues: { registros: filas.length } }));
    return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}

export type { TipoAlertaTarea };
