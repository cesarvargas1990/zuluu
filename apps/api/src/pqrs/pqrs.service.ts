import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  clasificarVencimientoPqrs, codigoPqrs, evaluarTransicionPqrs, sumarDiasCalendario, sumarDiasHabiles,
  type EstadoPqrs, type VencimientoPqrs,
} from '@zulu/shared';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Mailer } from '../auth/mailer';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import type { Filtros, Radicar, Respuesta } from './pqrs.dto';

type Tx = Prisma.TransactionClient;
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const fechaDb = (s: string) => new Date(`${s}T12:00:00.000Z`);
const hash = (codigo: string) => createHash('sha256').update(codigo.toUpperCase()).digest('hex');

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId };
};

@Injectable()
export class PqrsService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService, private readonly mailer: Mailer) {}

  private async festivos(tx: Tx, condominioId: string) {
    return (await tx.pqrsFestivo.findMany({ where: { condominioId }, select: { fecha: true } })).map((f) => iso(f.fecha)!);
  }

  private async caso(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const c = await tx.pqrsCaso.findFirst({ where: { condominioId, id } });
    if (!c) throw new NotFoundException('No se encontró la solicitud.');
    return c;
  }

  private vencimiento(c: { fechaVencimiento: Date | null; estado: EstadoPqrs }, festivos: string[]): VencimientoPqrs {
    return clasificarVencimientoPqrs(iso(c.fechaVencimiento), hoyEnBogota(), c.estado, festivos);
  }

  private async actuacion(tx: Tx, casoId: string, tipo: string, descripcion: string) {
    const { condominioId, usuarioId } = ctx();
    await tx.pqrsActuacion.create({ data: { condominioId, casoId, tipo, descripcion, autorId: usuarioId } });
  }

  // ───────────────────────────── Plazos y festivos ─────────────────────────────

  async listarPlazos() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, (tx) => tx.pqrsPlazoConfig.findMany({ where: { condominioId, activo: true }, orderBy: { tipo: 'asc' } }));
  }

  async configurarPlazo(dto: { tipo: 'PETICION' | 'QUEJA' | 'RECLAMO' | 'SUGERENCIA'; dias: number; diasHabiles: boolean }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await tx.pqrsPlazoConfig.updateMany({ where: { condominioId, tipo: dto.tipo, activo: true }, data: { activo: false } });
      const p = await tx.pqrsPlazoConfig.create({ data: { condominioId, tipo: dto.tipo, dias: dto.dias, diasHabiles: dto.diasHabiles, aprobadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'pqrs.plazo_configurado', objetoTipo: 'pqrs_plazo_config', objetoId: p.id, condominioId, despues: { tipo: p.tipo, dias: p.dias, diasHabiles: p.diasHabiles } });
      return p;
    });
  }

  async listarFestivos() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => (await tx.pqrsFestivo.findMany({ where: { condominioId }, orderBy: { fecha: 'asc' } })).map((f) => ({ id: f.id, fecha: iso(f.fecha), nombre: f.nombre })));
  }

  async crearFestivo(dto: { fecha: string; nombre: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      if (await tx.pqrsFestivo.findFirst({ where: { condominioId, fecha: fechaDb(dto.fecha) }, select: { id: true } })) throw new ConflictException('Ese festivo ya está registrado.');
      const f = await tx.pqrsFestivo.create({ data: { condominioId, fecha: fechaDb(dto.fecha), nombre: dto.nombre, creadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'pqrs.festivo_creado', objetoTipo: 'pqrs_festivo', objetoId: f.id, condominioId, despues: { fecha: dto.fecha } });
      return { id: f.id, fecha: dto.fecha, nombre: f.nombre };
    });
  }

  // ───────────────────────────── Radicación ─────────────────────────────

  async radicar(dto: Radicar) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      // Candado por copropiedad: serializa la idempotencia y el consecutivo.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`pqrs-consecutivo:${condominioId}`}, 0))`;
      const previo = await tx.pqrsCaso.findFirst({ where: { condominioId, claveIdempotencia: dto.claveIdempotencia } });
      if (previo) return { id: previo.id, numero: previo.numero, codigo: codigoPqrs(previo.numero), fechaVencimiento: iso(previo.fechaVencimiento), repetida: true, mensaje: 'Solicitud radicada correctamente' };

      const [unidad, propietario] = await Promise.all([
        dto.unidadId ? tx.unidadPrivada.findFirst({ where: { condominioId, id: dto.unidadId, activa: true }, select: { id: true, codigo: true } }) : null,
        dto.propietarioId ? tx.propietario.findFirst({ where: { condominioId, id: dto.propietarioId, activo: true }, select: { id: true, nombre: true } }) : null,
      ]);
      if (dto.unidadId && !unidad) throw new NotFoundException('La unidad no está activa en esta copropiedad.');
      if (dto.propietarioId && !propietario) throw new NotFoundException('El propietario no está activo en esta copropiedad.');

      const numero = ((await tx.pqrsCaso.aggregate({ where: { condominioId }, _max: { numero: true } }))._max.numero ?? 0) + 1;
      const codigo = codigoPqrs(numero);
      const hoy = hoyEnBogota();

      // RN-03: el plazo solo existe con una configuración aprobada vigente para el tipo.
      const cfg = await tx.pqrsPlazoConfig.findFirst({ where: { condominioId, tipo: dto.tipo, activo: true }, orderBy: { createdAt: 'desc' } });
      const vence = cfg ? (cfg.diasHabiles ? sumarDiasHabiles(hoy, cfg.dias, await this.festivos(tx, condominioId)) : sumarDiasCalendario(hoy, cfg.dias)) : null;

      const codigoSeguimiento = randomBytes(5).toString('hex').toUpperCase();
      const digital = await tx.expedienteDigital.create({ data: {
        condominioId, area: '08', codigo, titulo: dto.asunto, asunto: dto.descripcion.slice(0, 2000), confidencial: false, creadoPor: usuarioId,
        propietarioId: propietario?.id ?? null, propietario: propietario?.nombre ?? null, unidadId: unidad?.id ?? null, villa: unidad?.codigo ?? null,
      } });
      const c = await tx.pqrsCaso.create({ data: {
        condominioId, numero, tipo: dto.tipo, canal: dto.canal, asunto: dto.asunto, descripcion: dto.descripcion,
        solicitanteNombre: dto.solicitanteNombre, solicitanteCorreo: dto.solicitanteCorreo ?? null, solicitanteTelefono: dto.solicitanteTelefono ?? null,
        unidadId: unidad?.id ?? null, propietarioId: propietario?.id ?? null, prioridad: dto.prioridad, fechaRadicacion: fechaDb(hoy),
        plazoDias: cfg?.dias ?? null, fechaVencimiento: vence ? fechaDb(vence) : null, claveIdempotencia: dto.claveIdempotencia,
        codigoHash: hash(codigoSeguimiento), expedienteDigitalId: digital.id, creadoPor: usuarioId,
      } });
      await this.actuacion(tx, c.id, 'RADICACION', `Solicitud radicada por canal ${dto.canal}.`);
      await this.auditoria.registrar(tx, { accion: 'pqrs.radicada', objetoTipo: 'pqrs_caso', objetoId: c.id, condominioId, despues: { codigo, tipo: c.tipo, canal: c.canal, conPlazo: Boolean(vence) } });
      return { id: c.id, numero, codigo, codigoSeguimiento, fechaVencimiento: vence, repetida: false, mensaje: 'Solicitud radicada correctamente' };
    });
  }

  // ───────────────────────────── Consulta ─────────────────────────────

  async listar(f: Filtros) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => this.filas(tx, f));
  }

  private async filas(tx: Tx, f: Filtros) {
    const { condominioId } = ctx();
    const num = f.buscar ? /^PQRS-(\d+)$/i.exec(f.buscar)?.[1] : undefined;
    const casos = await tx.pqrsCaso.findMany({
      where: {
        condominioId, ...(f.estado ? { estado: f.estado } : {}), ...(f.tipo ? { tipo: f.tipo } : {}), ...(f.responsableId ? { responsableId: f.responsableId } : {}),
        ...(f.buscar ? { OR: [{ asunto: { contains: f.buscar, mode: 'insensitive' } }, { solicitanteNombre: { contains: f.buscar, mode: 'insensitive' } }, ...(num ? [{ numero: Number(num) }] : [])] } : {}),
      },
      orderBy: { numero: 'desc' },
      include: { responsable: { select: { nombre: true } }, unidad: { select: { codigo: true } } },
    });
    const festivos = await this.festivos(tx, condominioId);
    return casos.map((c) => ({
      id: c.id, numero: c.numero, codigo: codigoPqrs(c.numero), tipo: c.tipo, canal: c.canal, asunto: c.asunto, estado: c.estado, prioridad: c.prioridad,
      solicitante: c.solicitanteNombre, unidad: c.unidad?.codigo ?? null, fechaRadicacion: iso(c.fechaRadicacion), fechaVencimiento: iso(c.fechaVencimiento),
      responsableId: c.responsableId, responsable: c.responsable?.nombre ?? null, vencimiento: this.vencimiento(c, festivos),
    }));
  }

  async detalle(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.pqrsCaso.findFirst({
        where: { condominioId, id },
        include: {
          responsable: { select: { nombre: true } }, unidad: { select: { codigo: true } },
          asignaciones: { orderBy: { createdAt: 'asc' } }, actuaciones: { orderBy: { createdAt: 'asc' } }, respuestas: { orderBy: { version: 'asc' } },
        },
      });
      if (!c) throw new NotFoundException('No se encontró la solicitud.');
      const { responsable, unidad, asignaciones, ...completo } = c;
      // El hash del código y la clave de idempotencia no salen del servidor.
      const resto: Omit<typeof completo, 'codigoHash' | 'claveIdempotencia'> & { codigoHash?: string; claveIdempotencia?: string } = { ...completo };
      delete resto.codigoHash;
      delete resto.claveIdempotencia;
      const festivos = await this.festivos(tx, condominioId);
      return {
        ...resto, codigo: codigoPqrs(c.numero), responsable: responsable?.nombre ?? null, unidad: unidad?.codigo ?? null,
        fechaRadicacion: iso(c.fechaRadicacion), fechaVencimiento: iso(c.fechaVencimiento), fechaCierre: iso(c.fechaCierre),
        vencimiento: this.vencimiento(c, festivos),
        asignaciones: asignaciones.map((a) => ({ ...a, inicio: iso(a.inicio), fin: iso(a.fin) })),
      };
    });
  }

  async tablero() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await this.filas(tx, {});
      const porEstado: Record<string, number> = { RADICADA: 0, EN_GESTION: 0, RESPONDIDA: 0, CERRADA: 0, ANULADA: 0 };
      const vencimientos: Record<VencimientoPqrs, number> = { SIN_PLAZO: 0, VENCIDO: 0, PROXIMO: 0, EN_PLAZO: 0 };
      let sinResponsable = 0;
      for (const f of filas) {
        porEstado[f.estado] = (porEstado[f.estado] ?? 0) + 1;
        if (f.estado !== 'CERRADA' && f.estado !== 'ANULADA') {
          vencimientos[f.vencimiento] += 1;
          if (!f.responsableId) sinResponsable += 1;
        }
      }
      return { total: filas.length, porEstado, vencimientos, sinResponsable };
    });
  }

  // ───────────────────────────── Gestión ─────────────────────────────

  async asignar(id: string, dto: { responsableId: string; motivo: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.caso(tx, id);
      if (c.estado === 'CERRADA' || c.estado === 'ANULADA') throw new ConflictException('La solicitud ya no admite cambios.');
      const m = await tx.membresia.findFirst({ where: { condominioId, usuarioId: dto.responsableId, activo: true, usuario: { activo: true } }, select: { usuario: { select: { nombre: true } } } });
      if (!m) throw new NotFoundException('El responsable no tiene membresía activa en esta copropiedad.');
      if (c.responsableId === dto.responsableId) throw new ConflictException('Esa persona ya es la responsable.');
      const hoy = hoyEnBogota();
      await tx.pqrsAsignacion.updateMany({ where: { condominioId, casoId: id, fin: null }, data: { fin: fechaDb(hoy) } });
      const a = await tx.pqrsAsignacion.create({ data: { condominioId, casoId: id, responsableId: dto.responsableId, inicio: fechaDb(hoy), motivo: dto.motivo, creadoPor: usuarioId } });
      // RN: reasignar no reinicia el plazo (fechaVencimiento no se toca).
      const pasa = c.estado === 'RADICADA' && evaluarTransicionPqrs('RADICADA', 'EN_GESTION');
      await tx.pqrsCaso.update({ where: { id }, data: { responsableId: dto.responsableId, ...(pasa ? { estado: 'EN_GESTION' } : {}) } });
      await this.actuacion(tx, id, 'ASIGNACION', `Asignada a ${m.usuario.nombre}. Motivo: ${dto.motivo}`);
      await this.auditoria.registrar(tx, { accion: 'pqrs.asignada', objetoTipo: 'pqrs_asignacion', objetoId: a.id, condominioId, antes: { responsableId: c.responsableId }, despues: { casoId: id, responsableId: dto.responsableId, motivo: dto.motivo } });
      return { id: a.id, responsableId: dto.responsableId };
    });
  }

  async registrarActuacion(id: string, descripcion: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.caso(tx, id);
      if (c.estado === 'ANULADA') throw new ConflictException('La solicitud está anulada.');
      await this.actuacion(tx, id, 'NOTA', descripcion);
      await this.auditoria.registrar(tx, { accion: 'pqrs.actuacion_registrada', objetoTipo: 'pqrs_caso', objetoId: id, condominioId });
      return { ok: true };
    });
  }

  async responder(id: string, dto: Respuesta) {
    const { condominioId, usuarioId } = ctx();
    const previo = await this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.caso(tx, id);
      if (c.estado === 'CERRADA' || c.estado === 'ANULADA') throw new ConflictException('La solicitud ya no admite respuestas.');
      if (dto.canal === 'CORREO' && !c.solicitanteCorreo) throw new BadRequestException('La solicitud no tiene correo del solicitante; use otro canal.');
      if (dto.canal !== 'CORREO' && !dto.evidencia) throw new BadRequestException('Registre la evidencia de comunicación de la respuesta.');
      return { correo: c.solicitanteCorreo, codigo: codigoPqrs(c.numero), asunto: c.asunto };
    });

    // El envío ocurre fuera de la transacción: un fallo queda registrado, nunca se oculta.
    let estado: 'ENVIADA' | 'FALLIDA' | 'REGISTRADA' = 'REGISTRADA';
    let detalle: string | null = null;
    if (dto.canal === 'CORREO') {
      estado = 'ENVIADA';
      try {
        await this.mailer.enviar({ para: previo.correo!, asunto: `Respuesta a su solicitud ${previo.codigo}`, texto: `${dto.contenido}\n\nSolicitud: ${previo.codigo} · ${previo.asunto}` });
      } catch {
        estado = 'FALLIDA';
        detalle = 'El servidor de correo no aceptó el mensaje.';
      }
    }
    return this.prisma.withTenant(condominioId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`pqrs-respuesta:${id}`}, 0))`;
      const c = await this.caso(tx, id);
      const version = ((await tx.pqrsRespuesta.aggregate({ where: { condominioId, casoId: id }, _max: { version: true } }))._max.version ?? 0) + 1;
      const r = await tx.pqrsRespuesta.create({ data: { condominioId, casoId: id, version, canal: dto.canal, contenido: dto.contenido, estado, evidencia: dto.evidencia ?? null, detalle, autorId: usuarioId } });
      if (estado !== 'FALLIDA' && evaluarTransicionPqrs(c.estado, 'RESPONDIDA')) await tx.pqrsCaso.update({ where: { id }, data: { estado: 'RESPONDIDA' } });
      await this.actuacion(tx, id, estado === 'FALLIDA' ? 'RESPUESTA_FALLIDA' : 'RESPUESTA', `Respuesta v${version} por ${dto.canal}: ${estado}.`);
      await this.auditoria.registrar(tx, { accion: estado === 'FALLIDA' ? 'pqrs.respuesta_fallida' : 'pqrs.respondida', objetoTipo: 'pqrs_respuesta', objetoId: r.id, condominioId, despues: { casoId: id, version, canal: dto.canal, estado } });
      return { id: r.id, version, estado, ...(estado === 'FALLIDA' ? { mensaje: 'No se pudo enviar la respuesta' } : {}) };
    });
  }

  async cerrar(id: string, evidencia: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.caso(tx, id);
      if (c.estado === 'CERRADA' || c.estado === 'ANULADA') throw new ConflictException('La solicitud ya está cerrada o anulada.');
      if (!c.responsableId) throw new ConflictException('Asigne un responsable antes de cerrar.');
      const respondida = await tx.pqrsRespuesta.count({ where: { condominioId, casoId: id, estado: { in: ['ENVIADA', 'REGISTRADA'] } } });
      if (!respondida || !evaluarTransicionPqrs(c.estado, 'CERRADA')) throw new ConflictException('Registre una respuesta enviada antes de cerrar.');
      await tx.pqrsCaso.update({ where: { id }, data: { estado: 'CERRADA', evidenciaCierre: evidencia, fechaCierre: fechaDb(hoyEnBogota()), cerradoPor: usuarioId } });
      await this.actuacion(tx, id, 'CIERRE', 'Solicitud cerrada con evidencia de comunicación.');
      await this.auditoria.registrar(tx, { accion: 'pqrs.cerrada', objetoTipo: 'pqrs_caso', objetoId: id, condominioId, antes: { estado: c.estado }, despues: { estado: 'CERRADA' } });
      return { id, estado: 'CERRADA' };
    });
  }

  async anular(id: string, motivo: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.caso(tx, id);
      if (!evaluarTransicionPqrs(c.estado, 'ANULADA')) throw new ConflictException('Solo se anulan solicitudes sin respuesta cerrada.');
      await tx.pqrsCaso.update({ where: { id }, data: { estado: 'ANULADA' } });
      await this.actuacion(tx, id, 'ANULACION', `Anulada. Motivo: ${motivo}`);
      await this.auditoria.registrar(tx, { accion: 'pqrs.anulada', objetoTipo: 'pqrs_caso', objetoId: id, condominioId, antes: { estado: c.estado }, despues: { estado: 'ANULADA', motivo } });
      return { id, estado: 'ANULADA' };
    });
  }

  // ───────────────────────────── Público y Excel ─────────────────────────────

  /** Radicado + código de seguimiento; cualquier fallo responde igual (no revela si el radicado existe). */
  async consultaPublica(condominioId: string, radicado: string, codigo: string) {
    const noEncontrada = () => new NotFoundException('No encontramos una solicitud con esos datos.');
    const m = /^PQRS-(\d{1,9})$/i.exec(radicado.trim());
    if (!m) throw noEncontrada();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.pqrsCaso.findFirst({ where: { condominioId, numero: Number(m[1]) }, include: { respuestas: { where: { estado: { in: ['ENVIADA', 'REGISTRADA'] } }, orderBy: { version: 'desc' }, take: 1 } } });
      const esperado = Buffer.from(c?.codigoHash ?? '0'.repeat(64));
      const recibido = Buffer.from(hash(codigo));
      if (!c || esperado.length !== recibido.length || !timingSafeEqual(esperado, recibido)) throw noEncontrada();
      return {
        codigo: codigoPqrs(c.numero), tipo: c.tipo, estado: c.estado, fechaRadicacion: iso(c.fechaRadicacion), fechaVencimiento: iso(c.fechaVencimiento),
        respuesta: c.respuestas[0] ? { contenido: c.respuestas[0].contenido, canal: c.respuestas[0].canal } : null,
      };
    });
  }

  async listadoExcel(f: Filtros): Promise<Buffer> {
    const { condominioId } = ctx();
    const filas = await this.prisma.withTenant(condominioId, async (tx) => {
      const r = await this.filas(tx, f);
      await this.auditoria.registrar(tx, { accion: 'pqrs.listado_exportado', objetoTipo: 'pqrs_caso', condominioId, despues: { filas: r.length } });
      return r;
    });
    const hoja = XLSX.utils.json_to_sheet(filas.map((c) => ({
      'Radicado': c.codigo, 'Tipo': c.tipo, 'Asunto': c.asunto, 'Estado': c.estado, 'Prioridad': c.prioridad, 'Solicitante': c.solicitante, 'Unidad': c.unidad ?? '',
      'Radicación': c.fechaRadicacion, 'Vence': c.fechaVencimiento ?? 'Sin plazo definido', 'Vencimiento': c.vencimiento, 'Responsable': c.responsable ?? '',
    })));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'PQRS');
    return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
