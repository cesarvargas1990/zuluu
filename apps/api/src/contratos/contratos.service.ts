import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CATEGORIA_CONTRATO_FIRMADO, clasificarVencimientoContrato, estadoEfectivoContrato, evaluarTransicionContrato, fechasAlerta,
  generarFechasOcurrencia, type EstadoContrato,
} from '@zulu/shared';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Mailer } from '../auth/mailer';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota, parsearValor } from '../recaudos/recaudos.reglas';
import type { ActualizarContrato, CrearContrato, CrearGarantia, CrearNovedad, CrearObligacion, Filtros } from './contratos.dto';

type Tx = Prisma.TransactionClient;
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const fechaDb = (s: string) => new Date(`${s}T12:00:00.000Z`);
const dec = (v: unknown) => parsearValor(v)!;
const cerrados = new Set<EstadoContrato>(['TERMINADO', 'ARCHIVADO']);
const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId };
};

@Injectable()
export class ContratosService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService, private readonly mailer: Mailer) {}

  private async contrato(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const c = await tx.contrato.findFirst({ where: { condominioId, id } });
    if (!c) throw new NotFoundException('No se encontró el contrato.');
    return c;
  }

  private async miembro(tx: Tx, usuarioId: string) {
    const { condominioId } = ctx();
    const m = await tx.membresia.findFirst({ where: { condominioId, usuarioId, activo: true, usuario: { activo: true } }, select: { usuario: { select: { id: true, nombre: true, email: true } } } });
    if (!m) throw new NotFoundException('La persona no tiene membresía activa en esta copropiedad.');
    return m.usuario;
  }

  private async proveedorActivo(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const p = await tx.proveedor.findFirst({ where: { condominioId, id } });
    if (!p) throw new NotFoundException('No se encontró el proveedor en esta copropiedad.');
    if (!p.activo) throw new ConflictException('El proveedor está inactivo.');
    return p;
  }

  private validarFechas(inicio: string, fin: string, preaviso?: string | null) {
    if (fin <= inicio) throw new BadRequestException('La fecha final debe ser posterior a la inicial');
    if (preaviso && (preaviso < inicio || preaviso > fin)) throw new BadRequestException('El preaviso debe estar entre el inicio y el fin');
  }

  // ───────────────────────────── Proveedores ─────────────────────────────

  async listarProveedores() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.proveedor.findMany({ where: { condominioId }, orderBy: { nombre: 'asc' }, include: { _count: { select: { contratos: true } } } });
      return filas.map(({ _count, ...p }) => ({ ...p, contratos: _count.contratos }));
    });
  }

  async crearProveedor(dto: { nombre: string; nit: string; correo?: string; telefono?: string | null }) {
    const { condominioId, usuarioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        if (await tx.proveedor.findFirst({ where: { condominioId, nit: dto.nit }, select: { id: true } })) throw new ConflictException('Ya existe un proveedor con ese NIT.');
        const p = await tx.proveedor.create({ data: { condominioId, nombre: dto.nombre, nit: dto.nit, correo: dto.correo ?? null, telefono: dto.telefono ?? null, creadoPor: usuarioId } });
        await this.auditoria.registrar(tx, { accion: 'proveedor.creado', objetoTipo: 'proveedor', objetoId: p.id, condominioId, despues: { nit: p.nit } });
        return p;
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe un proveedor con ese NIT.');
      throw e;
    }
  }

  async actualizarProveedor(id: string, dto: { nombre?: string; correo?: string | null; telefono?: string | null; activo?: boolean }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const antes = await tx.proveedor.findFirst({ where: { condominioId, id } });
      if (!antes) throw new NotFoundException('No se encontró el proveedor.');
      const p = await tx.proveedor.update({ where: { id }, data: dto });
      await this.auditoria.registrar(tx, { accion: 'proveedor.actualizado', objetoTipo: 'proveedor', objetoId: id, condominioId, antes: { activo: antes.activo }, despues: { campos: Object.keys(dto), activo: p.activo } });
      return p;
    });
  }

  // ───────────────────────────── Contratos ─────────────────────────────

  async crear(dto: CrearContrato) {
    const { condominioId, usuarioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const proveedor = await this.proveedorActivo(tx, dto.proveedorId);
        if (dto.supervisorId) await this.miembro(tx, dto.supervisorId);
        if (dto.expedienteJuridicoId && !(await tx.expedienteJuridico.findFirst({ where: { condominioId, id: dto.expedienteJuridicoId }, select: { id: true } }))) {
          throw new NotFoundException('El expediente jurídico no existe en esta copropiedad.');
        }
        if (await tx.contrato.findFirst({ where: { condominioId, numero: dto.numero }, select: { id: true } })) throw new ConflictException('Ya existe un contrato con ese número.');
        const digital = await tx.expedienteDigital.create({ data: {
          condominioId, area: '03', codigo: dto.numero, titulo: `${dto.numero} · ${proveedor.nombre}`, asunto: dto.objeto.slice(0, 2000), confidencial: false, creadoPor: usuarioId,
          responsableId: dto.supervisorId ?? null,
        } });
        const c = await tx.contrato.create({ data: {
          condominioId, numero: dto.numero, proveedorId: proveedor.id, objeto: dto.objeto, valor: dec(dto.valor), fechaInicio: fechaDb(dto.fechaInicio), fechaFin: fechaDb(dto.fechaFin),
          fechaPreaviso: dto.fechaPreaviso ? fechaDb(dto.fechaPreaviso) : null, supervisorId: dto.supervisorId ?? null, condicionesPago: dto.condicionesPago ?? null,
          anticipaciones: dto.anticipaciones ?? [60, 30, 15, 7], expedienteDigitalId: digital.id, expedienteJuridicoId: dto.expedienteJuridicoId ?? null, creadoPor: usuarioId,
        } });
        await this.auditoria.registrar(tx, { accion: 'contrato.creado', objetoTipo: 'contrato', objetoId: c.id, condominioId, despues: { numero: c.numero, proveedorId: proveedor.id, valor: c.valor.toString() } });
        return { id: c.id, numero: c.numero, estado: c.estado, expedienteDigitalId: digital.id, mensaje: 'Contrato registrado' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe un contrato con ese número.');
      throw e;
    }
  }

  async actualizar(id: string, dto: ActualizarContrato) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.contrato(tx, id);
      if (c.estado !== 'BORRADOR') throw new ConflictException('Solo se edita un borrador; los cambios posteriores se hacen con un otrosí.');
      this.validarFechas(dto.fechaInicio ?? iso(c.fechaInicio)!, dto.fechaFin ?? iso(c.fechaFin)!, 'fechaPreaviso' in dto ? dto.fechaPreaviso : iso(c.fechaPreaviso));
      if (dto.proveedorId) await this.proveedorActivo(tx, dto.proveedorId);
      if (dto.supervisorId) await this.miembro(tx, dto.supervisorId);
      const { valor, fechaInicio, fechaFin, fechaPreaviso, ...resto } = dto;
      await tx.contrato.update({ where: { id }, data: {
        ...resto,
        ...(valor !== undefined ? { valor: dec(valor) } : {}),
        ...(fechaInicio ? { fechaInicio: fechaDb(fechaInicio) } : {}),
        ...(fechaFin ? { fechaFin: fechaDb(fechaFin) } : {}),
        ...('fechaPreaviso' in dto ? { fechaPreaviso: fechaPreaviso ? fechaDb(fechaPreaviso) : null } : {}),
      } });
      await this.auditoria.registrar(tx, { accion: 'contrato.actualizado', objetoTipo: 'contrato', objetoId: id, condominioId, despues: { campos: Object.keys(dto) } });
      return { id };
    });
  }

  private async cambiar(tx: Tx, c: { id: string; estado: EstadoContrato }, hacia: EstadoContrato, accion: string, extra: Prisma.ContratoUpdateInput = {}) {
    const { condominioId } = ctx();
    if (!evaluarTransicionContrato(c.estado, hacia)) throw new ConflictException(`No se puede pasar de ${c.estado} a ${hacia}.`);
    await tx.contrato.update({ where: { id: c.id }, data: { estado: hacia, ...extra } });
    await this.auditoria.registrar(tx, { accion, objetoTipo: 'contrato', objetoId: c.id, condominioId, antes: { estado: c.estado }, despues: { estado: hacia } });
  }

  private async novedad(tx: Tx, contratoId: string, tipo: string, motivo: string, extra: { estadoAprobacion?: string; cambios?: Prisma.InputJsonValue; versionResultante?: number } = {}) {
    const { condominioId, usuarioId } = ctx();
    return tx.contratoNovedad.create({ data: { condominioId, contratoId, tipo, fecha: fechaDb(hoyEnBogota()), motivo, autorId: usuarioId, ...extra } });
  }

  async activar(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.contrato(tx, id);
      if (c.estado !== 'BORRADOR') throw new ConflictException('Solo se activa un contrato en borrador.');
      if (!c.supervisorId) throw new ConflictException('Asigne un supervisor antes de activar el contrato.');
      const firmado = await tx.documentoDigital.count({ where: { condominioId, expedienteId: c.expedienteDigitalId, categoria: CATEGORIA_CONTRATO_FIRMADO, versiones: { some: {} } } });
      if (!firmado) throw new ConflictException('Adjunte contrato firmado');
      await this.cambiar(tx, c, 'VIGENTE', 'contrato.activado');
      await tx.contratoVersion.create({ data: { condominioId, contratoId: id, version: c.version, valor: c.valor, fechaInicio: c.fechaInicio, fechaFin: c.fechaFin, fechaPreaviso: c.fechaPreaviso, condicionesPago: c.condicionesPago, creadoPor: usuarioId } });
      return { id, estado: 'VIGENTE' };
    });
  }

  async cambiarEstado(id: string, hacia: EstadoContrato, motivo: string) {
    const { condominioId } = ctx();
    if (hacia !== 'SUSPENDIDO' && hacia !== 'VIGENTE') throw new BadRequestException('Use las acciones de activar, terminar o archivar.');
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.contrato(tx, id);
      if (c.estado === 'BORRADOR') throw new ConflictException('Active el contrato antes de suspenderlo.');
      await this.cambiar(tx, c, hacia, 'contrato.estado_cambiado');
      await this.novedad(tx, id, hacia === 'SUSPENDIDO' ? 'SUSPENSION' : 'REANUDACION', motivo);
      return { id, estado: hacia };
    });
  }

  async terminar(id: string, dto: { acta: string; excepcion?: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.contrato(tx, id);
      if (c.estado !== 'VIGENTE' && c.estado !== 'SUSPENDIDO') throw new ConflictException('Solo se termina un contrato vigente o suspendido.');
      const pendientes = await tx.contratoOcurrencia.count({ where: { condominioId, estado: { not: 'CUMPLIDA' }, obligacion: { contratoId: id, activa: true } } })
        + await tx.contratoNovedad.count({ where: { condominioId, contratoId: id, estadoAprobacion: 'PENDIENTE' } });
      if (pendientes > 0 && !dto.excepcion) throw new ConflictException(`Existen obligaciones pendientes (${pendientes}). Resuélvalas o registre una excepción motivada.`);
      await this.cambiar(tx, c, 'TERMINADO', 'contrato.terminado', { actaCierre: dto.acta, excepcionCierre: pendientes > 0 ? dto.excepcion : null, fechaCierre: fechaDb(hoyEnBogota()), cerradoPor: usuarioId });
      await this.novedad(tx, id, 'TERMINACION', dto.excepcion && pendientes > 0 ? `${dto.acta} · Excepción: ${dto.excepcion}` : dto.acta);
      return { id, estado: 'TERMINADO', pendientes };
    });
  }

  async archivar(id: string, motivo: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.contrato(tx, id);
      await this.cambiar(tx, c, 'ARCHIVADO', 'contrato.archivado');
      await this.novedad(tx, id, 'ARCHIVO', motivo);
      return { id, estado: 'ARCHIVADO' };
    });
  }

  // ───────────────────────────── Obligaciones ─────────────────────────────

  private async generar(tx: Tx, obligacion: { id: string; frecuencia: string; fechaInicio: Date; fechaFin: Date | null }, finContrato: Date) {
    const { condominioId } = ctx();
    const fin = obligacion.fechaFin && obligacion.fechaFin < finContrato ? obligacion.fechaFin : finContrato;
    const fechas = generarFechasOcurrencia(obligacion.frecuencia as 'UNICA', iso(obligacion.fechaInicio)!, iso(fin)!);
    if (!fechas.length) return 0;
    const r = await tx.contratoOcurrencia.createMany({ data: fechas.map((f) => ({ condominioId, obligacionId: obligacion.id, fechaLimite: fechaDb(f) })), skipDuplicates: true });
    return r.count;
  }

  async crearObligacion(id: string, dto: CrearObligacion) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.contrato(tx, id);
      if (cerrados.has(c.estado)) throw new ConflictException('El contrato ya está cerrado.');
      if (dto.responsableId) await this.miembro(tx, dto.responsableId);
      const o = await tx.contratoObligacion.create({ data: { condominioId, contratoId: id, parte: dto.parte, descripcion: dto.descripcion, frecuencia: dto.frecuencia, responsableId: dto.responsableId ?? null, fechaInicio: fechaDb(dto.fechaInicio), fechaFin: dto.fechaFin ? fechaDb(dto.fechaFin) : null, creadoPor: usuarioId } });
      const n = await this.generar(tx, o, c.fechaFin);
      await this.auditoria.registrar(tx, { accion: 'contrato.obligacion_creada', objetoTipo: 'contrato_obligacion', objetoId: o.id, condominioId, despues: { contratoId: id, frecuencia: o.frecuencia, parte: o.parte, ocurrencias: n } });
      return { id: o.id, ocurrencias: n };
    });
  }

  async regenerarOcurrencias(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.contrato(tx, id);
      if (cerrados.has(c.estado)) throw new ConflictException('El contrato ya está cerrado.');
      let nuevas = 0;
      for (const o of await tx.contratoObligacion.findMany({ where: { condominioId, contratoId: id, activa: true } })) nuevas += await this.generar(tx, o, c.fechaFin);
      return { nuevas };
    });
  }

  private async ocurrencia(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const o = await tx.contratoOcurrencia.findFirst({ where: { condominioId, id }, include: { obligacion: { select: { contratoId: true } } } });
    if (!o) throw new NotFoundException('No se encontró la obligación.');
    return o;
  }

  async registrarEvidencia(id: string, evidencia: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const o = await this.ocurrencia(tx, id);
      if (o.estado === 'CUMPLIDA') throw new ConflictException('El cumplimiento ya fue aprobado.');
      await tx.contratoOcurrencia.update({ where: { id }, data: { evidencia, estado: 'EVIDENCIADA', evidenciadaPor: usuarioId, evidenciadaEn: new Date() } });
      await this.auditoria.registrar(tx, { accion: 'contrato.evidencia_registrada', objetoTipo: 'contrato_ocurrencia', objetoId: id, condominioId, despues: { contratoId: o.obligacion.contratoId } });
      return { id, estado: 'EVIDENCIADA' };
    });
  }

  async aprobarCumplimiento(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const o = await this.ocurrencia(tx, id);
      if (o.estado === 'CUMPLIDA') throw new ConflictException('El cumplimiento ya fue aprobado.');
      if (o.estado !== 'EVIDENCIADA') throw new ConflictException('Registre la evidencia antes de aprobar el cumplimiento.');
      await tx.contratoOcurrencia.update({ where: { id }, data: { estado: 'CUMPLIDA', aprobadoPor: usuarioId, aprobadoEn: new Date() } });
      await this.auditoria.registrar(tx, { accion: 'contrato.cumplimiento_aprobado', objetoTipo: 'contrato_ocurrencia', objetoId: id, condominioId, despues: { contratoId: o.obligacion.contratoId } });
      return { id, estado: 'CUMPLIDA' };
    });
  }

  // ───────────────────────────── Garantías ─────────────────────────────

  async crearGarantia(id: string, dto: CrearGarantia) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.contrato(tx, id);
      if (c.estado === 'ARCHIVADO') throw new ConflictException('El contrato está archivado.');
      const g = await tx.contratoGarantia.create({ data: { condominioId, contratoId: id, tipo: dto.tipo, numero: dto.numero, entidad: dto.entidad ?? null, fechaInicio: fechaDb(dto.fechaInicio), fechaFin: fechaDb(dto.fechaFin), creadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'contrato.garantia_creada', objetoTipo: 'contrato_garantia', objetoId: g.id, condominioId, despues: { contratoId: id, tipo: g.tipo, fechaFin: dto.fechaFin } });
      return { id: g.id };
    });
  }

  async revisarGarantia(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const g = await tx.contratoGarantia.findFirst({ where: { condominioId, id } });
      if (!g) throw new NotFoundException('No se encontró la garantía.');
      await tx.contratoGarantia.update({ where: { id }, data: { revisada: true } });
      await this.auditoria.registrar(tx, { accion: 'contrato.garantia_revisada', objetoTipo: 'contrato_garantia', objetoId: id, condominioId });
      return { id, revisada: true };
    });
  }

  // ───────────────────────────── Novedades y otrosíes ─────────────────────────────

  async crearNovedad(id: string, dto: CrearNovedad) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await this.contrato(tx, id);
      if (c.estado === 'ARCHIVADO' || c.estado === 'BORRADOR') throw new ConflictException('Registre novedades en contratos activos o terminados.');
      let cambios: Prisma.InputJsonValue | undefined;
      if (dto.tipo === 'OTROSI') {
        const k = dto.cambios!;
        this.validarFechas(iso(c.fechaInicio)!, k.fechaFin ?? iso(c.fechaFin)!, 'fechaPreaviso' in k ? k.fechaPreaviso : iso(c.fechaPreaviso));
        cambios = { ...(k.valor !== undefined ? { valor: dec(k.valor).toString() } : {}), ...(k.fechaFin ? { fechaFin: k.fechaFin } : {}), ...('fechaPreaviso' in k ? { fechaPreaviso: k.fechaPreaviso ?? null } : {}), ...(k.condicionesPago !== undefined ? { condicionesPago: k.condicionesPago } : {}) };
      }
      const n = await this.novedad(tx, id, dto.tipo, dto.motivo, { estadoAprobacion: dto.tipo === 'OTROSI' ? 'PENDIENTE' : 'NO_APLICA', cambios });
      await this.auditoria.registrar(tx, { accion: 'contrato.novedad_registrada', objetoTipo: 'contrato_novedad', objetoId: n.id, condominioId, despues: { contratoId: id, tipo: dto.tipo } });
      return { id: n.id, estadoAprobacion: n.estadoAprobacion };
    });
  }

  private async novedadPendiente(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const n = await tx.contratoNovedad.findFirst({ where: { condominioId, id } });
    if (!n) throw new NotFoundException('No se encontró la novedad.');
    if (n.tipo !== 'OTROSI' || n.estadoAprobacion !== 'PENDIENTE') throw new ConflictException('La novedad no está pendiente de aprobación.');
    return n;
  }

  async aprobarNovedad(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const n = await this.novedadPendiente(tx, id);
      const c = await this.contrato(tx, n.contratoId);
      if (cerrados.has(c.estado)) throw new ConflictException('El contrato ya está cerrado.');
      const k = (n.cambios ?? {}) as { valor?: string; fechaFin?: string; fechaPreaviso?: string | null; condicionesPago?: string };
      const fin = k.fechaFin ?? iso(c.fechaFin)!;
      const preaviso = 'fechaPreaviso' in k ? k.fechaPreaviso : iso(c.fechaPreaviso);
      this.validarFechas(iso(c.fechaInicio)!, fin, preaviso);
      const version = c.version + 1;
      const actualizado = await tx.contrato.update({ where: { id: c.id }, data: {
        version, fechaFin: fechaDb(fin), fechaPreaviso: preaviso ? fechaDb(preaviso) : null,
        ...(k.valor !== undefined ? { valor: dec(k.valor) } : {}), ...(k.condicionesPago !== undefined ? { condicionesPago: k.condicionesPago } : {}),
      } });
      await tx.contratoVersion.create({ data: { condominioId, contratoId: c.id, version, valor: actualizado.valor, fechaInicio: actualizado.fechaInicio, fechaFin: actualizado.fechaFin, fechaPreaviso: actualizado.fechaPreaviso, condicionesPago: actualizado.condicionesPago, novedadId: n.id, creadoPor: usuarioId } });
      await tx.contratoNovedad.update({ where: { id }, data: { estadoAprobacion: 'APROBADA', versionResultante: version, aprobadoPor: usuarioId } });
      let nuevas = 0;
      for (const o of await tx.contratoObligacion.findMany({ where: { condominioId, contratoId: c.id, activa: true } })) nuevas += await this.generar(tx, o, actualizado.fechaFin);
      await this.auditoria.registrar(tx, { accion: 'contrato.otrosi_aprobado', objetoTipo: 'contrato_novedad', objetoId: id, condominioId, antes: { version: c.version, fechaFin: iso(c.fechaFin), valor: c.valor.toString() }, despues: { version, fechaFin: fin, valor: actualizado.valor.toString(), ocurrenciasNuevas: nuevas } });
      return { id, version };
    });
  }

  async rechazarNovedad(id: string, motivo: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const n = await this.novedadPendiente(tx, id);
      await tx.contratoNovedad.update({ where: { id }, data: { estadoAprobacion: 'RECHAZADA', aprobadoPor: usuarioId, cambios: { ...((n.cambios ?? {}) as object), rechazo: motivo } } });
      await this.auditoria.registrar(tx, { accion: 'contrato.otrosi_rechazado', objetoTipo: 'contrato_novedad', objetoId: id, condominioId, despues: { motivo } });
      return { id, estadoAprobacion: 'RECHAZADA' };
    });
  }

  // ───────────────────────────── Consulta ─────────────────────────────

  private async filas(tx: Tx, f: Filtros) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    const filas = await tx.contrato.findMany({
      where: {
        condominioId, ...(f.estado ? { estado: f.estado } : {}), ...(f.proveedorId ? { proveedorId: f.proveedorId } : {}),
        ...(f.buscar ? { OR: [{ numero: { contains: f.buscar, mode: 'insensitive' } }, { objeto: { contains: f.buscar, mode: 'insensitive' } }, { proveedor: { nombre: { contains: f.buscar, mode: 'insensitive' } } }] } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: { proveedor: { select: { nombre: true } }, supervisor: { select: { nombre: true } } },
    });
    return filas.map((c) => ({
      id: c.id, numero: c.numero, proveedorId: c.proveedorId, proveedor: c.proveedor.nombre, objeto: c.objeto, valor: c.valor.toString(), moneda: c.moneda,
      fechaInicio: iso(c.fechaInicio)!, fechaFin: iso(c.fechaFin)!, estado: c.estado, estadoEfectivo: estadoEfectivoContrato(c.estado, iso(c.fechaFin)!, hoy),
      supervisor: c.supervisor?.nombre ?? null, version: c.version, vencimiento: clasificarVencimientoContrato(iso(c.fechaFin), hoy),
    }));
  }

  async listar(f: Filtros) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, (tx) => this.filas(tx, f));
  }

  async detalle(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.contrato.findFirst({
        where: { condominioId, id },
        include: {
          proveedor: { select: { id: true, nombre: true, nit: true, correo: true } }, supervisor: { select: { id: true, nombre: true } },
          versiones: { orderBy: { version: 'asc' } }, garantias: { orderBy: { fechaFin: 'asc' } }, novedades: { orderBy: { createdAt: 'asc' } },
          alertas: { orderBy: { createdAt: 'desc' } },
          obligaciones: { orderBy: { createdAt: 'asc' }, include: { ocurrencias: { orderBy: { fechaLimite: 'asc' } } } },
        },
      });
      if (!c) throw new NotFoundException('No se encontró el contrato.');
      const hoy = hoyEnBogota();
      const documentos = await tx.documentoDigital.findMany({ where: { condominioId, expedienteId: c.expedienteDigitalId }, orderBy: { createdAt: 'asc' }, select: { id: true, nombre: true, categoria: true, _count: { select: { versiones: true } } } });
      return {
        id: c.id, numero: c.numero, objeto: c.objeto, valor: c.valor.toString(), moneda: c.moneda, estado: c.estado,
        estadoEfectivo: estadoEfectivoContrato(c.estado, iso(c.fechaFin)!, hoy), version: c.version,
        fechaInicio: iso(c.fechaInicio), fechaFin: iso(c.fechaFin), fechaPreaviso: iso(c.fechaPreaviso), condicionesPago: c.condicionesPago, anticipaciones: c.anticipaciones,
        proveedor: c.proveedor, supervisor: c.supervisor, expedienteDigitalId: c.expedienteDigitalId, expedienteJuridicoId: c.expedienteJuridicoId,
        actaCierre: c.actaCierre, excepcionCierre: c.excepcionCierre, fechaCierre: iso(c.fechaCierre),
        versiones: c.versiones.map((v) => ({ version: v.version, valor: v.valor.toString(), fechaInicio: iso(v.fechaInicio), fechaFin: iso(v.fechaFin), fechaPreaviso: iso(v.fechaPreaviso), condicionesPago: v.condicionesPago, novedadId: v.novedadId, creadoEn: v.createdAt })),
        obligaciones: c.obligaciones.map((o) => ({
          id: o.id, parte: o.parte, descripcion: o.descripcion, frecuencia: o.frecuencia, responsableId: o.responsableId, fechaInicio: iso(o.fechaInicio), fechaFin: iso(o.fechaFin),
          ocurrencias: o.ocurrencias.map((x) => ({ id: x.id, fechaLimite: iso(x.fechaLimite)!, estado: x.estado, evidencia: x.evidencia, aprobadoPor: x.aprobadoPor, vencimiento: x.estado === 'CUMPLIDA' ? 'EN_PLAZO' : clasificarVencimientoContrato(iso(x.fechaLimite), hoy, 7) })),
        })),
        garantias: c.garantias.map((g) => ({ id: g.id, tipo: g.tipo, numero: g.numero, entidad: g.entidad, fechaInicio: iso(g.fechaInicio), fechaFin: iso(g.fechaFin), revisada: g.revisada, vencimiento: clasificarVencimientoContrato(iso(g.fechaFin), hoy) })),
        novedades: c.novedades.map((n) => ({ id: n.id, tipo: n.tipo, fecha: iso(n.fecha), motivo: n.motivo, estadoAprobacion: n.estadoAprobacion, cambios: n.cambios, versionResultante: n.versionResultante, autorId: n.autorId })),
        alertas: c.alertas.map((a) => ({ id: a.id, tipo: a.tipo, diasAntes: a.diasAntes, fechaProgramada: iso(a.fechaProgramada), estado: a.estado, detalle: a.detalle })),
        documentos: documentos.map((d) => ({ id: d.id, nombre: d.nombre, categoria: d.categoria, versiones: d._count.versiones })),
      };
    });
  }

  async tablero() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await this.filas(tx, {});
      const porEstado: Record<string, number> = { BORRADOR: 0, VIGENTE: 0, VENCIDO: 0, SUSPENDIDO: 0, TERMINADO: 0, ARCHIVADO: 0 };
      let valorVigente = new Prisma.Decimal(0);
      let porVencer = 0;
      for (const f of filas) {
        porEstado[f.estadoEfectivo] = (porEstado[f.estadoEfectivo] ?? 0) + 1;
        if (f.estadoEfectivo === 'VIGENTE') {
          valorVigente = valorVigente.plus(f.valor);
          if (f.vencimiento === 'PROXIMO') porVencer += 1;
        }
      }
      const hoy = fechaDb(hoyEnBogota());
      const abiertas = { condominioId, estado: { not: 'CUMPLIDA' as const }, obligacion: { activa: true, contrato: { estado: { in: ['VIGENTE', 'SUSPENDIDO'] as EstadoContrato[] } } } };
      const [obligacionesPendientes, obligacionesVencidas, cumplidas, total] = await Promise.all([
        tx.contratoOcurrencia.count({ where: abiertas }),
        tx.contratoOcurrencia.count({ where: { ...abiertas, fechaLimite: { lt: hoy } } }),
        tx.contratoOcurrencia.count({ where: { condominioId, estado: 'CUMPLIDA' } }),
        tx.contratoOcurrencia.count({ where: { condominioId } }),
      ]);
      return {
        total: filas.length, porEstado, vigentes: porEstado.VIGENTE, vencidos: porEstado.VENCIDO, valorVigente: valorVigente.toString(), porVencer,
        obligacionesPendientes, obligacionesVencidas, cumplimiento: total ? Math.round((cumplidas / total) * 100) : null,
      };
    });
  }

  /** Vencimientos de contratos activos: contrato, preaviso, garantías y obligaciones vencidas o próximas (≤ 30 días). */
  async agenda() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => this.itemsAgenda(tx));
  }

  private async itemsAgenda(tx: Tx) {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    const contratos = await tx.contrato.findMany({
      where: { condominioId, estado: { in: ['VIGENTE', 'SUSPENDIDO'] } },
      include: {
        garantias: true,
        obligaciones: { where: { activa: true }, select: { descripcion: true, ocurrencias: { where: { estado: { not: 'CUMPLIDA' } }, select: { id: true, fechaLimite: true } } } },
      },
    });
    type Item = { tipo: 'VENCIMIENTO_CONTRATO' | 'PREAVISO' | 'GARANTIA' | 'OBLIGACION'; contratoId: string; numero: string; referenciaId: string; fecha: string; descripcion: string; vencimiento: ReturnType<typeof clasificarVencimientoContrato>; anticipaciones: number[]; supervisorId: string | null };
    const items: Item[] = [];
    const agregar = (c: (typeof contratos)[number], tipo: Item['tipo'], referenciaId: string, fecha: Date | null, descripcion: string, anticipaciones = c.anticipaciones) => {
      const f = iso(fecha);
      if (!f) return;
      const vencimiento = clasificarVencimientoContrato(f, hoy);
      if (vencimiento === 'VENCIDO' || vencimiento === 'PROXIMO') items.push({ tipo, contratoId: c.id, numero: c.numero, referenciaId, fecha: f, descripcion, vencimiento, anticipaciones, supervisorId: c.supervisorId });
    };
    for (const c of contratos) {
      agregar(c, 'VENCIMIENTO_CONTRATO', c.id, c.fechaFin, `Vence el contrato ${c.numero}`);
      agregar(c, 'PREAVISO', c.id, c.fechaPreaviso, `Preaviso del contrato ${c.numero}`);
      for (const g of c.garantias) agregar(c, 'GARANTIA', g.id, g.fechaFin, `${g.tipo === 'POLIZA' ? 'Póliza' : 'Garantía'} ${g.numero}`);
      for (const o of c.obligaciones) for (const x of o.ocurrencias) agregar(c, 'OBLIGACION', x.id, x.fechaLimite, o.descripcion, [Math.min(...c.anticipaciones)]);
    }
    return items.sort((a, b) => a.fecha.localeCompare(b.fecha));
  }

  // ───────────────────────────── Alertas ─────────────────────────────

  /**
   * Crea y envía las alertas que ya corresponden (la anticipación más cercana ya cumplida de cada vencimiento próximo).
   * Idempotente: una alerta enviada no se repite; una fallida se reintenta. Nunca cambia el contrato.
   */
  async procesarAlertas() {
    const { condominioId } = ctx();
    const hoy = hoyEnBogota();
    const pendientes = await this.prisma.withTenant(condominioId, async (tx) => {
      const lista: { contratoId: string; numero: string; tipo: string; referenciaId: string; diasAntes: number; fecha: string; objetivo: string; descripcion: string; destinatario: { id: string; email: string } | null }[] = [];
      let omitidas = 0;
      const supervisores = new Map<string, { id: string; email: string } | null>();
      for (const it of await this.itemsAgenda(tx)) {
        if (it.vencimiento === 'VENCIDO') continue; // lo vencido se ve en la agenda; la alerta anticipa
        const cumplidas = fechasAlerta(it.fecha, it.anticipaciones).filter((x) => x.fecha <= hoy);
        const ultima = cumplidas.at(-1);
        if (!ultima) continue;
        const previa = await tx.contratoAlerta.findFirst({ where: { condominioId, contratoId: it.contratoId, tipo: it.tipo, referenciaId: it.referenciaId, diasAntes: ultima.diasAntes }, select: { estado: true } });
        if (previa?.estado === 'ENVIADA') { omitidas += 1; continue; }
        if (it.supervisorId && !supervisores.has(it.supervisorId)) {
          supervisores.set(it.supervisorId, await tx.usuario.findFirst({ where: { id: it.supervisorId, activo: true }, select: { id: true, email: true } }));
        }
        lista.push({ contratoId: it.contratoId, numero: it.numero, tipo: it.tipo, referenciaId: it.referenciaId, diasAntes: ultima.diasAntes, fecha: ultima.fecha, objetivo: it.fecha, descripcion: it.descripcion, destinatario: it.supervisorId ? supervisores.get(it.supervisorId) ?? null : null });
      }
      return { lista, omitidas };
    });

    // El envío ocurre fuera de la transacción: un fallo queda registrado, nunca se oculta.
    const resultados: { a: (typeof pendientes.lista)[number]; estado: 'ENVIADA' | 'FALLIDA'; detalle: string }[] = [];
    for (const a of pendientes.lista) {
      if (!a.destinatario) { resultados.push({ a, estado: 'FALLIDA', detalle: 'El contrato no tiene supervisor con correo.' }); continue; }
      try {
        await this.mailer.enviar({ para: a.destinatario.email, asunto: `Alerta contractual ${a.numero}: ${a.descripcion}`, texto: `${a.descripcion}. Fecha: ${a.objetivo} (faltan ${a.diasAntes} días o menos). Esta alerta no renueva ni modifica el contrato.` });
        resultados.push({ a, estado: 'ENVIADA', detalle: 'El servidor de correo aceptó el mensaje.' });
      } catch {
        resultados.push({ a, estado: 'FALLIDA', detalle: 'El servidor de correo no aceptó el mensaje.' });
      }
    }
    await this.prisma.withTenant(condominioId, async (tx) => {
      for (const { a, estado, detalle } of resultados) {
        const clave = { condominioId_contratoId_tipo_referenciaId_diasAntes: { condominioId, contratoId: a.contratoId, tipo: a.tipo, referenciaId: a.referenciaId, diasAntes: a.diasAntes } };
        const alerta = await tx.contratoAlerta.upsert({
          where: clave, update: { estado, detalle },
          create: { condominioId, contratoId: a.contratoId, tipo: a.tipo, referenciaId: a.referenciaId, diasAntes: a.diasAntes, fechaProgramada: fechaDb(a.fecha), destinatarioId: a.destinatario?.id ?? null, estado, detalle },
        });
        await this.auditoria.registrar(tx, { accion: estado === 'ENVIADA' ? 'contrato.alerta_enviada' : 'contrato.alerta_fallida', objetoTipo: 'contrato_alerta', objetoId: alerta.id, condominioId, actorId: a.destinatario?.id, despues: { contratoId: a.contratoId, tipo: a.tipo, diasAntes: a.diasAntes } });
      }
    });
    return { evaluadas: pendientes.lista.length + pendientes.omitidas, enviadas: resultados.filter((r) => r.estado === 'ENVIADA').length, fallidas: resultados.filter((r) => r.estado === 'FALLIDA').length, omitidas: pendientes.omitidas };
  }

  async listadoExcel(f: Filtros): Promise<Buffer> {
    const { condominioId } = ctx();
    const filas = await this.prisma.withTenant(condominioId, async (tx) => {
      const r = await this.filas(tx, f);
      await this.auditoria.registrar(tx, { accion: 'contrato.listado_exportado', objetoTipo: 'contrato', condominioId, despues: { filas: r.length } });
      return r;
    });
    const hoja = XLSX.utils.json_to_sheet(filas.map((c) => ({
      'Número': c.numero, 'Proveedor': c.proveedor, 'Objeto': c.objeto, 'Valor': Number(c.valor), 'Moneda': c.moneda, 'Inicio': c.fechaInicio, 'Fin': c.fechaFin,
      'Estado': c.estadoEfectivo, 'Vencimiento': c.vencimiento, 'Supervisor': c.supervisor ?? '', 'Versión': c.version,
    })));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Contratos');
    return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
