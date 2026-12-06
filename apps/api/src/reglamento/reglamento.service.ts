import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  evaluarCompetencia, evaluarFirmeza, evaluarTransicionCaso, garantiasCompletas, semaforoCompromiso, terminoVencido, versionAplicable, vencimientoTermino,
  type EstadoCaso, type EstadoVersionNorma, type ResultadoRecurso, type TipoDecision,
} from '@zulu/shared';
import { randomUUID } from 'node:crypto';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import type { Filtros, RadicarCaso } from './reglamento.dto';

type Tx = Prisma.TransactionClient;
const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const fechaDb = (s: string) => new Date(`${s}T00:00:00Z`);
const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId };
};

@Injectable()
export class ReglamentoService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService) {}

  // ───────────────────────────── Utilidades ─────────────────────────────

  private async auditar(tx: Tx, accion: string, tipo: string, id: string, despues: object = {}) {
    const { condominioId } = ctx();
    await this.auditoria.registrar(tx, { accion: `reglamento.${accion}`, objetoTipo: tipo, objetoId: id, condominioId, despues });
  }

  private async actuar(tx: Tx, casoId: string, tipo: string, descripcion?: string, extra: { soporte?: string; anterior?: object; nuevo?: object } = {}) {
    const { condominioId, usuarioId } = ctx();
    await tx.regActuacion.create({ data: { condominioId, casoId, tipo, actorId: usuarioId, descripcion: descripcion ?? null, soporte: extra.soporte ?? null, anterior: extra.anterior, nuevo: extra.nuevo } });
  }

  /** Bloquea el caso (FOR UPDATE) y lo devuelve; toda mutación pasa por aquí. */
  private async cargarCaso(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const f = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM reg_caso WHERE id = ${id}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
    if (!f.length) throw new NotFoundException('No se encontró el caso.');
    return tx.regCaso.findFirstOrThrow({ where: { condominioId, id } });
  }

  private mover(caso: { estado: string }, hacia: EstadoCaso) {
    const t = evaluarTransicionCaso(caso.estado as EstadoCaso, hacia);
    if (!t.ok) throw new ConflictException(t.mensaje);
  }

  private async estado(tx: Tx, id: string, estado: EstadoCaso, extra: Prisma.RegCasoUpdateInput = {}) {
    await tx.regCaso.update({ where: { id }, data: { estado, ...extra } });
  }

  // ───────────────────────────── Normativa (17.01) ─────────────────────────────

  async crearNorma(dto: { tipo: string; titulo: string }) {
    const { condominioId, usuarioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const n = await tx.regNorma.create({ data: { condominioId, tipo: dto.tipo, titulo: dto.titulo, creadoPor: usuarioId } });
        const v = await tx.regNormaVersion.create({ data: { condominioId, normaId: n.id, numero: 1, creadoPor: usuarioId } });
        await this.auditar(tx, 'norma_creada', 'reg_norma', n.id, { titulo: n.titulo, tipo: n.tipo });
        return { id: n.id, versionId: v.id, mensaje: 'Norma registrada en borrador' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe una norma con ese título.');
      throw e;
    }
  }

  async nuevaVersion(normaId: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const n = await tx.regNorma.findFirst({ where: { condominioId, id: normaId }, include: { versiones: true } });
      if (!n) throw new NotFoundException('No se encontró la norma.');
      if (n.versiones.some((v) => v.estado === 'BORRADOR')) throw new ConflictException('Ya existe una versión en borrador.');
      const numero = Math.max(...n.versiones.map((v) => v.numero)) + 1;
      const v = await tx.regNormaVersion.create({ data: { condominioId, normaId, numero, creadoPor: usuarioId } });
      await this.auditar(tx, 'version_creada', 'reg_norma_version', v.id, { numero });
      return { id: v.id, numero, mensaje: 'Versión en borrador creada' };
    });
  }

  private async cargarVersion(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const f = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM reg_norma_version WHERE id = ${id}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
    if (!f.length) throw new NotFoundException('No se encontró la versión.');
    return tx.regNormaVersion.findFirstOrThrow({ where: { condominioId, id } });
  }

  async agregarArticulo(versionId: string, dto: { numero: string; titulo?: string; texto: string }) {
    const { condominioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const v = await this.cargarVersion(tx, versionId);
        if (v.estado !== 'BORRADOR') throw new ConflictException('La versión ya no es un borrador.');
        const a = await tx.regArticulo.create({ data: { condominioId, versionId, numero: dto.numero, titulo: dto.titulo ?? null, texto: dto.texto } });
        await this.auditar(tx, 'articulo_agregado', 'reg_articulo', a.id, { numero: a.numero });
        return { id: a.id, mensaje: 'Artículo agregado' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe un artículo con ese número en la versión.');
      throw e;
    }
  }

  async aprobarVersion(versionId: string, dto: { actoAprobacion: string; fechaAprobacion: string; vigenciaDesde: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await this.cargarVersion(tx, versionId);
      if (v.estado !== 'BORRADOR') throw new ConflictException('Solo se aprueba una versión en borrador.');
      if (!(await tx.regArticulo.count({ where: { condominioId, versionId } }))) throw new ConflictException('La versión no tiene artículos.');
      await tx.regNormaVersion.update({ where: { id: versionId }, data: { estado: 'APROBADA', actoAprobacion: dto.actoAprobacion, fechaAprobacion: fechaDb(dto.fechaAprobacion), vigenciaDesde: fechaDb(dto.vigenciaDesde) } });
      await this.auditar(tx, 'version_aprobada', 'reg_norma_version', versionId, { acto: dto.actoAprobacion, vigenciaDesde: dto.vigenciaDesde });
      return { id: versionId, estado: 'APROBADA', mensaje: 'Versión aprobada' };
    });
  }

  async publicarVersion(versionId: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await this.cargarVersion(tx, versionId);
      if (v.estado !== 'APROBADA' || !v.vigenciaDesde) throw new ConflictException('Solo se publica una versión aprobada.');
      const previa = await tx.regNormaVersion.findFirst({ where: { condominioId, normaId: v.normaId, estado: 'PUBLICADA' } });
      if (previa) {
        if (!previa.vigenciaDesde || v.vigenciaDesde <= previa.vigenciaDesde) throw new ConflictException('La vigencia debe iniciar después de la versión publicada.');
        const hasta = new Date(v.vigenciaDesde.getTime() - 86_400_000);
        await tx.regNormaVersion.update({ where: { id: previa.id }, data: { estado: 'SUPERADA', vigenciaHasta: hasta } });
      }
      await tx.regNormaVersion.update({ where: { id: versionId }, data: { estado: 'PUBLICADA', publicadoEn: new Date() } });
      await this.auditar(tx, 'version_publicada', 'reg_norma_version', versionId, { superada: previa?.id ?? null });
      return { id: versionId, estado: 'PUBLICADA', mensaje: 'Versión publicada' };
    });
  }

  async listarNormas() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const normas = await tx.regNorma.findMany({ where: { condominioId }, orderBy: { titulo: 'asc' }, include: { versiones: { orderBy: { numero: 'desc' }, include: { articulos: { orderBy: { numero: 'asc' } } } } } });
      return normas.map((n) => ({
        id: n.id, tipo: n.tipo, titulo: n.titulo,
        versiones: n.versiones.map((v) => ({
          id: v.id, numero: v.numero, estado: v.estado, vigenciaDesde: dia(v.vigenciaDesde), vigenciaHasta: dia(v.vigenciaHasta), actoAprobacion: v.actoAprobacion,
          articulos: v.articulos.map((a) => ({ id: a.id, numero: a.numero, titulo: a.titulo, texto: a.texto })),
        })),
      }));
    });
  }

  /** Artículos de las versiones vigentes en la fecha de los hechos (RN-01). */
  async articulosVigentes(fechaHechos: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const versiones = await tx.regNormaVersion.findMany({ where: { condominioId, estado: { in: ['PUBLICADA', 'SUPERADA'] } }, include: { norma: true, articulos: { orderBy: { numero: 'asc' } } } });
      return versiones
        .filter((v) => v.vigenciaDesde && versionAplicable(fechaHechos, { desde: dia(v.vigenciaDesde)!, hasta: dia(v.vigenciaHasta), estado: v.estado as EstadoVersionNorma }))
        .flatMap((v) => v.articulos.map((a) => ({ id: a.id, numero: a.numero, titulo: a.titulo, norma: v.norma.titulo, version: v.numero })));
    });
  }

  // ───────────────────────────── Casos (17.02) ─────────────────────────────

  async radicar(dto: RadicarCaso) {
    const { condominioId, usuarioId } = ctx();
    const clave = dto.claveIdempotencia ?? randomUUID();
    if (dto.fechaHechos > hoyEnBogota()) throw new ConflictException('La fecha de los hechos no puede ser futura.');
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const previa = await tx.regCaso.findFirst({ where: { condominioId, claveIdempotencia: clave } });
        if (previa) return { id: previa.id, codigo: previa.codigo, repetida: true, mensaje: 'El caso ya estaba radicado' };
        const art = await tx.regArticulo.findFirst({ where: { condominioId, id: dto.articuloId }, include: { version: true } });
        const v = art?.version;
        if (!art || !v?.vigenciaDesde || !versionAplicable(dto.fechaHechos, { desde: dia(v.vigenciaDesde)!, hasta: dia(v.vigenciaHasta), estado: v.estado as EstadoVersionNorma })) {
          throw new ConflictException('Seleccione artículo y versión');
        }
        const unidad = dto.unidadId ? await tx.unidadPrivada.findFirst({ where: { condominioId, id: dto.unidadId }, select: { id: true, codigo: true } }) : null;
        if (dto.unidadId && !unidad) throw new NotFoundException('No se encontró la unidad.');
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reglamento:${condominioId}`}, 0))`;
        const max = await tx.regCaso.aggregate({ where: { condominioId }, _max: { consecutivo: true } });
        const consecutivo = (max._max.consecutivo ?? 0) + 1;
        const codigo = `REG-${String(consecutivo).padStart(4, '0')}`;
        const digital = await tx.expedienteDigital.create({ data: { condominioId, area: '04', codigo, titulo: `${codigo} · Presunto incumplimiento`, asunto: dto.hechos.slice(0, 2000), confidencial: true, creadoPor: usuarioId, unidadId: unidad?.id ?? null, villa: unidad?.codigo ?? null } });
        const c = await tx.regCaso.create({ data: {
          condominioId, consecutivo, codigo, unidadId: unidad?.id ?? null, propietarioId: dto.propietarioId ?? null, involucrados: dto.involucrados, hechos: dto.hechos, fechaHechos: fechaDb(dto.fechaHechos),
          articuloId: art.id, responsableId: dto.responsableId ?? null, pqrsCasoId: dto.pqrsCasoId ?? null, expedienteJuridicoId: dto.expedienteJuridicoId ?? null, claveIdempotencia: clave, expedienteDigitalId: digital.id, creadoPor: usuarioId,
        } });
        await this.actuar(tx, c.id, 'RADICACION', 'Presunto incumplimiento radicado; no constituye infracción probada.');
        await this.auditar(tx, 'caso_radicado', 'reg_caso', c.id, { codigo, articuloId: art.id });
        return { id: c.id, codigo, repetida: false, mensaje: 'Caso radicado' };
      });
    } catch (e) {
      if (esDuplicado(e)) {
        const previa = await this.prisma.withTenant(condominioId, (tx) => tx.regCaso.findFirst({ where: { condominioId, claveIdempotencia: clave } }));
        if (previa) return { id: previa.id, codigo: previa.codigo, repetida: true, mensaje: 'El caso ya estaba radicado' };
      }
      throw e;
    }
  }

  private vistaCaso(c: Prisma.RegCasoGetPayload<{ include: { articulo: { include: { version: { include: { norma: true } } } }; unidad: { select: { codigo: true } } } }>) {
    return {
      id: c.id, codigo: c.codigo, estado: c.estado, unidad: c.unidad?.codigo ?? null, involucrados: c.involucrados, fechaHechos: dia(c.fechaHechos),
      articulo: `${c.articulo.version.norma.titulo} · art. ${c.articulo.numero} (v${c.articulo.version.numero})`, responsableId: c.responsableId, createdAt: c.createdAt,
    };
  }

  private async consultar(tx: Tx, f: Filtros) {
    const { condominioId } = ctx();
    return tx.regCaso.findMany({
      where: { condominioId, ...(f.estado ? { estado: f.estado } : {}), ...(f.unidadId ? { unidadId: f.unidadId } : {}), ...(f.buscar ? { OR: [{ codigo: { contains: f.buscar, mode: 'insensitive' } }, { involucrados: { contains: f.buscar, mode: 'insensitive' } }] } : {}) },
      orderBy: { consecutivo: 'desc' }, include: { articulo: { include: { version: { include: { norma: true } } } }, unidad: { select: { codigo: true } } },
    });
  }

  async listar(f: Filtros) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => (await this.consultar(tx, f)).map((c) => this.vistaCaso(c)));
  }

  async detalle(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.regCaso.findFirst({
        where: { condominioId, id },
        include: { articulo: { include: { version: { include: { norma: true } } } }, unidad: { select: { codigo: true } }, actuaciones: { orderBy: { createdAt: 'asc' } }, notificaciones: { orderBy: { createdAt: 'asc' } }, revisiones: { orderBy: { createdAt: 'asc' } }, decisiones: { orderBy: { createdAt: 'asc' }, include: { recursos: { orderBy: { createdAt: 'asc' } } } }, compromisos: { orderBy: { plazo: 'asc' } } },
      });
      if (!c) throw new NotFoundException('No se encontró el caso.');
      await this.auditar(tx, 'caso_consultado', 'reg_caso', id, { codigo: c.codigo });
      const hoy = hoyEnBogota();
      const ids = [...c.actuaciones.map((a) => a.actorId), ...c.revisiones.map((r) => r.revisorId)];
      const us = ids.length ? await tx.usuario.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, nombre: true } }) : [];
      const nombres = new Map(us.map((u) => [u.id, u.nombre]));
      return {
        ...this.vistaCaso(c), hechos: c.hechos, motivoCierre: c.motivoCierre, expedienteDigitalId: c.expedienteDigitalId, pqrsCasoId: c.pqrsCasoId, expedienteJuridicoId: c.expedienteJuridicoId,
        articuloTexto: c.articulo.texto,
        actuaciones: c.actuaciones.map((a) => ({ id: a.id, tipo: a.tipo, descripcion: a.descripcion, soporte: a.soporte, actor: nombres.get(a.actorId) ?? null, createdAt: a.createdAt })),
        notificaciones: c.notificaciones.map((n) => ({ id: n.id, tipo: n.tipo, canal: n.canal, constancia: n.constancia, fechaNotificacion: dia(n.fechaNotificacion), terminoDias: n.terminoDias, vence: dia(n.vence), vencido: n.vence ? terminoVencido(dia(n.vence)!, hoy) : null })),
        revisiones: c.revisiones.map((r) => ({ id: r.id, garantias: r.garantias, resultado: r.resultado, observacion: r.observacion, revisor: nombres.get(r.revisorId) ?? null, createdAt: r.createdAt })),
        decisiones: c.decisiones.map((d) => ({ id: d.id, organo: d.organo, tipo: d.tipo, acta: d.acta, motivacion: d.motivacion, resultado: d.resultado, reincidenciaDeId: d.reincidenciaDeId, createdAt: d.createdAt, recursos: d.recursos.map((r) => ({ id: r.id, fecha: dia(r.fecha), descripcion: r.descripcion, resultado: r.resultado, motivacion: r.motivacion })) })),
        compromisos: c.compromisos.map((m) => ({ id: m.id, descripcion: m.descripcion, responsable: m.responsable, plazo: dia(m.plazo), estado: m.estado, evidencia: m.evidencia, semaforo: semaforoCompromiso({ estado: m.estado as 'PENDIENTE' | 'CUMPLIDO' | 'INCUMPLIDO', plazo: dia(m.plazo)!, hoy }) })),
      };
    });
  }

  async actuacion(casoId: string, dto: { tipo: 'NOTA' | 'DESCARGOS' | 'PRUEBA'; descripcion: string; soporte?: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargarCaso(tx, casoId);
      if (c.estado === 'CERRADO') throw new ConflictException('El caso está cerrado.');
      if (dto.tipo === 'DESCARGOS') {
        if (c.estado === 'NOTIFICADO') this.mover(c, 'EN_DESCARGOS');
        if (c.estado === 'NOTIFICADO') await this.estado(tx, casoId, 'EN_DESCARGOS');
        else if (c.estado === 'RADICADO') throw new ConflictException('Registre constancia de notificación');
      }
      await this.actuar(tx, casoId, dto.tipo, dto.descripcion, { soporte: dto.soporte });
      await this.auditar(tx, 'actuacion_registrada', 'reg_caso', casoId, { tipo: dto.tipo });
      return { mensaje: 'Actuación registrada' };
    });
  }

  async notificar(casoId: string, dto: { tipo: string; canal: string; constancia: string; fechaNotificacion: string; terminoDias?: number }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargarCaso(tx, casoId);
      if (c.estado === 'CERRADO') throw new ConflictException('El caso está cerrado.');
      if (dto.tipo === 'REQUERIMIENTO' && c.estado !== 'RADICADO' && c.estado !== 'NOTIFICADO') throw new ConflictException('El requerimiento solo se notifica al inicio del trámite.');
      if (dto.tipo === 'DECISION' && c.estado !== 'DECIDIDO') throw new ConflictException('No hay una decisión por notificar.');
      if (dto.tipo === 'RECURSO') throw new ConflictException('El recurso se registra como recurso, no como notificación.');
      if (dto.fechaNotificacion > hoyEnBogota()) throw new ConflictException('La fecha de notificación no puede ser futura.');
      const vence = dto.terminoDias === undefined ? null : vencimientoTermino(dto.fechaNotificacion, dto.terminoDias);
      const n = await tx.regNotificacion.create({ data: { condominioId, casoId, tipo: dto.tipo, canal: dto.canal, constancia: dto.constancia, fechaNotificacion: fechaDb(dto.fechaNotificacion), terminoDias: dto.terminoDias ?? null, vence: vence ? fechaDb(vence) : null, creadoPor: usuarioId } });
      if (dto.tipo === 'REQUERIMIENTO' && c.estado === 'RADICADO') await this.estado(tx, casoId, 'NOTIFICADO');
      await this.actuar(tx, casoId, `NOTIFICACION_${dto.tipo}`, `Notificación por ${dto.canal}.`, { nuevo: { vence } });
      await this.auditar(tx, 'notificacion_registrada', 'reg_notificacion', n.id, { tipo: dto.tipo, vence });
      return { id: n.id, vence, mensaje: 'Notificación registrada' };
    });
  }

  private async ultimaNotificacion(tx: Tx, casoId: string, tipo: string) {
    const { condominioId } = ctx();
    return tx.regNotificacion.findFirst({ where: { condominioId, casoId, tipo }, orderBy: { createdAt: 'desc' } });
  }

  async revisar(casoId: string, dto: { garantias: Record<string, boolean>; observacion?: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargarCaso(tx, casoId);
      if (c.estado !== 'NOTIFICADO' && c.estado !== 'EN_DESCARGOS' && c.estado !== 'EN_REVISION') throw new ConflictException('El caso no está en etapa de revisión.');
      const resultado = garantiasCompletas(dto.garantias) ? 'APROBADA' : 'OBSERVADA';
      if (resultado === 'OBSERVADA' && !dto.observacion) throw new ConflictException('Indique la observación de la revisión.');
      await tx.regRevision.create({ data: { condominioId, casoId, revisorId: usuarioId, garantias: dto.garantias, resultado, observacion: dto.observacion ?? null } });
      if (c.estado !== 'EN_REVISION') await this.estado(tx, casoId, 'EN_REVISION');
      await this.actuar(tx, casoId, 'REVISION_GARANTIAS', `Revisión de garantías: ${resultado}.`);
      await this.auditar(tx, 'garantias_revisadas', 'reg_caso', casoId, { resultado });
      return { resultado, mensaje: resultado === 'APROBADA' ? 'Garantías aprobadas' : 'Garantías observadas' };
    });
  }

  async decidir(casoId: string, dto: { organo: string; tipo: string; acta: string; motivacion: string; resultado: string; reincidenciaDeId?: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargarCaso(tx, casoId);
      if (c.estado === 'CERRADO') throw new ConflictException('El caso está cerrado.');
      const comp = evaluarCompetencia(dto.tipo as TipoDecision, dto.organo as never);
      if (!comp.ok) throw new ConflictException(comp.mensaje);
      if (dto.tipo !== 'ARCHIVO') {
        const req = await this.ultimaNotificacion(tx, casoId, 'REQUERIMIENTO');
        if (!req || !req.constancia) throw new ConflictException('Registre constancia de notificación');
        const descargos = await tx.regActuacion.count({ where: { condominioId, casoId, tipo: 'DESCARGOS' } });
        const vencido = req.vence ? terminoVencido(dia(req.vence)!, hoyEnBogota()) : false;
        const rev = await tx.regRevision.findFirst({ where: { condominioId, casoId }, orderBy: { createdAt: 'desc' } });
        if ((!descargos && !vencido) || rev?.resultado !== 'APROBADA' || c.estado !== 'EN_REVISION') throw new ConflictException('Falta revisión del debido proceso');
      }
      if (dto.reincidenciaDeId) {
        const prev = await tx.regCaso.findFirst({ where: { condominioId, id: dto.reincidenciaDeId }, include: { articulo: { include: { version: true } } } });
        const act = await tx.regArticulo.findFirstOrThrow({ where: { condominioId, id: c.articuloId }, include: { version: true } });
        if (!prev || prev.estado !== 'FIRME' && prev.estado !== 'CERRADO') throw new ConflictException('El caso anterior debe estar en firme.');
        if (!c.unidadId || prev.unidadId !== c.unidadId || prev.articulo.numero !== act.numero || prev.articulo.version.normaId !== act.version.normaId) throw new ConflictException('La reincidencia exige la misma unidad y el mismo artículo.');
      }
      const d = await tx.regDecision.create({ data: { condominioId, casoId, organo: dto.organo, tipo: dto.tipo, acta: dto.acta, motivacion: dto.motivacion, resultado: dto.resultado, reincidenciaDeId: dto.reincidenciaDeId ?? null, decididoPor: usuarioId } });
      if (dto.tipo === 'ARCHIVO') {
        await this.estado(tx, casoId, 'CERRADO', { motivoCierre: `Archivo motivado: ${dto.motivacion}`.slice(0, 1000) });
      } else {
        this.mover(c, 'DECIDIDO');
        await this.estado(tx, casoId, 'DECIDIDO');
      }
      await this.actuar(tx, casoId, 'DECISION', `${dto.tipo} por ${dto.organo}.`, { soporte: dto.acta });
      await this.auditar(tx, 'decision_registrada', 'reg_decision', d.id, { tipo: dto.tipo, organo: dto.organo, casoId });
      return { id: d.id, mensaje: 'Decisión registrada' };
    });
  }

  private async decisionVigente(tx: Tx, casoId: string) {
    const { condominioId } = ctx();
    return tx.regDecision.findFirst({ where: { condominioId, casoId }, orderBy: { createdAt: 'desc' }, include: { recursos: { orderBy: { createdAt: 'asc' } } } });
  }

  async recurso(casoId: string, dto: { fecha: string; descripcion: string; soporte?: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargarCaso(tx, casoId);
      if (c.estado !== 'DECIDIDO') throw new ConflictException('El caso no tiene una decisión recurrible.');
      const d = await this.decisionVigente(tx, casoId);
      if (!d) throw new ConflictException('El caso no tiene decisión.');
      if (d.recursos.some((r) => !r.resultado)) throw new ConflictException('Ya hay un recurso pendiente.');
      const notif = await this.ultimaNotificacion(tx, casoId, 'DECISION');
      if (!notif) throw new ConflictException('Registre constancia de notificación');
      if (notif.vence && dto.fecha > dia(notif.vence)!) throw new ConflictException('El término para recurrir venció.');
      const r = await tx.regRecurso.create({ data: { condominioId, decisionId: d.id, fecha: fechaDb(dto.fecha), descripcion: dto.descripcion, soporte: dto.soporte ?? null, creadoPor: usuarioId } });
      this.mover(c, 'EN_RECURSO');
      await this.estado(tx, casoId, 'EN_RECURSO');
      await this.actuar(tx, casoId, 'RECURSO', 'Recurso presentado.', { soporte: dto.soporte });
      await this.auditar(tx, 'recurso_presentado', 'reg_recurso', r.id, { casoId });
      return { id: r.id, mensaje: 'Recurso registrado' };
    });
  }

  async resolverRecurso(recursoId: string, dto: { resultado: ResultadoRecurso; motivacion: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const r = await tx.regRecurso.findFirst({ where: { condominioId, id: recursoId }, include: { decision: true } });
      if (!r) throw new NotFoundException('No se encontró el recurso.');
      const c = await this.cargarCaso(tx, r.decision.casoId);
      const cur = await tx.regRecurso.findFirstOrThrow({ where: { condominioId, id: recursoId } });
      if (cur.resultado) throw new ConflictException('El recurso ya fue resuelto.');
      if (c.estado !== 'EN_RECURSO') throw new ConflictException('El caso no está en recurso.');
      await tx.regRecurso.update({ where: { id: recursoId }, data: { resultado: dto.resultado, motivacion: dto.motivacion, resueltoPor: usuarioId, resueltoEn: new Date() } });
      if (dto.resultado === 'REVOCADA') {
        await this.estado(tx, c.id, 'CERRADO', { motivoCierre: 'Decisión revocada en recurso.' });
      } else {
        await this.estado(tx, c.id, 'DECIDIDO');
      }
      await this.actuar(tx, c.id, 'RECURSO_RESUELTO', `Recurso ${dto.resultado}.`);
      await this.auditar(tx, 'recurso_resuelto', 'reg_recurso', recursoId, { resultado: dto.resultado });
      return { mensaje: 'Recurso resuelto' };
    });
  }

  async declararFirmeza(casoId: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargarCaso(tx, casoId);
      if (c.estado !== 'DECIDIDO' && c.estado !== 'EN_RECURSO') throw new ConflictException('El caso no tiene decisión por declarar en firme.');
      const d = await this.decisionVigente(tx, casoId);
      const notif = await this.ultimaNotificacion(tx, casoId, 'DECISION');
      const ultimo = d?.recursos.at(-1) ?? null;
      const f = evaluarFirmeza({ decisionNotificada: Boolean(notif), venceRecurso: dia(notif?.vence ?? null), recursoPendiente: Boolean(ultimo && !ultimo.resultado), ultimoRecurso: (ultimo?.resultado ?? null) as ResultadoRecurso | null, hoy: hoyEnBogota() });
      if (!f.ok) throw new ConflictException(f.mensaje);
      this.mover(c, 'FIRME');
      await this.estado(tx, casoId, 'FIRME');
      await this.actuar(tx, casoId, 'FIRMEZA', 'Decisión en firme.');
      await this.auditar(tx, 'firmeza_declarada', 'reg_caso', casoId);
      return { estado: 'FIRME', mensaje: 'Decisión en firme' };
    });
  }

  async compromiso(casoId: string, dto: { descripcion: string; responsable: string; plazo: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargarCaso(tx, casoId);
      if (c.estado === 'CERRADO') throw new ConflictException('El caso está cerrado.');
      const d = await this.decisionVigente(tx, casoId);
      if (d?.tipo === 'SANCION' && c.estado !== 'FIRME') throw new ConflictException('Decisión pendiente de firmeza');
      const m = await tx.regCompromiso.create({ data: { condominioId, casoId, descripcion: dto.descripcion, responsable: dto.responsable, plazo: fechaDb(dto.plazo), creadoPor: usuarioId } });
      await this.actuar(tx, casoId, 'COMPROMISO', dto.descripcion);
      await this.auditar(tx, 'compromiso_creado', 'reg_compromiso', m.id, { casoId });
      return { id: m.id, mensaje: 'Compromiso registrado' };
    });
  }

  async verificarCompromiso(id: string, dto: { estado: 'CUMPLIDO' | 'INCUMPLIDO'; evidencia: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const m = await tx.regCompromiso.findFirst({ where: { condominioId, id } });
      if (!m) throw new NotFoundException('No se encontró el compromiso.');
      await this.cargarCaso(tx, m.casoId);
      const f = await tx.$queryRaw<{ estado: string }[]>`SELECT estado FROM reg_compromiso WHERE id = ${id}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
      if (f[0]?.estado !== 'PENDIENTE') throw new ConflictException('El compromiso ya fue verificado.');
      await tx.regCompromiso.update({ where: { id }, data: { estado: dto.estado, evidencia: dto.evidencia, verificadoPor: usuarioId, verificadoEn: new Date() } });
      await this.actuar(tx, m.casoId, 'COMPROMISO_VERIFICADO', `Compromiso ${dto.estado}.`);
      await this.auditar(tx, 'compromiso_verificado', 'reg_compromiso', id, { estado: dto.estado });
      return { mensaje: 'Compromiso verificado' };
    });
  }

  async cerrar(casoId: string, dto: { motivoCierre: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.cargarCaso(tx, casoId);
      this.mover(c, 'CERRADO');
      const pendientes = await tx.regCompromiso.count({ where: { condominioId, casoId, estado: 'PENDIENTE' } });
      if (pendientes) throw new ConflictException('Hay compromisos pendientes.');
      await this.estado(tx, casoId, 'CERRADO', { motivoCierre: dto.motivoCierre });
      await this.actuar(tx, casoId, 'CIERRE', dto.motivoCierre);
      await this.auditar(tx, 'caso_cerrado', 'reg_caso', casoId, { estadoAnterior: c.estado });
      return { estado: 'CERRADO', mensaje: 'Caso cerrado' };
    });
  }

  // ───────────────────────────── Indicadores y Excel ─────────────────────────────

  async tablero() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const hoy = hoyEnBogota();
      const [casos, notifs, compromisos] = await Promise.all([
        tx.regCaso.groupBy({ by: ['estado'], where: { condominioId }, _count: { _all: true } }),
        tx.regNotificacion.findMany({ where: { condominioId, vence: { not: null } }, select: { vence: true, casoId: true, caso: { select: { estado: true } } } }),
        tx.regCompromiso.findMany({ where: { condominioId, estado: 'PENDIENTE' }, select: { plazo: true } }),
      ]);
      const porEstado = Object.fromEntries(casos.map((c) => [c.estado, c._count._all]));
      return {
        total: casos.reduce((s, c) => s + c._count._all, 0), porEstado,
        terminosVencidos: notifs.filter((n) => n.caso.estado !== 'CERRADO' && n.caso.estado !== 'FIRME' && terminoVencido(dia(n.vence)!, hoy)).length,
        compromisosVencidos: compromisos.filter((m) => dia(m.plazo)! < hoy).length,
      };
    });
  }

  async excel(f: Filtros) {
    const { condominioId } = ctx();
    const lista = await this.listar(f);
    const filas = lista.map((c) => ({ Código: c.codigo, Estado: c.estado, Unidad: c.unidad ?? '', Involucrados: c.involucrados, 'Fecha de los hechos': c.fechaHechos, Artículo: c.articulo }));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas), 'Casos');
    await this.prisma.withTenant(condominioId, (tx) => this.auditar(tx, 'exportado', 'reg_caso', condominioId, { registros: filas.length }));
    return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
