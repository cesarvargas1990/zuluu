import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ESTADOS_EXPEDIENTE_JURIDICO,
  TIPOS_EXPEDIENTE_JURIDICO,
  clasificarVencimiento,
  codigoExpedienteJuridico,
  evaluarTransicion,
  type Accion,
} from '@zulu/shared';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { evaluarPermiso } from '../autorizacion/evaluar-permiso';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import type {
  ActualizarAbogado, ActualizarExpediente, ActualizarObligacion, CambiarEstado, CrearAbogado,
  CrearActuacion, CrearExpediente, CrearObligacion, Filtros,
} from './juridico.dto';

type Tx = Prisma.TransactionClient;
const ABIERTAS = ['ABIERTA', 'EN_CURSO'] as const;
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const fechaDb = (s: string) => new Date(`${s}T12:00:00.000Z`);
const bloqueaObligaciones = new Set(['CERRADO', 'ARCHIVADO']);

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return {
    condominioId: c.condominioId,
    usuarioId: c.usuarioId,
    roles: c.roles ?? [],
    membresiaIds: c.membresiaIds ?? [],
    excepcional: Boolean(c.accesoExcepcionalId),
  };
};

@Injectable()
export class JuridicoService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService) {}

  /** Administración y acceso excepcional de lectura ven todo; el resto, solo lo asignado a su usuario. */
  private visibilidad(): Prisma.ExpedienteJuridicoWhereInput {
    const { condominioId, usuarioId, roles, excepcional } = ctx();
    if (excepcional || roles.includes('ADMINISTRADORA')) return { condominioId };
    return { condominioId, asignaciones: { some: { fin: null, abogado: { usuarioId } } } };
  }

  private async puede(tx: Tx, accion: Accion) {
    const c = ctx();
    const permisos = await tx.permiso.findMany({
      where: { membresiaId: { in: c.membresiaIds }, revocadoEn: null },
      select: { area: true, accion: true, efecto: true, expedienteId: true },
    });
    return evaluarPermiso({ roles: c.roles, permisos, area: '04', accion }).permitido;
  }

  private async expediente(tx: Tx, id: string) {
    const e = await tx.expedienteJuridico.findFirst({ where: { id, ...this.visibilidad() } });
    if (!e) throw new NotFoundException('No se encontró el expediente jurídico.');
    return e;
  }

  private async validarRelaciones(tx: Tx, dto: { unidadId?: string | null; propietarioId?: string | null; responsableId?: string | null; obligacionCarteraId?: string | null }) {
    const { condominioId } = ctx();
    const [unidad, propietario, responsable, obligacion] = await Promise.all([
      dto.unidadId ? tx.unidadPrivada.findFirst({ where: { condominioId, id: dto.unidadId, activa: true }, select: { id: true, codigo: true } }) : null,
      dto.propietarioId ? tx.propietario.findFirst({ where: { condominioId, id: dto.propietarioId, activo: true }, select: { id: true, nombre: true } }) : null,
      dto.responsableId ? tx.membresia.findFirst({ where: { condominioId, usuarioId: dto.responsableId, activo: true, usuario: { activo: true } }, select: { usuario: { select: { id: true, nombre: true } } } }) : null,
      dto.obligacionCarteraId ? tx.obligacion.findFirst({ where: { condominioId, id: dto.obligacionCarteraId }, select: { id: true } }) : null,
    ]);
    if (dto.unidadId && !unidad) throw new NotFoundException('La unidad no está activa en esta copropiedad.');
    if (dto.propietarioId && !propietario) throw new NotFoundException('El propietario no está activo en esta copropiedad.');
    if (dto.responsableId && !responsable) throw new NotFoundException('El responsable no tiene membresía activa en esta copropiedad.');
    if (dto.obligacionCarteraId && !obligacion) throw new NotFoundException('La obligación de cartera no existe en esta copropiedad.');
    return { unidad, propietario, responsable: responsable?.usuario ?? null };
  }

  // ───────────────────────────── Abogados ─────────────────────────────

  async listarAbogados() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.abogado.findMany({
        where: { condominioId },
        orderBy: { nombre: 'asc' },
        include: { _count: { select: { asignaciones: { where: { fin: null } } } } },
      });
      return filas.map(({ _count, ...a }) => ({ ...a, asignacionesVigentes: _count.asignaciones }));
    });
  }

  private async validarUsuarioAbogado(tx: Tx, usuarioId: string, excluirAbogadoId?: string) {
    const { condominioId } = ctx();
    const membresia = await tx.membresia.findFirst({ where: { condominioId, usuarioId, activo: true, usuario: { activo: true } }, select: { id: true } });
    if (!membresia) throw new NotFoundException('El usuario no tiene membresía activa en esta copropiedad.');
    const otro = await tx.abogado.findFirst({ where: { condominioId, usuarioId, ...(excluirAbogadoId ? { id: { not: excluirAbogadoId } } : {}) }, select: { id: true } });
    if (otro) throw new ConflictException('Ese usuario ya está vinculado a otro abogado.');
  }

  async crearAbogado(dto: CrearAbogado) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      if (await tx.abogado.findFirst({ where: { condominioId, identificacion: dto.identificacion }, select: { id: true } })) {
        throw new ConflictException('Ya existe un abogado con esa identificación.');
      }
      if (dto.usuarioId) await this.validarUsuarioAbogado(tx, dto.usuarioId);
      const a = await tx.abogado.create({ data: { condominioId, creadoPor: usuarioId, nombre: dto.nombre, identificacion: dto.identificacion, tarjetaProfesional: dto.tarjetaProfesional ?? null, tipo: dto.tipo, correo: dto.correo ?? null, telefono: dto.telefono ?? null, usuarioId: dto.usuarioId ?? null } });
      await this.auditoria.registrar(tx, { accion: 'juridico.abogado_creado', objetoTipo: 'abogado', objetoId: a.id, condominioId, despues: { tipo: a.tipo, vinculado: Boolean(a.usuarioId) } });
      return a;
    });
  }

  async actualizarAbogado(id: string, dto: ActualizarAbogado) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const antes = await tx.abogado.findFirst({ where: { condominioId, id } });
      if (!antes) throw new NotFoundException('No se encontró el abogado.');
      if ('usuarioId' in dto && dto.usuarioId !== antes.usuarioId) {
        if (await tx.asignacionAbogado.count({ where: { condominioId, abogadoId: id, fin: null } })) {
          throw new ConflictException('El abogado tiene expedientes asignados; reasígnelos antes de cambiar su usuario.');
        }
        if (dto.usuarioId) await this.validarUsuarioAbogado(tx, dto.usuarioId, id);
      }
      const { usuarioId: nuevoUsuario, ...resto } = dto;
      const a = await tx.abogado.update({ where: { id }, data: { ...resto, ...('usuarioId' in dto ? { usuarioId: nuevoUsuario ?? null } : {}) } });
      await this.auditoria.registrar(tx, { accion: 'juridico.abogado_actualizado', objetoTipo: 'abogado', objetoId: id, condominioId, antes: { activo: antes.activo }, despues: { campos: Object.keys(dto), activo: a.activo } });
      return a;
    });
  }

  // ───────────────────────────── Expedientes ─────────────────────────────

  async crearExpediente(dto: CrearExpediente) {
    const { condominioId, usuarioId, roles } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const rel = await this.validarRelaciones(tx, dto);
      let abogado = dto.abogadoId ? await tx.abogado.findFirst({ where: { condominioId, id: dto.abogadoId } }) : null;
      if (dto.abogadoId && !abogado) throw new NotFoundException('No se encontró el abogado.');
      if (!roles.includes('ADMINISTRADORA')) {
        // El asesor solo crea con su propia ficha y queda asignado (acceso mínimo).
        abogado = await tx.abogado.findFirst({ where: { condominioId, usuarioId, activo: true } });
        if (!abogado) throw new ForbiddenException('Necesita una ficha de abogado activa vinculada a su usuario para crear expedientes.');
      }
      if (abogado && !abogado.activo) throw new ConflictException('El abogado está inactivo.');

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`juridico-consecutivo:${condominioId}`}, 0))`;
      const numero = ((await tx.expedienteJuridico.aggregate({ where: { condominioId }, _max: { numero: true } }))._max.numero ?? 0) + 1;
      const codigo = codigoExpedienteJuridico(numero);
      const hoy = hoyEnBogota();

      const digital = await tx.expedienteDigital.create({ data: {
        condominioId, area: '04', codigo, titulo: dto.asunto, asunto: dto.descripcion?.slice(0, 2000) ?? null, confidencial: true, creadoPor: usuarioId,
        propietarioId: rel.propietario?.id ?? null, propietario: rel.propietario?.nombre ?? null,
        unidadId: rel.unidad?.id ?? null, villa: rel.unidad?.codigo ?? null,
        responsableId: rel.responsable?.id ?? null, responsable: rel.responsable?.nombre ?? null,
      } });
      const e = await tx.expedienteJuridico.create({ data: {
        condominioId, numero, tipo: dto.tipo, asunto: dto.asunto, descripcion: dto.descripcion ?? null, prioridad: dto.prioridad,
        unidadId: rel.unidad?.id ?? null, propietarioId: rel.propietario?.id ?? null, partes: dto.partes ?? null, origen: dto.origen ?? null,
        autoridad: dto.autoridad ?? null, radicado: dto.radicado ?? null, responsableId: rel.responsable?.id ?? null,
        obligacionCarteraId: dto.obligacionCarteraId ?? null, expedienteDigitalId: digital.id,
        fechaApertura: fechaDb(dto.fechaApertura ?? hoy), creadoPor: usuarioId,
      } });
      if (abogado) await this.asignarEnTx(tx, e, abogado, 'Asignación inicial', hoy);
      await this.auditoria.registrar(tx, { accion: 'juridico.expediente_creado', objetoTipo: 'expediente_juridico', objetoId: e.id, condominioId, despues: { codigo, tipo: e.tipo, prioridad: e.prioridad, abogadoId: abogado?.id ?? null } });
      return { id: e.id, numero, codigo, estado: e.estado, expedienteDigitalId: digital.id };
    });
  }

  /** Crea la asignación vigente, el acceso documental del abogado con usuario y la actuación. */
  private async asignarEnTx(tx: Tx, e: { id: string; expedienteDigitalId: string }, abogado: { id: string; nombre: string; usuarioId: string | null }, motivo: string, hoy: string, anterior?: string) {
    const { condominioId, usuarioId } = ctx();
    const a = await tx.asignacionAbogado.create({ data: { condominioId, expedienteId: e.id, abogadoId: abogado.id, inicio: fechaDb(hoy), motivo, creadoPor: usuarioId } });
    if (abogado.usuarioId) {
      await tx.accesoDocumento.upsert({
        where: { condominioId_expedienteId_usuarioId: { condominioId, expedienteId: e.expedienteDigitalId, usuarioId: abogado.usuarioId } },
        create: { condominioId, expedienteId: e.expedienteDigitalId, usuarioId: abogado.usuarioId, puedeDescargar: true, creadoPor: usuarioId },
        update: { puedeDescargar: true },
      });
    }
    await tx.actuacionJuridica.create({ data: { condominioId, expedienteId: e.id, tipo: 'ASIGNACION', fecha: fechaDb(hoy), descripcion: `Asignado a ${abogado.nombre}${anterior ? ` (anterior: ${anterior})` : ''}. Motivo: ${motivo}`, autorId: usuarioId } });
    await this.auditoria.registrar(tx, { accion: 'juridico.abogado_asignado', objetoTipo: 'asignacion_abogado', objetoId: a.id, condominioId, despues: { expedienteId: e.id, abogadoId: abogado.id, motivo } });
    return a;
  }

  async asignar(id: string, dto: { abogadoId: string; motivo: string }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const e = await this.expediente(tx, id);
      const abogado = await tx.abogado.findFirst({ where: { condominioId, id: dto.abogadoId } });
      if (!abogado) throw new NotFoundException('No se encontró el abogado.');
      if (!abogado.activo) throw new ConflictException('El abogado está inactivo.');
      const vigentes = await tx.asignacionAbogado.findMany({ where: { condominioId, expedienteId: id, fin: null }, include: { abogado: true } });
      if (vigentes.some((v) => v.abogadoId === abogado.id)) throw new ConflictException('Ese abogado ya tiene la asignación vigente.');
      const hoy = hoyEnBogota();
      await tx.asignacionAbogado.updateMany({ where: { condominioId, expedienteId: id, fin: null }, data: { fin: fechaDb(hoy) } });
      for (const v of vigentes) {
        if (v.abogado.usuarioId) await tx.accesoDocumento.deleteMany({ where: { condominioId, expedienteId: e.expedienteDigitalId, usuarioId: v.abogado.usuarioId } });
      }
      const nueva = await this.asignarEnTx(tx, e, abogado, dto.motivo, hoy, vigentes.map((v) => v.abogado.nombre).join(', ') || undefined);
      return { id: nueva.id };
    });
  }

  private filtrosWhere(f: Filtros): Prisma.ExpedienteJuridicoWhereInput {
    const q = f.buscar?.trim();
    const num = q ? /^(?:JUR-?)?(\d{1,9})$/i.exec(q) : null;
    return {
      AND: [
        this.visibilidad(),
        ...(f.estado ? [{ estado: f.estado }] : []),
        ...(f.tipo ? [{ tipo: f.tipo }] : []),
        ...(f.prioridad ? [{ prioridad: f.prioridad }] : []),
        ...(f.abogadoId ? [{ asignaciones: { some: { fin: null, abogadoId: f.abogadoId } } }] : []),
        ...(q ? [{ OR: [
          { asunto: { contains: q, mode: 'insensitive' as const } }, { descripcion: { contains: q, mode: 'insensitive' as const } },
          { partes: { contains: q, mode: 'insensitive' as const } }, { radicado: { contains: q, mode: 'insensitive' as const } },
          { autoridad: { contains: q, mode: 'insensitive' as const } },
          { unidad: { codigo: { contains: q, mode: 'insensitive' as const } } }, { propietario: { nombre: { contains: q, mode: 'insensitive' as const } } },
          ...(num ? [{ numero: Number(num[1]) }] : []),
        ] }] : []),
      ],
    };
  }

  private async filas(tx: Tx, f: Filtros) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    const lista = await tx.expedienteJuridico.findMany({
      where: this.filtrosWhere(f), orderBy: { numero: 'desc' }, take: 500,
      include: {
        asignaciones: { where: { fin: null }, include: { abogado: { select: { id: true, nombre: true } } } },
        unidad: { select: { codigo: true } }, propietario: { select: { nombre: true } },
        obligaciones: { where: { condominioId, estado: { in: [...ABIERTAS] } }, select: { fechaLimite: true } },
      },
    });
    return lista.map((e) => ({
      id: e.id, numero: e.numero, codigo: codigoExpedienteJuridico(e.numero), tipo: e.tipo, asunto: e.asunto, estado: e.estado, prioridad: e.prioridad,
      fechaApertura: iso(e.fechaApertura), radicado: e.radicado, autoridad: e.autoridad, unidad: e.unidad?.codigo ?? null, propietario: e.propietario?.nombre ?? null,
      abogadoVigente: e.asignaciones[0]?.abogado ?? null,
      obligacionesAbiertas: e.obligaciones.length,
      obligacionesVencidas: e.obligaciones.filter((o) => clasificarVencimiento(iso(o.fechaLimite), hoy) === 'VENCIDA').length,
    }));
  }

  async listar(f: Filtros) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, (tx) => this.filas(tx, f));
  }

  async detalle(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const e = await tx.expedienteJuridico.findFirst({
        where: { id, ...this.visibilidad() },
        include: {
          unidad: { select: { id: true, codigo: true } }, propietario: { select: { id: true, nombre: true } },
          responsable: { select: { id: true, nombre: true } },
          obligacion: { select: { id: true, numero: true, concepto: true, periodo: true, valor: true } },
          asignaciones: { orderBy: [{ inicio: 'asc' }, { createdAt: 'asc' }], include: { abogado: { select: { id: true, nombre: true, tipo: true } } } },
          actuaciones: { orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }] },
          obligaciones: { orderBy: [{ fechaLimite: 'asc' }, { createdAt: 'asc' }] },
        },
      });
      if (!e) throw new NotFoundException('No se encontró el expediente jurídico.');
      await this.auditoria.registrar(tx, { accion: 'juridico.expediente_consultado', objetoTipo: 'expediente_juridico', objetoId: id, condominioId });
      const hoy = hoyEnBogota();
      const autores = new Map((await tx.membresia.findMany({ where: { condominioId, usuarioId: { in: [...new Set(e.actuaciones.map((a) => a.autorId))] } }, select: { usuario: { select: { id: true, nombre: true } } } })).map((m) => [m.usuario.id, m.usuario.nombre]));
      const { asignaciones, actuaciones, obligaciones, obligacion, ...resto } = e;
      return {
        expediente: {
          ...resto, codigo: codigoExpedienteJuridico(e.numero), fechaApertura: iso(e.fechaApertura), fechaCierre: iso(e.fechaCierre),
        },
        asignaciones: asignaciones.map((a) => ({ id: a.id, inicio: iso(a.inicio), fin: iso(a.fin), motivo: a.motivo, abogado: a.abogado })),
        actuaciones: actuaciones.map((a) => ({ ...a, fecha: iso(a.fecha), autor: autores.get(a.autorId) ?? null })),
        obligaciones: obligaciones.map((o) => ({
          ...o, fechaLimite: iso(o.fechaLimite),
          estadoVencimiento: (ABIERTAS as readonly string[]).includes(o.estado) ? clasificarVencimiento(iso(o.fechaLimite), hoy) : null,
        })),
        cartera: obligacion ? { id: obligacion.id, numeroVisible: `OBL-${String(obligacion.numero).padStart(5, '0')}`, concepto: obligacion.concepto, periodo: obligacion.periodo, valor: obligacion.valor.toFixed(2) } : null,
      };
    });
  }

  async actualizarExpediente(id: string, dto: ActualizarExpediente) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const antes = await this.expediente(tx, id);
      const rel = await this.validarRelaciones(tx, dto);
      const { unidadId, propietarioId, responsableId, obligacionCarteraId, ...campos } = dto;
      const data: Prisma.ExpedienteJuridicoUncheckedUpdateInput = { ...campos };
      if ('unidadId' in dto) data.unidadId = unidadId ?? null;
      if ('propietarioId' in dto) data.propietarioId = propietarioId ?? null;
      if ('responsableId' in dto) data.responsableId = responsableId ?? null;
      if ('obligacionCarteraId' in dto) data.obligacionCarteraId = obligacionCarteraId ?? null;
      const e = await tx.expedienteJuridico.update({ where: { id }, data });
      // Mantiene el expediente digital (REQ-006) alineado con los datos que lo describen.
      await tx.expedienteDigital.update({ where: { condominioId_id: { condominioId, id: antes.expedienteDigitalId } }, data: {
        ...(dto.asunto ? { titulo: dto.asunto } : {}),
        ...('unidadId' in dto ? { unidadId: rel.unidad?.id ?? null, villa: rel.unidad?.codigo ?? null } : {}),
        ...('propietarioId' in dto ? { propietarioId: rel.propietario?.id ?? null, propietario: rel.propietario?.nombre ?? null } : {}),
        ...('responsableId' in dto ? { responsableId: rel.responsable?.id ?? null, responsable: rel.responsable?.nombre ?? null } : {}),
      } });
      await this.auditoria.registrar(tx, { accion: 'juridico.expediente_actualizado', objetoTipo: 'expediente_juridico', objetoId: id, condominioId, antes: { asunto: antes.asunto, tipo: antes.tipo, prioridad: antes.prioridad }, despues: dto });
      return { id: e.id };
    });
  }

  async cambiarEstado(id: string, dto: CambiarEstado) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const e = await this.expediente(tx, id);
      const t = evaluarTransicion(e.estado, dto.estado);
      if (!t.permitida) throw new ConflictException(`No se puede pasar de ${e.estado} a ${dto.estado}.`);
      if (t.requiereAprobar && !(await this.puede(tx, 'aprobar'))) throw new ForbiddenException('Solo quien aprueba puede reabrir un expediente.');
      const hoy = hoyEnBogota();
      const data: Prisma.ExpedienteJuridicoUncheckedUpdateInput = { estado: dto.estado };
      if (dto.estado === 'CERRADO') {
        if (!dto.resultado) throw new BadRequestException('Indique el resultado del cierre.');
        const pendientes = await tx.obligacionJuridica.count({ where: { condominioId, expedienteId: id, estado: { in: [...ABIERTAS] } } });
        if (pendientes > 0) {
          if (!dto.tratamientoPendientes) throw new ConflictException('Existen obligaciones pendientes de resolución. Indique el tratamiento de pendientes para cerrar.');
          await tx.obligacionJuridica.updateMany({ where: { condominioId, expedienteId: id, estado: { in: [...ABIERTAS] } }, data: { estado: 'CANCELADA', evidenciaCumplimiento: dto.tratamientoPendientes } });
        }
        Object.assign(data, { resultadoCierre: dto.resultado, fechaCierre: fechaDb(dto.fechaCierre ?? hoy), cerradoPor: usuarioId });
      } else if (t.requiereAprobar) {
        Object.assign(data, { resultadoCierre: null, fechaCierre: null, cerradoPor: null });
      }
      await tx.expedienteJuridico.update({ where: { id }, data });
      await tx.actuacionJuridica.create({ data: { condominioId, expedienteId: id, tipo: 'CAMBIO_ESTADO', fecha: fechaDb(hoy), descripcion: `Estado: ${e.estado} → ${dto.estado}. Motivo: ${dto.motivo}`, autorId: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'juridico.estado_cambiado', objetoTipo: 'expediente_juridico', objetoId: id, condominioId, antes: { estado: e.estado }, despues: { estado: dto.estado, motivo: dto.motivo, ...(dto.tratamientoPendientes ? { tratamientoPendientes: true } : {}) } });
      return { id, estado: dto.estado };
    });
  }

  // ───────────────────────────── Actuaciones y obligaciones ─────────────────────────────

  async registrarActuacion(id: string, dto: CrearActuacion) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.expediente(tx, id);
      const a = await tx.actuacionJuridica.create({ data: { condominioId, expedienteId: id, tipo: dto.tipo as never, fecha: fechaDb(dto.fecha), descripcion: dto.descripcion, radicado: dto.radicado ?? null, autorId: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'juridico.actuacion_registrada', objetoTipo: 'actuacion_juridica', objetoId: a.id, condominioId, despues: { expedienteId: id, tipo: a.tipo } });
      return { ...a, fecha: iso(a.fecha) };
    });
  }

  async crearObligacion(id: string, dto: CrearObligacion) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const e = await this.expediente(tx, id);
      if (bloqueaObligaciones.has(e.estado)) throw new ConflictException('El expediente está cerrado; reábralo para registrar compromisos.');
      const rel = await this.validarRelaciones(tx, { responsableId: dto.responsableId });
      const o = await tx.obligacionJuridica.create({ data: { condominioId, expedienteId: id, titulo: dto.titulo, descripcion: dto.descripcion ?? null, responsableId: rel.responsable?.id ?? null, responsable: rel.responsable?.nombre ?? null, fechaLimite: dto.fechaLimite ? fechaDb(dto.fechaLimite) : null, confirmada: dto.confirmada, prioridad: dto.prioridad, creadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'juridico.obligacion_creada', objetoTipo: 'obligacion_juridica', objetoId: o.id, condominioId, despues: { expedienteId: id, fechaLimite: dto.fechaLimite ?? null, confirmada: dto.confirmada } });
      return { ...o, fechaLimite: iso(o.fechaLimite) };
    });
  }

  async actualizarObligacion(expedienteId: string, obligacionId: string, dto: ActualizarObligacion) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.expediente(tx, expedienteId);
      const antes = await tx.obligacionJuridica.findFirst({ where: { condominioId, expedienteId, id: obligacionId } });
      if (!antes) throw new NotFoundException('No se encontró el compromiso.');
      if (antes.estado === 'CUMPLIDA' || antes.estado === 'CANCELADA') throw new ConflictException('El compromiso ya está resuelto y no admite cambios.');
      const cierra = dto.estado === 'CUMPLIDA' || dto.estado === 'CANCELADA';
      const evidencia = dto.evidenciaCumplimiento?.trim();
      if (cierra && (!evidencia || evidencia.length < 3)) throw new BadRequestException('Para cumplir o cancelar indique la evidencia o la justificación.');
      const rel = 'responsableId' in dto && dto.responsableId ? await this.validarRelaciones(tx, { responsableId: dto.responsableId }) : null;
      const { responsableId, fechaLimite, ...campos } = dto;
      const data: Prisma.ObligacionJuridicaUncheckedUpdateInput = { ...campos };
      if ('responsableId' in dto) { data.responsableId = responsableId ? (rel?.responsable?.id ?? null) : null; data.responsable = responsableId ? (rel?.responsable?.nombre ?? null) : null; }
      if ('fechaLimite' in dto) data.fechaLimite = fechaLimite ? fechaDb(fechaLimite) : null;
      if (evidencia !== undefined) data.evidenciaCumplimiento = evidencia || null;
      if (dto.estado === 'CUMPLIDA') data.cumplidaEn = new Date();
      const o = await tx.obligacionJuridica.update({ where: { id: obligacionId }, data });
      const accion = dto.estado === 'CUMPLIDA' ? 'juridico.obligacion_cumplida' : dto.confirmada === true && !antes.confirmada ? 'juridico.vencimiento_confirmado' : 'juridico.obligacion_actualizada';
      await this.auditoria.registrar(tx, { accion, objetoTipo: 'obligacion_juridica', objetoId: obligacionId, condominioId, antes: { estado: antes.estado, confirmada: antes.confirmada }, despues: { campos: Object.keys(dto), estado: o.estado, confirmada: o.confirmada } });
      return { ...o, fechaLimite: iso(o.fechaLimite) };
    });
  }

  // ───────────────────────────── Agenda, tablero y reportes ─────────────────────────────

  async agenda(dias: number) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const obligaciones = await tx.obligacionJuridica.findMany({
        where: { condominioId, estado: { in: [...ABIERTAS] }, fechaLimite: { not: null }, expediente: this.visibilidad() },
        orderBy: [{ fechaLimite: 'asc' }, { createdAt: 'asc' }],
        include: { expediente: { select: { id: true, numero: true, asunto: true } } },
      });
      return obligaciones.flatMap((o) => {
        const estadoVencimiento = clasificarVencimiento(iso(o.fechaLimite), hoy, dias);
        if (estadoVencimiento !== 'VENCIDA' && estadoVencimiento !== 'PROXIMA') return [];
        return [{ id: o.id, titulo: o.titulo, fechaLimite: iso(o.fechaLimite), estadoVencimiento, confirmada: o.confirmada, prioridad: o.prioridad, responsable: o.responsable, expedienteId: o.expediente.id, codigo: codigoExpedienteJuridico(o.expediente.numero), asunto: o.expediente.asunto }];
      });
    });
  }

  async tablero() {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const lista = await tx.expedienteJuridico.findMany({
        where: this.visibilidad(),
        select: {
          estado: true, tipo: true,
          asignaciones: { where: { fin: null }, select: { abogado: { select: { id: true, nombre: true } } } },
          obligaciones: { where: { estado: { in: [...ABIERTAS] } }, select: { fechaLimite: true } },
        },
      });
      const porEstado = Object.fromEntries(ESTADOS_EXPEDIENTE_JURIDICO.map((s) => [s, 0])) as Record<string, number>;
      const porTipo = Object.fromEntries(TIPOS_EXPEDIENTE_JURIDICO.map((s) => [s, 0])) as Record<string, number>;
      const porAbogado = new Map<string, { abogadoId: string; nombre: string; activos: number }>();
      let vencidas = 0; let proximas = 0;
      for (const e of lista) {
        porEstado[e.estado] = (porEstado[e.estado] ?? 0) + 1;
        porTipo[e.tipo] = (porTipo[e.tipo] ?? 0) + 1;
        if (e.estado !== 'CERRADO' && e.estado !== 'ARCHIVADO') {
          for (const a of e.asignaciones) {
            const f = porAbogado.get(a.abogado.id) ?? { abogadoId: a.abogado.id, nombre: a.abogado.nombre, activos: 0 };
            f.activos += 1; porAbogado.set(a.abogado.id, f);
          }
        }
        for (const o of e.obligaciones) {
          const c = clasificarVencimiento(iso(o.fechaLimite), hoy);
          if (c === 'VENCIDA') vencidas += 1; else if (c === 'PROXIMA') proximas += 1;
        }
      }
      return { total: lista.length, porEstado, porTipo, porAbogado: [...porAbogado.values()].sort((a, b) => b.activos - a.activos || a.nombre.localeCompare(b.nombre, 'es')), vencidas, proximas };
    });
  }

  async listadoExcel(f: Filtros): Promise<Buffer> {
    const { condominioId } = ctx();
    const filas = await this.prisma.withTenant(condominioId, async (tx) => {
      const r = await this.filas(tx, f);
      await this.auditoria.registrar(tx, { accion: 'juridico.listado_exportado', objetoTipo: 'expediente_juridico', condominioId, despues: { filas: r.length, filtros: Object.keys(f).filter((k) => f[k as keyof Filtros] !== undefined) } });
      return r;
    });
    const hoja = XLSX.utils.json_to_sheet(filas.map((e) => ({
      'Código': e.codigo, 'Tipo': e.tipo, 'Asunto': e.asunto, 'Estado': e.estado, 'Prioridad': e.prioridad, 'Apertura': e.fechaApertura,
      'Radicado': e.radicado ?? '', 'Autoridad': e.autoridad ?? '', 'Abogado vigente': e.abogadoVigente?.nombre ?? '', 'Unidad': e.unidad ?? '', 'Propietario': e.propietario ?? '',
      'Compromisos abiertos': e.obligacionesAbiertas, 'Compromisos vencidos': e.obligacionesVencidas,
    })));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Expedientes');
    return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
