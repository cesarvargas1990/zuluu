import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  armarBorradorActa, calcularQuorum, codigoReunion, ETIQUETA_TIPO_REUNION, evaluarPublicacion, extraerSugerencias, marcasPendientes, parsearTranscripcionManual,
  PROVEEDORES_EXTERNOS, PROVEEDORES_IA, transicionActa, type AccionActa, type FinalidadIa, type SegmentoTexto, type TipoReunion,
} from '@zulu/shared';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { contexto } from '../contexto/contexto-solicitud';
import { cifrarArchivo, claveDocumentos, descifrarArchivo } from '../documentos/cifrado-archivos';
import { generarPdf, generarWord, imagenDeDataUrl, type DatosExportacion } from '../generacion/generacion.exportacion';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import { TareasService } from '../tareas/tareas.service';
import type {
  ActualizarDecision, ActualizarReunion, CompromisoDto, CrearReunion, DecisionDto, EnviarActa, Filtros, ParticipanteDto, ProveedorDto, ValidarCompromiso,
} from './reuniones.dto';
import { transcribir, redactar, type ConfigProveedor, type SegmentoProveedor } from './reuniones.proveedores';
import { lineaTranscripcion, parsearSugerenciasIa, PROMPT_ACTA, PROMPT_EXTRACCION, validarEndpoint } from './reuniones.reglas';

type Tx = Prisma.TransactionClient;
type Archivo = { originalname: string; mimetype: string; size: number; buffer: Buffer };
const STORAGE = resolve(process.env.DOCUMENTOS_STORAGE_PATH ?? '/var/lib/zulu/documentos');
const MAX_GRABACION = 100 * 1024 * 1024;
const EXT_AUDIO: Record<string, string[]> = {
  '.mp3': ['audio/mpeg', 'audio/mp3'], '.wav': ['audio/wav', 'audio/x-wav', 'audio/wave'], '.m4a': ['audio/mp4', 'audio/x-m4a', 'audio/m4a'], '.ogg': ['audio/ogg', 'application/ogg'],
  '.webm': ['audio/webm', 'video/webm'], '.mp4': ['video/mp4', 'audio/mp4'], '.mov': ['video/quicktime'], '.mpeg': ['audio/mpeg', 'video/mpeg'], '.aac': ['audio/aac'],
};
const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const sha = (d: Buffer | string) => createHash('sha256').update(d).digest('hex');
const local = (d: Date) => new Date(d.getTime() - 5 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');
const num = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));
const corto = (e: unknown) => (e instanceof Error ? e.message : 'Error').slice(0, 300);

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId };
};

/** Firma mágica mínima de audio/video: el contenido debe parecerse a lo que dice la extensión. */
function firmaMedia(ext: string, b: Buffer): boolean {
  const ascii = (a: number, z: number) => b.subarray(a, z).toString('latin1');
  switch (ext) {
    case '.mp3': case '.mpeg': return ascii(0, 3) === 'ID3' || (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0);
    case '.wav': return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE';
    case '.ogg': return ascii(0, 4) === 'OggS';
    case '.webm': return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
    case '.m4a': case '.mp4': case '.mov': return ascii(4, 8) === 'ftyp';
    case '.aac': return b[0] === 0xff && ((b[1] ?? 0) & 0xf0) === 0xf0;
    default: return false;
  }
}

@Injectable()
export class ReunionesService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService, private readonly tareas: TareasService) {}

  // ───────────────────────────── Utilidades ─────────────────────────────

  private async evento(tx: Tx, reunionId: string, accion: string, detalle: Record<string, unknown> = {}, motivo?: string, objetoTipo = 'reu_reunion', objetoId = reunionId) {
    const { condominioId, usuarioId } = ctx();
    await tx.reuEvento.create({ data: { condominioId, reunionId, actorId: usuarioId, accion, detalle: detalle as Prisma.InputJsonValue, motivo: motivo ?? null } });
    await this.auditoria.registrar(tx, { accion: `reunion.${accion.toLowerCase()}`, objetoTipo, objetoId, condominioId, despues: { ...detalle, motivo } });
  }

  private async cargar(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const r = await tx.reuReunion.findFirst({ where: { condominioId, id } });
    if (!r) throw new NotFoundException('No se encontró la reunión.');
    return r;
  }

  private async cargarActiva(tx: Tx, id: string) {
    const r = await this.cargar(tx, id);
    if (r.estado === 'CANCELADA') throw new ConflictException('La reunión está cancelada');
    return r;
  }

  /** Candado de la reunión: las mutaciones de acta, decisiones y transcripción se serializan. */
  private async bloquear(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const f = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM reu_reunion WHERE id = ${id}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
    if (!f.length) throw new NotFoundException('No se encontró la reunión.');
  }

  private async nombres(tx: Tx, ids: (string | null | undefined)[]) {
    const lista = [...new Set(ids.filter((x): x is string => !!x))];
    const us = lista.length ? await tx.usuario.findMany({ where: { id: { in: lista } }, select: { id: true, nombre: true } }) : [];
    return new Map(us.map((u) => [u.id, u.nombre]));
  }

  private async miembro(tx: Tx, usuarioId: string) {
    const { condominioId } = ctx();
    const m = await tx.membresia.findFirst({ where: { condominioId, usuarioId, activo: true, usuario: { activo: true } }, select: { usuarioId: true } });
    if (!m) throw new NotFoundException('La persona no tiene membresía activa en esta copropiedad.');
  }

  // ───────────────────────────── Proveedores conectables ─────────────────────────────

  private cifrarClave(clave: string): string {
    if (!claveDocumentos()) throw new ConflictException('El servidor no tiene clave de cifrado configurada (DOCUMENTOS_ENC_KEY)');
    return cifrarArchivo(Buffer.from(clave, 'utf8')).toString('base64');
  }

  private async configurado(tx: Tx, finalidad: FinalidadIa): Promise<ConfigProveedor> {
    const { condominioId } = ctx();
    const p = await tx.reuProveedor.findUnique({ where: { condominioId_finalidad: { condominioId, finalidad } } });
    if (!p || !p.activo) return { proveedor: finalidad === 'TRANSCRIPCION' ? 'MANUAL' : 'PLANTILLA', endpoint: null, modelo: null, clave: null };
    return { proveedor: p.proveedor, endpoint: p.endpoint, modelo: p.modelo, clave: p.claveCifrada ? descifrarArchivo(Buffer.from(p.claveCifrada, 'base64')).toString('utf8') : null };
  }

  async listarProveedores() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.reuProveedor.findMany({ where: { condominioId } });
      return (['TRANSCRIPCION', 'REDACCION'] as const).map((finalidad) => {
        const p = filas.find((x) => x.finalidad === finalidad);
        const proveedor = p?.proveedor ?? (finalidad === 'TRANSCRIPCION' ? 'MANUAL' : 'PLANTILLA');
        return {
          finalidad, proveedor, endpoint: p?.endpoint ?? null, modelo: p?.modelo ?? null, activo: p?.activo ?? true,
          tieneClave: !!p?.claveCifrada, claveUltimos4: p?.claveUltimos4 ?? null, externo: PROVEEDORES_EXTERNOS.includes(proveedor),
          opciones: PROVEEDORES_IA[finalidad], cifradoDisponible: !!claveDocumentos(),
        };
      });
    });
  }

  async guardarProveedor(finalidad: FinalidadIa, dto: ProveedorDto) {
    const { condominioId, usuarioId } = ctx();
    if (!PROVEEDORES_IA[finalidad].includes(dto.proveedor)) throw new BadRequestException('Proveedor no disponible para esta finalidad.');
    const externo = PROVEEDORES_EXTERNOS.includes(dto.proveedor);
    if (externo && dto.confirmaTratamiento !== true) throw new ConflictException('Confirme que los titulares autorizaron el envío de datos a un tercero');
    if (dto.endpoint) {
      const v = validarEndpoint(dto.endpoint);
      if (!v.ok) throw new BadRequestException(v.mensaje);
    }
    return this.prisma.withTenant(condominioId, async (tx) => {
      const previo = await tx.reuProveedor.findUnique({ where: { condominioId_finalidad: { condominioId, finalidad } } });
      const claveNueva = externo && dto.clave ? this.cifrarClave(dto.clave) : null;
      if (externo && !claveNueva && !previo?.claveCifrada) throw new ConflictException('Ingrese la clave del proveedor');
      const datos = {
        proveedor: dto.proveedor, endpoint: externo ? dto.endpoint ?? null : null, modelo: externo ? dto.modelo ?? null : null, activo: dto.activo ?? true, actualizadoPor: usuarioId,
        // Un proveedor interno no conserva claves; uno externo conserva la anterior si no se envía otra.
        claveCifrada: externo ? claveNueva ?? previo?.claveCifrada ?? null : null,
        claveUltimos4: externo ? (dto.clave ? dto.clave.slice(-4) : previo?.claveUltimos4 ?? null) : null,
      };
      await tx.reuProveedor.upsert({ where: { condominioId_finalidad: { condominioId, finalidad } }, update: datos, create: { condominioId, finalidad, ...datos } });
      // Nunca se registra la clave, solo si cambió.
      await this.auditoria.registrar(tx, { accion: 'reunion.proveedor_configurado', objetoTipo: 'reu_proveedor', objetoId: condominioId, condominioId, despues: { finalidad, proveedor: dto.proveedor, modelo: datos.modelo, claveCambiada: !!dto.clave, confirmaTratamiento: externo } });
      return { mensaje: 'Proveedor guardado' };
    });
  }

  // ───────────────────────────── Reuniones ─────────────────────────────

  async listar(f: Filtros) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const b = f.buscar?.trim();
      const filas = await tx.reuReunion.findMany({
        where: {
          condominioId, ...(f.tipo ? { tipo: f.tipo } : {}), ...(f.estado ? { estado: f.estado } : {}),
          ...(b ? { OR: [
            { titulo: { contains: b, mode: 'insensitive' } }, { codigo: { contains: b, mode: 'insensitive' } }, { lugar: { contains: b, mode: 'insensitive' } },
            { actas: { some: { versiones: { some: { estado: 'PUBLICADA', contenido: { contains: b, mode: 'insensitive' } } } } } },
            { transcripciones: { some: { estado: 'LISTA', segmentos: { some: { texto: { contains: b, mode: 'insensitive' } } } } } },
          ] } : {}),
        },
        orderBy: { fechaHora: 'desc' }, take: 300,
        include: { _count: { select: { participantes: true, grabaciones: true } }, actas: { select: { versiones: { select: { numero: true, estado: true }, orderBy: { numero: 'desc' }, take: 1 } } } },
      });
      return filas.map((r) => ({
        id: r.id, codigo: r.codigo, tipo: r.tipo, titulo: r.titulo, fechaHora: r.fechaHora, lugar: r.lugar, estado: r.estado,
        participantes: r._count.participantes, grabaciones: r._count.grabaciones, actaEstado: r.actas[0]?.versiones[0]?.estado ?? null,
      }));
    });
  }

  async crear(dto: CrearReunion) {
    const { condominioId, usuarioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const previa = await tx.reuReunion.findFirst({ where: { condominioId, claveIdempotencia: dto.claveIdempotencia } });
        if (previa) return { id: previa.id, codigo: previa.codigo, repetida: true, mensaje: 'Reunión registrada' };
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reunion:${condominioId}`}, 0))`;
        const max = await tx.reuReunion.aggregate({ where: { condominioId }, _max: { consecutivo: true } });
        const consecutivo = (max._max.consecutivo ?? 0) + 1;
        const codigo = codigoReunion(consecutivo);
        const digital = await tx.expedienteDigital.create({ data: { condominioId, area: '09', codigo, titulo: `${codigo} · ${dto.titulo}`.slice(0, 240), asunto: dto.titulo, confidencial: true, creadoPor: usuarioId } });
        const r = await tx.reuReunion.create({ data: {
          condominioId, consecutivo, codigo, tipo: dto.tipo, titulo: dto.titulo, fechaHora: new Date(dto.fechaHora), lugar: dto.lugar ?? null, ordenDelDia: dto.ordenDelDia ?? null,
          claveIdempotencia: dto.claveIdempotencia, expedienteDigitalId: digital.id, creadoPor: usuarioId,
        } });
        await this.evento(tx, r.id, 'CREADA', { codigo, tipo: dto.tipo });
        return { id: r.id, codigo, repetida: false, mensaje: 'Reunión registrada' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('La reunión ya fue registrada.');
      throw e;
    }
  }

  async detalle(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const r = await this.cargar(tx, id);
      const [participantes, grabaciones, transcripciones, decisiones, compromisos, acta, eventos] = await Promise.all([
        tx.reuParticipante.findMany({ where: { condominioId, reunionId: id }, orderBy: { createdAt: 'asc' } }),
        tx.reuGrabacion.findMany({ where: { condominioId, reunionId: id }, orderBy: { createdAt: 'asc' }, select: { id: true, nombreArchivo: true, mime: true, tamano: true, sha256: true, origen: true, createdAt: true } }),
        tx.reuTranscripcion.findMany({ where: { condominioId, reunionId: id }, orderBy: { createdAt: 'desc' } }),
        tx.reuDecision.findMany({ where: { condominioId, reunionId: id }, orderBy: { createdAt: 'asc' } }),
        tx.reuCompromiso.findMany({ where: { condominioId, reunionId: id }, orderBy: { createdAt: 'asc' } }),
        tx.reuActa.findFirst({ where: { condominioId, reunionId: id }, include: { versiones: { orderBy: { numero: 'desc' }, include: { firmas: true } } } }),
        tx.reuEvento.findMany({ where: { condominioId, reunionId: id }, orderBy: { createdAt: 'desc' }, take: 100 }),
      ]);
      const vigente = transcripciones.find((t) => t.estado === 'LISTA') ?? null;
      const segmentos = vigente ? await tx.reuSegmento.findMany({ where: { condominioId, transcripcionId: vigente.id }, orderBy: { orden: 'asc' } }) : [];
      const nombres = await this.nombres(tx, [...eventos.map((e) => e.actorId), ...(acta?.versiones.flatMap((v) => [v.autorId, v.aprobadoPor, v.publicadoPor]) ?? []), ...compromisos.map((c) => c.responsableId)]);
      const quorum = calcularQuorum(participantes.map((p) => ({ presente: p.presente, coeficiente: num(p.coeficiente) })));
      return {
        id: r.id, codigo: r.codigo, tipo: r.tipo, titulo: r.titulo, fechaHora: r.fechaHora, lugar: r.lugar, ordenDelDia: r.ordenDelDia, estado: r.estado,
        autorizaGrabacion: r.autorizaGrabacion, notaAutorizacion: r.notaAutorizacion, expedienteDigitalId: r.expedienteDigitalId,
        participantes: participantes.map((p) => ({ ...p, coeficiente: num(p.coeficiente) })), quorum, grabaciones,
        transcripciones: transcripciones.map((t) => ({ id: t.id, proveedor: t.proveedor, estado: t.estado, error: t.error, grabacionId: t.grabacionId, createdAt: t.createdAt })),
        transcripcionVigenteId: vigente?.id ?? null, segmentos,
        decisiones, compromisos: compromisos.map((c) => ({ ...c, fechaLimite: c.fechaLimite?.toISOString().slice(0, 10) ?? null, responsable: c.responsableId ? nombres.get(c.responsableId) ?? null : c.responsableNombre })),
        acta: acta ? { id: acta.id, versiones: acta.versiones.map((v) => ({
          id: v.id, numero: v.numero, estado: v.estado, contenido: v.contenido, origen: v.origen, proveedor: v.proveedor, autor: nombres.get(v.autorId) ?? null, autorId: v.autorId,
          aprobadoPor: v.aprobadoPor ? nombres.get(v.aprobadoPor) ?? null : null, aprobadoEn: v.aprobadoEn, publicadoEn: v.publicadoEn, motivoDevolucion: v.motivoDevolucion, huella: v.huella,
          marcasPendientes: marcasPendientes(v.contenido).length, firmas: v.firmas.map((f) => ({ id: f.id, usuarioId: f.usuarioId, nombre: f.nombre, cargo: f.cargo, firmadoEn: f.firmadoEn, huella: f.huella })),
        })) } : null,
        eventos: eventos.map((e) => ({ id: e.id, accion: e.accion, actor: nombres.get(e.actorId) ?? null, motivo: e.motivo, createdAt: e.createdAt })),
      };
    });
  }

  async actualizar(id: string, dto: ActualizarReunion) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const r = await this.cargarActiva(tx, id);
      const datos: Prisma.ReuReunionUpdateInput = {
        ...(dto.tipo ? { tipo: dto.tipo } : {}), ...(dto.titulo ? { titulo: dto.titulo } : {}), ...(dto.fechaHora ? { fechaHora: new Date(dto.fechaHora) } : {}),
        ...(dto.lugar !== undefined ? { lugar: dto.lugar } : {}), ...(dto.ordenDelDia !== undefined ? { ordenDelDia: dto.ordenDelDia } : {}),
        ...(dto.autorizaGrabacion !== undefined ? { autorizaGrabacion: dto.autorizaGrabacion } : {}), ...(dto.notaAutorizacion !== undefined ? { notaAutorizacion: dto.notaAutorizacion } : {}),
      };
      await tx.reuReunion.update({ where: { id: r.id }, data: datos });
      await this.evento(tx, id, 'ACTUALIZADA', { campos: Object.keys(dto) });
      return { id, mensaje: 'Reunión actualizada' };
    });
  }

  async marcarRealizada(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquear(tx, id);
      const r = await this.cargar(tx, id);
      if (r.estado !== 'PROGRAMADA') throw new ConflictException('Solo se marca como realizada una reunión programada');
      await tx.reuReunion.update({ where: { id }, data: { estado: 'REALIZADA' } });
      await this.evento(tx, id, 'REALIZADA');
      return { id, estado: 'REALIZADA' };
    });
  }

  async cancelar(id: string, motivo: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquear(tx, id);
      const r = await this.cargar(tx, id);
      if (r.estado !== 'PROGRAMADA') throw new ConflictException('Solo se cancela una reunión programada');
      await tx.reuReunion.update({ where: { id }, data: { estado: 'CANCELADA' } });
      await this.evento(tx, id, 'CANCELADA', {}, motivo);
      return { id, estado: 'CANCELADA' };
    });
  }

  // ───────────────────────────── Participantes ─────────────────────────────

  async agregarParticipante(id: string, dto: ParticipanteDto) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cargarActiva(tx, id);
      if (dto.unidadId && !(await tx.unidadPrivada.findFirst({ where: { condominioId, id: dto.unidadId }, select: { id: true } }))) throw new NotFoundException('No se encontró el inmueble.');
      const p = await tx.reuParticipante.create({ data: {
        condominioId, reunionId: id, nombre: dto.nombre, calidad: dto.calidad, unidadId: dto.unidadId ?? null,
        coeficiente: dto.coeficiente === undefined || dto.coeficiente === null ? null : new Prisma.Decimal(dto.coeficiente), presente: dto.presente ?? false, autorizaGrabacion: dto.autorizaGrabacion ?? null,
      } });
      await this.evento(tx, id, 'PARTICIPANTE_AGREGADO', { participanteId: p.id, calidad: dto.calidad });
      return { id: p.id, mensaje: 'Participante registrado' };
    });
  }

  async actualizarParticipante(id: string, participanteId: string, dto: Partial<ParticipanteDto>) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cargarActiva(tx, id);
      const p = await tx.reuParticipante.findFirst({ where: { condominioId, reunionId: id, id: participanteId } });
      if (!p) throw new NotFoundException('No se encontró el participante.');
      await tx.reuParticipante.update({ where: { id: p.id }, data: {
        ...(dto.nombre ? { nombre: dto.nombre } : {}), ...(dto.calidad ? { calidad: dto.calidad } : {}), ...(dto.presente !== undefined ? { presente: dto.presente } : {}),
        ...(dto.coeficiente !== undefined ? { coeficiente: dto.coeficiente === null ? null : new Prisma.Decimal(dto.coeficiente) } : {}),
        ...(dto.autorizaGrabacion !== undefined ? { autorizaGrabacion: dto.autorizaGrabacion } : {}),
      } });
      await this.evento(tx, id, 'PARTICIPANTE_ACTUALIZADO', { participanteId, campos: Object.keys(dto) });
      return { id: p.id, mensaje: 'Participante actualizado' };
    });
  }

  async quitarParticipante(id: string, participanteId: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cargarActiva(tx, id);
      const p = await tx.reuParticipante.findFirst({ where: { condominioId, reunionId: id, id: participanteId } });
      if (!p) throw new NotFoundException('No se encontró el participante.');
      await tx.reuParticipante.delete({ where: { id: p.id } });
      await this.evento(tx, id, 'PARTICIPANTE_QUITADO', { participanteId, nombre: p.nombre });
      return { id: p.id, mensaje: 'Participante retirado' };
    });
  }

  // ───────────────────────────── Grabaciones ─────────────────────────────

  async subirGrabacion(id: string, file: Archivo, origen: 'CARGA' | 'GRABADA') {
    const { condominioId, usuarioId } = ctx();
    const ext = extname(basename(file.originalname)).toLowerCase();
    if (!EXT_AUDIO[ext]?.includes((file.mimetype || '').split(';')[0]?.trim().toLowerCase() ?? '')) throw new BadRequestException('Formato no permitido; use MP3, WAV, M4A, OGG, WEBM, MP4 o MOV.');
    if (!file.size || file.size > MAX_GRABACION) throw new BadRequestException('El archivo debe tener un máximo de 100 MB.');
    if (!firmaMedia(ext, file.buffer)) throw new BadRequestException('El contenido del archivo no coincide con su formato.');
    const idArchivo = randomUUID();
    const ruta = join(condominioId, 'reuniones', id, `${idArchivo}${ext}`);
    const destino = resolve(STORAGE, ruta);
    if (!destino.startsWith(`${STORAGE}/`)) throw new BadRequestException('Ruta de archivo inválida.');
    await this.prisma.withTenant(condominioId, async (tx) => {
      const r = await this.cargarActiva(tx, id);
      if (!r.autorizaGrabacion) throw new ConflictException('Registre la autorización de grabación antes de cargar el archivo');
      const negados = await tx.reuParticipante.count({ where: { condominioId, reunionId: id, autorizaGrabacion: false } });
      if (negados) throw new ConflictException('Un participante no autorizó la grabación');
    });
    await mkdir(join(STORAGE, condominioId, 'reuniones', id), { recursive: true, mode: 0o700 });
    await writeFile(destino, cifrarArchivo(file.buffer), { mode: 0o600, flag: 'wx' });
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const g = await tx.reuGrabacion.create({ data: { id: idArchivo, condominioId, reunionId: id, nombreArchivo: basename(file.originalname).slice(0, 240), mime: file.mimetype.split(';')[0] ?? file.mimetype, tamano: file.size, sha256: sha(file.buffer), rutaPrivada: ruta, origen, creadoPor: usuarioId } });
        await this.evento(tx, id, 'GRABACION_CARGADA', { grabacionId: g.id, sha256: g.sha256, tamano: g.tamano, origen }, undefined, 'reu_grabacion', g.id);
        return { id: g.id, sha256: g.sha256, mensaje: 'Grabación guardada' };
      });
    } catch (e) { await rm(destino, { force: true }); throw e; }
  }

  async archivoGrabacion(id: string, grabacionId: string) {
    const { condominioId } = ctx();
    const g = await this.prisma.withTenant(condominioId, async (tx) => {
      const x = await tx.reuGrabacion.findFirst({ where: { condominioId, reunionId: id, id: grabacionId } });
      if (!x) throw new NotFoundException('No se encontró la grabación.');
      await this.auditoria.registrar(tx, { accion: 'reunion.grabacion_consultada', objetoTipo: 'reu_grabacion', objetoId: x.id, condominioId, despues: { reunionId: id } });
      return x;
    });
    const ruta = resolve(STORAGE, g.rutaPrivada);
    if (!ruta.startsWith(`${STORAGE}/`)) throw new BadRequestException('Ruta de archivo inválida.');
    let buffer: Buffer;
    try { buffer = descifrarArchivo(await readFile(ruta)); } catch { throw new BadRequestException('No se pudo leer la grabación (archivo alterado o clave de cifrado incorrecta).'); }
    if (sha(buffer) !== g.sha256) throw new BadRequestException('La grabación no coincide con su huella original.');
    return { buffer, mime: g.mime, nombre: g.nombreArchivo };
  }

  // ───────────────────────────── Transcripción ─────────────────────────────

  private async guardarSegmentos(tx: Tx, transcripcionId: string, segs: readonly SegmentoProveedor[]) {
    const { condominioId } = ctx();
    await tx.reuSegmento.createMany({ data: segs.map((s, i) => ({
      condominioId, transcripcionId, orden: i + 1, inicioSeg: s.inicioSeg, finSeg: s.finSeg, interlocutor: s.interlocutor?.slice(0, 120) ?? null,
      interlocutorOriginal: s.interlocutor?.slice(0, 120) ?? null, texto: s.texto.slice(0, 6000), textoOriginal: s.texto.slice(0, 6000),
    })) });
  }

  async transcribir(id: string, grabacionId?: string) {
    const { condominioId, usuarioId } = ctx();
    const preparado = await this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquear(tx, id);
      await this.cargarActiva(tx, id);
      const cfg = await this.configurado(tx, 'TRANSCRIPCION');
      if (cfg.proveedor === 'MANUAL') throw new ConflictException('No hay proveedor de transcripción configurado: pegue el texto de la transcripción');
      const g = await tx.reuGrabacion.findFirst({ where: { condominioId, reunionId: id, ...(grabacionId ? { id: grabacionId } : {}) }, orderBy: { createdAt: 'desc' } });
      if (!g) throw new NotFoundException('Cargue primero una grabación.');
      const enCurso = await tx.reuTranscripcion.count({ where: { condominioId, reunionId: id, estado: 'PROCESANDO', createdAt: { gt: new Date(Date.now() - 30 * 60_000) } } });
      if (enCurso) throw new ConflictException('Ya hay una transcripción en proceso');
      const t = await tx.reuTranscripcion.create({ data: { condominioId, reunionId: id, grabacionId: g.id, proveedor: cfg.proveedor, creadoPor: usuarioId } });
      await this.evento(tx, id, 'TRANSCRIPCION_INICIADA', { transcripcionId: t.id, proveedor: cfg.proveedor, grabacionId: g.id }, undefined, 'reu_transcripcion', t.id);
      return { t, g, cfg };
    });
    // El proveedor puede tardar minutos: se procesa fuera de la solicitud y el estado queda en la transcripción.
    void this.procesarTranscripcion(condominioId, id, preparado.t.id, preparado.g, preparado.cfg);
    return { id: preparado.t.id, estado: 'PROCESANDO', mensaje: 'Transcripción en proceso' };
  }

  private async procesarTranscripcion(condominioId: string, reunionId: string, transcripcionId: string, g: { rutaPrivada: string; mime: string; nombreArchivo: string }, cfg: ConfigProveedor) {
    try {
      const ruta = resolve(STORAGE, g.rutaPrivada);
      const buffer = descifrarArchivo(await readFile(ruta));
      const segs = await transcribir(cfg, { buffer, mime: g.mime, nombre: g.nombreArchivo });
      await this.prisma.withTenant(condominioId, async (tx) => {
        await this.guardarSegmentos(tx, transcripcionId, segs);
        await tx.reuTranscripcion.update({ where: { id: transcripcionId }, data: { estado: 'LISTA', error: null } });
        await this.evento(tx, reunionId, 'TRANSCRIPCION_LISTA', { transcripcionId, segmentos: segs.length }, undefined, 'reu_transcripcion', transcripcionId);
      });
    } catch (e) {
      await this.prisma.withTenant(condominioId, async (tx) => {
        await tx.reuTranscripcion.update({ where: { id: transcripcionId }, data: { estado: 'FALLIDA', error: corto(e) } });
        await this.evento(tx, reunionId, 'TRANSCRIPCION_FALLIDA', { transcripcionId }, corto(e), 'reu_transcripcion', transcripcionId);
      }).catch(() => undefined);
    }
  }

  async transcripcionManual(id: string, texto: string) {
    const { condominioId, usuarioId } = ctx();
    const segs = parsearTranscripcionManual(texto);
    if (!segs.length) throw new BadRequestException('No se encontró texto para transcribir.');
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquear(tx, id);
      await this.cargarActiva(tx, id);
      const t = await tx.reuTranscripcion.create({ data: { condominioId, reunionId: id, proveedor: 'MANUAL', estado: 'LISTA', creadoPor: usuarioId } });
      await this.guardarSegmentos(tx, t.id, segs);
      await this.evento(tx, id, 'TRANSCRIPCION_LISTA', { transcripcionId: t.id, segmentos: segs.length, proveedor: 'MANUAL' }, undefined, 'reu_transcripcion', t.id);
      return { id: t.id, segmentos: segs.length, mensaje: 'Transcripción registrada' };
    });
  }

  async editarSegmento(id: string, segmentoId: string, dto: { texto: string; interlocutor?: string | null }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cargarActiva(tx, id);
      const s = await tx.reuSegmento.findFirst({ where: { condominioId, id: segmentoId, transcripcion: { reunionId: id, estado: 'LISTA' } } });
      if (!s) throw new NotFoundException('No se encontró el segmento.');
      const interlocutor = dto.interlocutor === undefined ? s.interlocutor : dto.interlocutor?.trim() || null;
      if (s.texto === dto.texto && s.interlocutor === interlocutor) return { id: s.id, mensaje: 'Sin cambios' };
      await tx.reuSegmentoEdicion.create({ data: { condominioId, segmentoId: s.id, textoAnterior: s.texto, textoNuevo: dto.texto, interlocutorAnterior: s.interlocutor, interlocutorNuevo: interlocutor, actorId: usuarioId } });
      await tx.reuSegmento.update({ where: { id: s.id }, data: { texto: dto.texto, interlocutor, editado: true } });
      await this.evento(tx, id, 'SEGMENTO_EDITADO', { segmentoId: s.id, orden: s.orden }, undefined, 'reu_segmento', s.id);
      return { id: s.id, mensaje: 'Segmento corregido' };
    });
  }

  private async segmentosVigentes(tx: Tx, reunionId: string): Promise<(SegmentoTexto & { id: string })[]> {
    const { condominioId } = ctx();
    const t = await tx.reuTranscripcion.findFirst({ where: { condominioId, reunionId, estado: 'LISTA' }, orderBy: { createdAt: 'desc' } });
    if (!t) return [];
    const s = await tx.reuSegmento.findMany({ where: { condominioId, transcripcionId: t.id }, orderBy: { orden: 'asc' } });
    return s.map((x) => ({ id: x.id, orden: x.orden, inicioSeg: x.inicioSeg, finSeg: x.finSeg, interlocutor: x.interlocutor, texto: x.texto }));
  }

  // ───────────────────────────── Sugerencias, decisiones y compromisos ─────────────────────────────

  async generarSugerencias(id: string, fuente: 'REGLAS' | 'IA') {
    const { condominioId } = ctx();
    const base = await this.prisma.withTenant(condominioId, async (tx) => {
      await this.cargarActiva(tx, id);
      const segs = await this.segmentosVigentes(tx, id);
      if (!segs.length) throw new ConflictException('La reunión no tiene transcripción');
      const cfg = fuente === 'IA' ? await this.configurado(tx, 'REDACCION') : null;
      if (cfg && !PROVEEDORES_EXTERNOS.includes(cfg.proveedor)) throw new ConflictException('Configure un proveedor de redacción con IA para usar esta opción');
      return { segs, cfg };
    });
    let sugerencias: ReturnType<typeof extraerSugerencias>;
    let descartadas = 0;
    if (base.cfg) {
      const texto = base.segs.map(lineaTranscripcion).join('\n');
      if (texto.length > 180_000) throw new ConflictException('La transcripción es demasiado extensa para el proveedor');
      let respuesta: string;
      try { respuesta = await redactar(base.cfg, { sistema: PROMPT_EXTRACCION, usuario: texto }); } catch (e) { throw new ServiceUnavailableException(`El proveedor no pudo analizar la transcripción: ${corto(e)}`); }
      const r = parsearSugerenciasIa(respuesta, new Set(base.segs.map((s) => s.orden)));
      sugerencias = { decisiones: r.decisiones, compromisos: r.compromisos };
      descartadas = r.descartadas;
    } else sugerencias = extraerSugerencias(base.segs);
    const porOrden = new Map(base.segs.map((s) => [s.orden, s.id]));
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquear(tx, id);
      const origen = fuente;
      const yaD = await tx.reuDecision.findMany({ where: { condominioId, reunionId: id }, select: { segmentoId: true, tipo: true } });
      const yaC = await tx.reuCompromiso.findMany({ where: { condominioId, reunionId: id }, select: { segmentoId: true } });
      const nuevasD = sugerencias.decisiones.filter((d) => !yaD.some((x) => x.segmentoId === porOrden.get(d.segmentoOrden) && x.tipo === d.tipo));
      const nuevasC = sugerencias.compromisos.filter((c) => !yaC.some((x) => x.segmentoId === porOrden.get(c.segmentoOrden)));
      if (nuevasD.length) await tx.reuDecision.createMany({ data: nuevasD.map((d) => ({ condominioId, reunionId: id, tipo: d.tipo, texto: d.texto, votosFavor: d.votosFavor, votosContra: d.votosContra, votosAbstencion: d.votosAbstencion, segmentoId: porOrden.get(d.segmentoOrden) ?? null, estado: 'SUGERIDA', origen })) });
      if (nuevasC.length) await tx.reuCompromiso.createMany({ data: nuevasC.map((c) => ({ condominioId, reunionId: id, texto: c.texto, fechaLimite: c.fechaLimite ? new Date(`${c.fechaLimite}T00:00:00Z`) : null, segmentoId: porOrden.get(c.segmentoOrden) ?? null, estado: 'SUGERIDA', origen })) });
      await this.evento(tx, id, 'SUGERENCIAS_GENERADAS', { fuente, decisiones: nuevasD.length, compromisos: nuevasC.length, descartadas });
      return { decisiones: nuevasD.length, compromisos: nuevasC.length, descartadas, mensaje: 'Sugerencias generadas: requieren validación' };
    });
  }

  async crearDecision(id: string, dto: DecisionDto) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cargarActiva(tx, id);
      const d = await tx.reuDecision.create({ data: { condominioId, reunionId: id, tipo: dto.tipo, texto: dto.texto, votosFavor: dto.votosFavor ?? null, votosContra: dto.votosContra ?? null, votosAbstencion: dto.votosAbstencion ?? null, segmentoId: dto.segmentoId ?? null, estado: 'VALIDADA', origen: 'MANUAL', validadoPor: usuarioId } });
      await this.evento(tx, id, 'DECISION_REGISTRADA', { decisionId: d.id, tipo: dto.tipo }, undefined, 'reu_decision', d.id);
      return { id: d.id, mensaje: 'Decisión registrada' };
    });
  }

  async actualizarDecision(id: string, decisionId: string, dto: ActualizarDecision) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cargarActiva(tx, id);
      const d = await tx.reuDecision.findFirst({ where: { condominioId, reunionId: id, id: decisionId } });
      if (!d) throw new NotFoundException('No se encontró la decisión.');
      if (d.estado === 'DESCARTADA') throw new ConflictException('La decisión ya fue descartada');
      const validando = dto.estado === 'VALIDADA';
      await tx.reuDecision.update({ where: { id: d.id }, data: {
        ...(dto.texto ? { texto: dto.texto } : {}), ...(dto.votosFavor !== undefined ? { votosFavor: dto.votosFavor } : {}), ...(dto.votosContra !== undefined ? { votosContra: dto.votosContra } : {}),
        ...(dto.votosAbstencion !== undefined ? { votosAbstencion: dto.votosAbstencion } : {}), ...(dto.estado ? { estado: dto.estado } : {}), ...(validando || dto.estado === 'DESCARTADA' ? { validadoPor: usuarioId } : {}),
      } });
      await this.evento(tx, id, dto.estado === 'VALIDADA' ? 'DECISION_VALIDADA' : dto.estado === 'DESCARTADA' ? 'DECISION_DESCARTADA' : 'DECISION_ACTUALIZADA', { decisionId: d.id }, undefined, 'reu_decision', d.id);
      return { id: d.id, mensaje: 'Decisión actualizada' };
    });
  }

  async crearCompromiso(id: string, dto: CompromisoDto) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cargarActiva(tx, id);
      if (dto.responsableId) await this.miembro(tx, dto.responsableId);
      const c = await tx.reuCompromiso.create({ data: {
        condominioId, reunionId: id, texto: dto.texto, responsableId: dto.responsableId ?? null, responsableNombre: dto.responsableNombre ?? null,
        fechaLimite: dto.fechaLimite ? new Date(`${dto.fechaLimite}T00:00:00Z`) : null, segmentoId: dto.segmentoId ?? null, estado: 'VALIDADA', origen: 'MANUAL', validadoPor: usuarioId,
      } });
      await this.evento(tx, id, 'COMPROMISO_REGISTRADO', { compromisoId: c.id }, undefined, 'reu_compromiso', c.id);
      return { id: c.id, mensaje: 'Compromiso registrado' };
    });
  }

  /** Valida un compromiso sugerido con responsable y fecha; solo entonces se integra con Tareas (idempotente por compromiso). */
  async validarCompromiso(id: string, compromisoId: string, dto: ValidarCompromiso) {
    const { condominioId, usuarioId } = ctx();
    if (dto.fechaLimite < hoyEnBogota()) throw new ConflictException('La fecha de cumplimiento no puede ser pasada');
    const c = await this.prisma.withTenant(condominioId, async (tx) => {
      const r = await this.cargarActiva(tx, id);
      const x = await tx.reuCompromiso.findFirst({ where: { condominioId, reunionId: id, id: compromisoId } });
      if (!x) throw new NotFoundException('No se encontró el compromiso.');
      if (x.estado === 'DESCARTADA') throw new ConflictException('El compromiso ya fue descartado');
      await this.miembro(tx, dto.responsableId);
      await tx.reuCompromiso.update({ where: { id: x.id }, data: { estado: 'VALIDADA', texto: dto.texto ?? x.texto, responsableId: dto.responsableId, fechaLimite: new Date(`${dto.fechaLimite}T00:00:00Z`), validadoPor: usuarioId } });
      await this.evento(tx, id, 'COMPROMISO_VALIDADO', { compromisoId: x.id, responsableId: dto.responsableId, fechaLimite: dto.fechaLimite }, undefined, 'reu_compromiso', x.id);
      return { ...x, texto: dto.texto ?? x.texto, codigoReunion: r.codigo };
    });
    let tarea: { id: string; codigo: string } | null = null;
    let aviso: string | undefined;
    if (dto.crearTarea) {
      if (c.tareaId) tarea = { id: c.tareaId, codigo: '' };
      else {
        try {
          const t = await this.tareas.crear({ titulo: c.texto.slice(0, 240), descripcion: `Compromiso de la reunión ${c.codigoReunion}.`, categoria: 'ADMINISTRATIVA', origen: 'OTRO', referencia: `reunion:${c.id}`, prioridad: 'MEDIA', responsableId: dto.responsableId, vencimiento: dto.fechaLimite });
          tarea = { id: t.id, codigo: t.codigo };
          await this.prisma.withTenant(condominioId, async (tx) => {
            await tx.reuCompromiso.update({ where: { id: c.id }, data: { tareaId: t.id } });
            await this.evento(tx, id, 'TAREA_CREADA', { compromisoId: c.id, tareaId: t.id, codigo: t.codigo }, undefined, 'reu_compromiso', c.id);
          });
        } catch (e) { aviso = `El compromiso quedó validado, pero no se pudo crear la tarea: ${corto(e)}`; }
      }
    }
    return { id: c.id, tarea, aviso, mensaje: 'Compromiso validado' };
  }

  async descartarCompromiso(id: string, compromisoId: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cargarActiva(tx, id);
      const x = await tx.reuCompromiso.findFirst({ where: { condominioId, reunionId: id, id: compromisoId } });
      if (!x) throw new NotFoundException('No se encontró el compromiso.');
      if (x.tareaId) throw new ConflictException('El compromiso ya tiene una tarea asociada');
      await tx.reuCompromiso.update({ where: { id: x.id }, data: { estado: 'DESCARTADA', validadoPor: usuarioId } });
      await this.evento(tx, id, 'COMPROMISO_DESCARTADO', { compromisoId: x.id }, undefined, 'reu_compromiso', x.id);
      return { id: x.id, mensaje: 'Compromiso descartado' };
    });
  }

  // ───────────────────────────── Acta ─────────────────────────────

  private async datosBorrador(tx: Tx, r: Prisma.ReuReunionGetPayload<object>) {
    const { condominioId } = ctx();
    const [participantes, decisiones, compromisos, segmentos] = await Promise.all([
      tx.reuParticipante.findMany({ where: { condominioId, reunionId: r.id }, orderBy: { createdAt: 'asc' } }),
      tx.reuDecision.findMany({ where: { condominioId, reunionId: r.id, estado: 'VALIDADA' }, orderBy: { createdAt: 'asc' } }),
      tx.reuCompromiso.findMany({ where: { condominioId, reunionId: r.id, estado: 'VALIDADA' }, orderBy: { createdAt: 'asc' } }),
      this.segmentosVigentes(tx, r.id),
    ]);
    const nombres = await this.nombres(tx, compromisos.map((c) => c.responsableId));
    return {
      tipo: r.tipo as TipoReunion, titulo: r.titulo, fecha: local(r.fechaHora), lugar: r.lugar, ordenDelDia: r.ordenDelDia,
      participantes: participantes.map((p) => ({ nombre: p.nombre, calidad: p.calidad, presente: p.presente, coeficiente: num(p.coeficiente) })),
      decisiones: decisiones.map((d) => ({ tipo: d.tipo as 'DECISION' | 'PROPOSICION' | 'VOTACION', texto: d.texto, votosFavor: d.votosFavor, votosContra: d.votosContra, votosAbstencion: d.votosAbstencion })),
      compromisos: compromisos.map((c) => ({ texto: c.texto, responsable: c.responsableId ? nombres.get(c.responsableId) ?? null : c.responsableNombre, fechaLimite: c.fechaLimite?.toISOString().slice(0, 10) ?? null })),
      segmentos,
    };
  }

  async generarActa(id: string, modo: 'PLANTILLA' | 'IA') {
    const { condominioId, usuarioId } = ctx();
    const base = await this.prisma.withTenant(condominioId, async (tx) => {
      const r = await this.cargarActiva(tx, id);
      const cfg = modo === 'IA' ? await this.configurado(tx, 'REDACCION') : null;
      if (cfg && !PROVEEDORES_EXTERNOS.includes(cfg.proveedor)) throw new ConflictException('Configure un proveedor de redacción con IA para usar esta opción');
      const datos = await this.datosBorrador(tx, r);
      const t = await tx.reuTranscripcion.findFirst({ where: { condominioId, reunionId: id, estado: 'LISTA' }, orderBy: { createdAt: 'desc' }, select: { id: true } });
      return { datos, cfg, transcripcionId: t?.id ?? null };
    });
    let contenido: string;
    if (base.cfg) {
      const q = calcularQuorum(base.datos.participantes.map((p) => ({ presente: p.presente, coeficiente: p.coeficiente })));
      const entrada = [
        `Reunión: ${ETIQUETA_TIPO_REUNION[base.datos.tipo]} · ${base.datos.titulo} · ${base.datos.fecha} · lugar: ${base.datos.lugar ?? 'sin dato'}`,
        `Orden del día: ${base.datos.ordenDelDia ?? 'sin dato'}`,
        `Asistentes: ${base.datos.participantes.filter((p) => p.presente).map((p) => p.nombre).join('; ') || 'sin dato'}`,
        `Quórum calculado por el sistema: ${q.porcentaje === null ? 'sin dato' : `${q.porcentaje}%`}`,
        `Decisiones validadas: ${JSON.stringify(base.datos.decisiones)}`,
        `Compromisos validados: ${JSON.stringify(base.datos.compromisos)}`,
        'Transcripción (formato [n] (mm:ss) interlocutor: texto):',
        base.datos.segmentos.map(lineaTranscripcion).join('\n') || 'sin transcripción',
      ].join('\n');
      if (entrada.length > 180_000) throw new ConflictException('La transcripción es demasiado extensa para el proveedor');
      try { contenido = await redactar(base.cfg, { sistema: PROMPT_ACTA, usuario: entrada }); } catch (e) { throw new ServiceUnavailableException(`El proveedor no pudo generar el borrador: ${corto(e)}`); }
    } else contenido = armarBorradorActa(base.datos);
    const proveedor = base.cfg?.proveedor ?? 'PLANTILLA';
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquear(tx, id);
      const acta = (await tx.reuActa.findFirst({ where: { condominioId, reunionId: id } })) ?? (await tx.reuActa.create({ data: { condominioId, reunionId: id } }));
      const ultima = await tx.reuActaVersion.findFirst({ where: { condominioId, actaId: acta.id }, orderBy: { numero: 'desc' } });
      if (ultima && ['EN_REVISION', 'APROBADA'].includes(ultima.estado)) throw new ConflictException('Hay una versión del acta en revisión o aprobada');
      if (ultima?.estado === 'BORRADOR') {
        await tx.reuActaVersion.update({ where: { id: ultima.id }, data: { contenido, origen: modo, proveedor, transcripcionId: base.transcripcionId, autorId: usuarioId } });
        await this.evento(tx, id, 'ACTA_REGENERADA', { versionId: ultima.id, numero: ultima.numero, modo, proveedor }, undefined, 'reu_acta_version', ultima.id);
        return { versionId: ultima.id, numero: ultima.numero, mensaje: 'Borrador regenerado' };
      }
      const numero = (ultima?.numero ?? 0) + 1;
      const v = await tx.reuActaVersion.create({ data: { condominioId, actaId: acta.id, numero, contenido, origen: modo, proveedor, transcripcionId: base.transcripcionId, autorId: usuarioId } });
      await this.evento(tx, id, 'ACTA_GENERADA', { versionId: v.id, numero, modo, proveedor }, undefined, 'reu_acta_version', v.id);
      return { versionId: v.id, numero, mensaje: 'Borrador generado' };
    });
  }

  private async cargarVersion(tx: Tx, reunionId: string, versionId: string) {
    const { condominioId } = ctx();
    await this.bloquear(tx, reunionId);
    const v = await tx.reuActaVersion.findFirst({ where: { condominioId, id: versionId, acta: { reunionId } }, include: { firmas: true } });
    if (!v) throw new NotFoundException('No se encontró la versión del acta.');
    return v;
  }

  async editarActa(id: string, versionId: string, contenido: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await this.cargarVersion(tx, id, versionId);
      if (v.estado !== 'BORRADOR') throw new ConflictException('Solo se edita un borrador');
      await tx.reuActaVersion.update({ where: { id: v.id }, data: { contenido, autorId: usuarioId, origen: v.origen === 'MANUAL' ? 'MANUAL' : v.origen } });
      await this.evento(tx, id, 'ACTA_EDITADA', { versionId: v.id, numero: v.numero }, undefined, 'reu_acta_version', v.id);
      return { id: v.id, marcasPendientes: marcasPendientes(contenido).length, mensaje: 'Borrador guardado' };
    });
  }

  private mover(estado: Parameters<typeof transicionActa>[0], accion: AccionActa) {
    const nuevo = transicionActa(estado, accion);
    if (!nuevo) throw new ConflictException('La acción no es válida para el estado actual del acta');
    return nuevo;
  }

  async enviarActa(id: string, versionId: string, dto: EnviarActa) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await this.cargarVersion(tx, id, versionId);
      const nuevo = this.mover(v.estado as never, 'enviar');
      const ids = dto.firmantes.map((f) => f.usuarioId);
      if (new Set(ids).size !== ids.length) throw new BadRequestException('Un firmante no puede repetirse');
      for (const u of ids) await this.miembro(tx, u);
      const nombres = await this.nombres(tx, ids);
      await tx.reuFirma.deleteMany({ where: { condominioId, versionId: v.id } });
      await tx.reuFirma.createMany({ data: dto.firmantes.map((f) => ({ condominioId, versionId: v.id, usuarioId: f.usuarioId, nombre: nombres.get(f.usuarioId) ?? 'Firmante', cargo: f.cargo })) });
      await tx.reuActaVersion.update({ where: { id: v.id }, data: { estado: nuevo, motivoDevolucion: null } });
      await this.evento(tx, id, 'ACTA_ENVIADA_REVISION', { versionId: v.id, numero: v.numero, firmantes: ids.length }, undefined, 'reu_acta_version', v.id);
      return { id: v.id, estado: nuevo };
    });
  }

  async devolverActa(id: string, versionId: string, motivo: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await this.cargarVersion(tx, id, versionId);
      const nuevo = this.mover(v.estado as never, 'devolver');
      if (v.autorId === usuarioId) throw new ForbiddenException('No puede revisar su propio borrador');
      await tx.reuActaVersion.update({ where: { id: v.id }, data: { estado: nuevo, motivoDevolucion: motivo } });
      await this.evento(tx, id, 'ACTA_DEVUELTA', { versionId: v.id, numero: v.numero }, motivo, 'reu_acta_version', v.id);
      return { id: v.id, estado: nuevo };
    });
  }

  async aprobarActa(id: string, versionId: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await this.cargarVersion(tx, id, versionId);
      const nuevo = this.mover(v.estado as never, 'aprobar');
      if (v.autorId === usuarioId) throw new ForbiddenException('No puede aprobar su propio borrador');
      const marcas = marcasPendientes(v.contenido);
      if (marcas.length) throw new ConflictException(`El acta tiene marcas pendientes: ${marcas.slice(0, 3).join('; ')}`);
      const huella = sha(v.contenido);
      await tx.reuActaVersion.update({ where: { id: v.id }, data: { estado: nuevo, aprobadoPor: usuarioId, aprobadoEn: new Date(), huella } });
      await this.evento(tx, id, 'ACTA_APROBADA', { versionId: v.id, numero: v.numero, huella }, undefined, 'reu_acta_version', v.id);
      return { id: v.id, estado: nuevo, huella };
    });
  }

  async firmarActa(id: string, versionId: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await this.cargarVersion(tx, id, versionId);
      if (v.estado !== 'APROBADA') throw new ConflictException('El acta debe estar aprobada para firmarla');
      const f = v.firmas.find((x) => x.usuarioId === usuarioId);
      if (!f) throw new ForbiddenException('No es firmante de esta acta');
      if (f.firmadoEn) throw new ConflictException('Ya firmó esta acta');
      const cuando = new Date();
      const huella = sha(`${v.huella}:${usuarioId}:${cuando.toISOString()}`);
      await tx.reuFirma.update({ where: { id: f.id }, data: { firmadoEn: cuando, huella } });
      await this.evento(tx, id, 'ACTA_FIRMADA', { versionId: v.id, numero: v.numero, huella }, undefined, 'reu_acta_version', v.id);
      return { id: f.id, firmadoEn: cuando, huella };
    });
  }

  async publicarActa(id: string, versionId: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await this.cargarVersion(tx, id, versionId);
      const e = evaluarPublicacion({ estado: v.estado as never, firmantes: v.firmas.length, firmas: v.firmas.filter((f) => f.firmadoEn).length, marcasPendientes: marcasPendientes(v.contenido).length });
      if (!e.ok) throw new ConflictException(e.mensaje);
      const nuevo = this.mover(v.estado as never, 'publicar');
      await tx.reuActaVersion.updateMany({ where: { condominioId, actaId: v.actaId, estado: 'PUBLICADA' }, data: { estado: 'SUPERADA' } });
      await tx.reuActaVersion.update({ where: { id: v.id }, data: { estado: nuevo, publicadoPor: usuarioId, publicadoEn: new Date() } });
      await this.evento(tx, id, 'ACTA_PUBLICADA', { versionId: v.id, numero: v.numero, huella: v.huella }, undefined, 'reu_acta_version', v.id);
      return { id: v.id, estado: nuevo };
    });
  }

  async anularActa(id: string, versionId: string, motivo: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await this.cargarVersion(tx, id, versionId);
      const nuevo = this.mover(v.estado as never, 'anular');
      await tx.reuActaVersion.update({ where: { id: v.id }, data: { estado: nuevo } });
      await this.evento(tx, id, 'ACTA_ANULADA', { versionId: v.id, numero: v.numero }, motivo, 'reu_acta_version', v.id);
      return { id: v.id, estado: nuevo };
    });
  }

  async exportarActa(id: string, versionId: string, formato: 'PDF' | 'WORD') {
    const { condominioId } = ctx();
    const { datos, codigo, numero } = await this.prisma.withTenant(condominioId, async (tx) => {
      const r = await this.cargar(tx, id);
      const v = await tx.reuActaVersion.findFirst({ where: { condominioId, id: versionId, acta: { reunionId: id } }, include: { firmas: true } });
      if (!v) throw new NotFoundException('No se encontró la versión del acta.');
      if (!['APROBADA', 'PUBLICADA'].includes(v.estado) || !v.aprobadoEn) throw new ConflictException('Solo se exporta un acta aprobada');
      const cop = await tx.condominio.findUniqueOrThrow({ where: { id: condominioId }, select: { razonSocial: true, nit: true, membrete: true, colorPrimario: true, logoData: true } });
      const nombres = await this.nombres(tx, [v.aprobadoPor]);
      const firmas = v.firmas.map((f) => `- ${f.nombre} — ${f.cargo}${f.firmadoEn ? ` · firmó el ${local(f.firmadoEn)} (huella ${f.huella?.slice(0, 12)})` : ' · pendiente de firma'}`);
      const contenido = `${v.contenido}\n\n## Firmas\n${firmas.join('\n')}${v.estado === 'PUBLICADA' ? '' : '\n\n[centro]Acta aprobada, pendiente de publicación'}`;
      const d: DatosExportacion = {
        codigo: r.codigo, titulo: r.titulo, version: v.numero,
        copropiedad: { nombre: cop.razonSocial, nit: cop.nit, membrete: cop.membrete, color: cop.colorPrimario, logo: imagenDeDataUrl(cop.logoData) },
        contenido, aprobadoPor: nombres.get(v.aprobadoPor ?? '') ?? 'Aprobador', aprobadoEn: local(v.aprobadoEn), firma: null,
      };
      await this.evento(tx, id, `ACTA_EXPORTADA_${formato}`, { versionId: v.id, numero: v.numero }, undefined, 'reu_acta_version', v.id);
      return { datos: d, codigo: r.codigo, numero: v.numero };
    });
    const archivo = formato === 'PDF' ? await generarPdf(datos) : await generarWord(datos);
    return { archivo, nombre: `ACTA-${codigo}-v${numero}.${formato === 'PDF' ? 'pdf' : 'docx'}`, mime: formato === 'PDF' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  }
}
