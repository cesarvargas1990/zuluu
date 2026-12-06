import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  estadoTrasEjecucion, evaluarTransicionSolicitudGasto, nivelAlertaPresupuestal, nivelesRequeridos, type EstadoSolicitudGasto,
} from '@zulu/shared';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota, parsearValor } from '../recaudos/recaudos.reglas';
import type { CrearModificacion, CrearNivel, CrearRubro, CrearSolicitud, FiltrosSolicitud } from './gastos.dto';
import {
  CERO, calcularSaldos, consolidarRubros, porcentajeUsado, saldosVacios, sumasVacias, type Saldos, type Sumas,
} from './gastos.reglas';

type Tx = Prisma.TransactionClient;
const dec = (v: unknown) => parsearValor(v)!;
const m2 = (d: Prisma.Decimal) => d.toFixed(2);
const fechaDb = (s: string) => new Date(`${s}T12:00:00.000Z`);
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const EN_CURSO: EstadoSolicitudGasto[] = ['APROBADO', 'PARCIALMENTE_EJECUTADO'];

type NivelSnapshot = { orden: number; rol: string | null };

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId, roles: c.roles ?? [] };
};

const saldosJson = (s: Saldos) => ({
  inicial: m2(s.inicial), vigente: m2(s.vigente), pendiente: m2(s.pendiente), ejecutado: m2(s.ejecutado), disponible: m2(s.disponible),
  porcentajeUsado: porcentajeUsado(s), alerta: nivelAlertaPresupuestal(porcentajeUsado(s)),
});

@Injectable()
export class GastosService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService) {}

  // ───────────────────────────── Utilidades ─────────────────────────────

  private async presupuesto(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const p = await tx.presupuesto.findFirst({ where: { condominioId, id } });
    if (!p) throw new NotFoundException('No se encontró el presupuesto.');
    return p;
  }

  /** Mutaciones solo sobre presupuestos aprobados; un presupuesto cerrado bloquea todo movimiento. */
  private exigirAbierto(p: { estado: string }) {
    if (p.estado === 'CERRADO') throw new ConflictException('Vigencia cerrada');
    if (p.estado !== 'APROBADO') throw new ConflictException('El presupuesto aún no está aprobado.');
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

  private async bloquear(tx: Tx, tabla: 'presupuesto_rubro' | 'gasto_solicitud', ids: string[]) {
    const lista = [...new Set(ids)].sort();
    if (lista.length) await tx.$queryRawUnsafe(`SELECT id FROM "${tabla}" WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`, lista);
  }

  private async hoja(tx: Tx, presupuestoId: string, rubroId: string) {
    const { condominioId } = ctx();
    const r = await tx.presupuestoRubro.findFirst({ where: { condominioId, presupuestoId, id: rubroId }, include: { _count: { select: { hijos: true } } } });
    if (!r) throw new NotFoundException('No se encontró el rubro en este presupuesto.');
    if (r._count.hijos > 0) throw new ConflictException('Solo los rubros hoja reciben movimientos.');
    return r;
  }

  private acumular(base: Sumas, tipo: string, importe: Prisma.Decimal) {
    if (tipo === 'COMPROMISO') base.compromiso = base.compromiso.plus(importe);
    else if (tipo === 'EJECUCION') base.ejecucion = base.ejecucion.plus(importe);
    else if (tipo === 'REVERSO_EJECUCION') base.reversoEjecucion = base.reversoEjecucion.plus(importe);
    else if (tipo === 'LIBERACION') base.liberacion = base.liberacion.plus(importe);
  }

  /** Saldos de todas las hojas del presupuesto y consolidado de los padres (RN-01 a RN-03). */
  private async saldosPresupuesto(tx: Tx, presupuestoId: string) {
    const { condominioId } = ctx();
    const rubros = await tx.presupuestoRubro.findMany({ where: { condominioId, presupuestoId }, orderBy: { codigo: 'asc' } });
    const mods = await tx.presupuestoModificacion.findMany({ where: { condominioId, presupuestoId, estado: 'APROBADA' } });
    const movs = await tx.gastoMovimiento.groupBy({ by: ['rubroId', 'tipo'], where: { condominioId, presupuestoId }, _sum: { importe: true } });
    const sumas = new Map(rubros.map((r) => [r.id, { ...sumasVacias(), inicial: r.inicial }]));
    for (const m of mods) {
      const o = m.rubroOrigenId ? sumas.get(m.rubroOrigenId) : undefined;
      const d = m.rubroDestinoId ? sumas.get(m.rubroDestinoId) : undefined;
      if (m.tipo === 'ADICION' && d) d.adiciones = d.adiciones.plus(m.importe);
      if (m.tipo === 'REDUCCION' && o) o.reducciones = o.reducciones.plus(m.importe);
      if (m.tipo === 'TRASLADO') {
        if (o) o.trasladosSalida = o.trasladosSalida.plus(m.importe);
        if (d) d.trasladosEntrada = d.trasladosEntrada.plus(m.importe);
      }
    }
    for (const g of movs) { const s = sumas.get(g.rubroId); if (s) this.acumular(s, g.tipo, g._sum.importe ?? CERO); }
    const hojas = new Map([...sumas].map(([id, s]) => [id, calcularSaldos(s)]));
    const todos = consolidarRubros(rubros.map((r) => ({ id: r.id, padreId: r.padreId })), hojas);
    return { rubros, saldos: todos, hojas };
  }

  /** Saldos de una hoja leídos directamente (para validar bajo bloqueo). */
  private async saldosHoja(tx: Tx, rubroId: string): Promise<Saldos> {
    const { condominioId } = ctx();
    const r = await tx.presupuestoRubro.findFirstOrThrow({ where: { condominioId, id: rubroId } });
    const s: Sumas = { ...sumasVacias(), inicial: r.inicial };
    const mods = await tx.presupuestoModificacion.findMany({ where: { condominioId, estado: 'APROBADA', OR: [{ rubroOrigenId: rubroId }, { rubroDestinoId: rubroId }] } });
    for (const m of mods) {
      if (m.tipo === 'ADICION') s.adiciones = s.adiciones.plus(m.importe);
      else if (m.tipo === 'REDUCCION') s.reducciones = s.reducciones.plus(m.importe);
      else if (m.rubroOrigenId === rubroId) s.trasladosSalida = s.trasladosSalida.plus(m.importe);
      else s.trasladosEntrada = s.trasladosEntrada.plus(m.importe);
    }
    const movs = await tx.gastoMovimiento.groupBy({ by: ['tipo'], where: { condominioId, rubroId }, _sum: { importe: true } });
    for (const g of movs) this.acumular(s, g.tipo, g._sum.importe ?? CERO);
    return calcularSaldos(s);
  }

  private async saldosSolicitud(tx: Tx, solicitudId: string) {
    const { condominioId } = ctx();
    const s = sumasVacias();
    const movs = await tx.gastoMovimiento.groupBy({ by: ['tipo'], where: { condominioId, solicitudId }, _sum: { importe: true } });
    for (const g of movs) this.acumular(s, g.tipo, g._sum.importe ?? CERO);
    const pendiente = s.compromiso.minus(s.ejecucion).plus(s.reversoEjecucion).minus(s.liberacion);
    return { pendiente, ejecutado: s.ejecucion.minus(s.reversoEjecucion), comprometido: s.compromiso };
  }

  // ───────────────────────────── Presupuesto y rubros (11.01) ─────────────────────────────

  async listarPresupuestos() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => tx.presupuesto.findMany({ where: { condominioId }, orderBy: { vigencia: 'desc' } }));
  }

  async crearPresupuesto(dto: { vigencia: number; nombre: string }) {
    const { condominioId, usuarioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const p = await tx.presupuesto.create({ data: { condominioId, vigencia: dto.vigencia, nombre: dto.nombre, creadoPor: usuarioId } });
        await this.auditoria.registrar(tx, { accion: 'presupuesto.creado', objetoTipo: 'presupuesto', objetoId: p.id, condominioId, despues: { vigencia: p.vigencia } });
        return { id: p.id, vigencia: p.vigencia, estado: p.estado, mensaje: 'Presupuesto registrado' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe un presupuesto para esa vigencia.');
      throw e;
    }
  }

  async crearRubro(presupuestoId: string, dto: CrearRubro) {
    const { condominioId, usuarioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const p = await this.presupuesto(tx, presupuestoId);
        if (p.estado !== 'BORRADOR') throw new ConflictException(p.estado === 'CERRADO' ? 'Vigencia cerrada' : 'El presupuesto aprobado no admite rubros nuevos; use una modificación.');
        const inicial = dto.inicial === undefined ? CERO : (parsearValor(dto.inicial) ?? CERO);
        if (dto.padreId) {
          const padre = await tx.presupuestoRubro.findFirst({ where: { condominioId, presupuestoId, id: dto.padreId } });
          if (!padre) throw new NotFoundException('No se encontró el rubro padre en este presupuesto.');
          if (padre.inicial.gt(0)) throw new ConflictException('El rubro padre tiene valor propio; trasládelo a una hoja antes de subdividirlo.');
        }
        const r = await tx.presupuestoRubro.create({ data: { condominioId, presupuestoId, codigo: dto.codigo, nombre: dto.nombre, padreId: dto.padreId ?? null, inicial, creadoPor: usuarioId } });
        await this.auditoria.registrar(tx, { accion: 'presupuesto.rubro_creado', objetoTipo: 'presupuesto_rubro', objetoId: r.id, condominioId, despues: { codigo: r.codigo, inicial: m2(r.inicial) } });
        return { id: r.id, codigo: r.codigo, mensaje: 'Rubro registrado' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe un rubro con ese código en el presupuesto.');
      throw e;
    }
  }

  async actualizarRubro(id: string, dto: { nombre?: string; inicial?: string | number }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const r = await tx.presupuestoRubro.findFirst({ where: { condominioId, id }, include: { _count: { select: { hijos: true } } } });
      if (!r) throw new NotFoundException('No se encontró el rubro.');
      const p = await this.presupuesto(tx, r.presupuestoId);
      if (p.estado !== 'BORRADOR') throw new ConflictException(p.estado === 'CERRADO' ? 'Vigencia cerrada' : 'El presupuesto inicial aprobado es inmutable.');
      const data: Prisma.PresupuestoRubroUpdateInput = {};
      if (dto.nombre) data.nombre = dto.nombre;
      if (dto.inicial !== undefined) {
        const v = parsearValor(dto.inicial) ?? CERO;
        if (r._count.hijos > 0 && v.gt(0)) throw new ConflictException('Un rubro padre no tiene valor propio: consolida a sus hijos.');
        data.inicial = v;
      }
      await tx.presupuestoRubro.update({ where: { id }, data });
      await this.auditoria.registrar(tx, { accion: 'presupuesto.rubro_actualizado', objetoTipo: 'presupuesto_rubro', objetoId: id, condominioId, antes: { inicial: m2(r.inicial) }, despues: { campos: Object.keys(dto) } });
      return { id, mensaje: 'Rubro actualizado' };
    });
  }

  async aprobarPresupuesto(id: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await this.presupuesto(tx, id);
      if (p.estado !== 'BORRADOR') throw new ConflictException('Solo se aprueba un presupuesto en borrador.');
      const { hojas } = await this.saldosPresupuesto(tx, id);
      const total = [...hojas.values()].reduce((a, s) => a.plus(s.inicial), CERO);
      if (total.lte(0)) throw new ConflictException('Registre rubros con presupuesto inicial antes de aprobar.');
      await tx.presupuesto.update({ where: { id }, data: { estado: 'APROBADO', aprobadoPor: usuarioId, aprobadoEn: new Date() } });
      await this.auditoria.registrar(tx, { accion: 'presupuesto.aprobado', objetoTipo: 'presupuesto', objetoId: id, condominioId, despues: { total: m2(total) } });
      return { id, estado: 'APROBADO', mensaje: 'Presupuesto aprobado' };
    });
  }

  async matriz(presupuestoId: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await this.presupuesto(tx, presupuestoId);
      const { rubros, saldos } = await this.saldosPresupuesto(tx, presupuestoId);
      const conHijos = new Set(rubros.map((r) => r.padreId).filter(Boolean));
      const raices = rubros.filter((r) => !r.padreId);
      const total = raices.map((r) => saldos.get(r.id)!).reduce((a, b) => ({ inicial: a.inicial.plus(b.inicial), vigente: a.vigente.plus(b.vigente), pendiente: a.pendiente.plus(b.pendiente), ejecutado: a.ejecutado.plus(b.ejecutado), disponible: a.disponible.plus(b.disponible) }), saldosVacios());
      return {
        presupuesto: { id: p.id, vigencia: p.vigencia, nombre: p.nombre, estado: p.estado },
        rubros: rubros.map((r) => ({ id: r.id, codigo: r.codigo, nombre: r.nombre, padreId: r.padreId, esHoja: !conHijos.has(r.id), ...saldosJson(saldos.get(r.id)!) })),
        total: saldosJson(total),
      };
    });
  }

  // ───────────────────────────── Modificaciones (11.05) ─────────────────────────────

  async listarModificaciones(presupuestoId: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.presupuesto(tx, presupuestoId);
      const filas = await tx.presupuestoModificacion.findMany({ where: { condominioId, presupuestoId }, orderBy: { createdAt: 'desc' }, include: { origen: { select: { codigo: true, nombre: true } }, destino: { select: { codigo: true, nombre: true } } } });
      const nombres = await this.nombres(tx, filas.flatMap((f) => [f.solicitadoPor, f.decididoPor]));
      return filas.map((f) => ({
        id: f.id, tipo: f.tipo, importe: m2(f.importe), motivo: f.motivo, estado: f.estado, origen: f.origen, destino: f.destino,
        solicitadoPor: nombres.get(f.solicitadoPor) ?? null, solicitadoPorId: f.solicitadoPor, decididoPor: f.decididoPor ? nombres.get(f.decididoPor) ?? null : null,
        motivoDecision: f.motivoDecision, creadoEn: f.createdAt,
      }));
    });
  }

  async solicitarModificacion(presupuestoId: string, dto: CrearModificacion) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await this.presupuesto(tx, presupuestoId);
      this.exigirAbierto(p);
      if (dto.rubroOrigenId) await this.hoja(tx, presupuestoId, dto.rubroOrigenId);
      if (dto.rubroDestinoId) await this.hoja(tx, presupuestoId, dto.rubroDestinoId);
      const importe = dec(dto.importe);
      if (dto.rubroOrigenId && dto.tipo !== 'ADICION') {
        const s = await this.saldosHoja(tx, dto.rubroOrigenId);
        if (importe.gt(s.disponible)) throw new ConflictException('Saldo presupuestal insuficiente');
      }
      const m = await tx.presupuestoModificacion.create({ data: {
        condominioId, presupuestoId, tipo: dto.tipo, rubroOrigenId: dto.tipo === 'ADICION' ? null : dto.rubroOrigenId, rubroDestinoId: dto.tipo === 'REDUCCION' ? null : dto.rubroDestinoId,
        importe, motivo: dto.motivo, solicitadoPor: usuarioId,
      } });
      await this.auditoria.registrar(tx, { accion: 'presupuesto.modificacion_solicitada', objetoTipo: 'presupuesto_modificacion', objetoId: m.id, condominioId, despues: { tipo: m.tipo, importe: m2(m.importe) } });
      return { id: m.id, estado: m.estado, mensaje: 'Modificación registrada' };
    });
  }

  async decidirModificacion(id: string, dto: { decision: 'APROBADO' | 'RECHAZADO'; motivo?: string }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const m = await tx.presupuestoModificacion.findFirst({ where: { condominioId, id } });
      if (!m) throw new NotFoundException('No se encontró la modificación.');
      if (m.estado !== 'PENDIENTE') throw new ConflictException('La modificación ya fue decidida.');
      if (m.solicitadoPor === usuarioId) throw new ForbiddenException('No puede aprobar su propia solicitud');
      this.exigirAbierto(await this.presupuesto(tx, m.presupuestoId));
      if (dto.decision === 'APROBADO') {
        await this.bloquear(tx, 'presupuesto_rubro', [m.rubroOrigenId, m.rubroDestinoId].filter((x): x is string => !!x));
        if (m.rubroOrigenId && m.tipo !== 'ADICION') {
          const s = await this.saldosHoja(tx, m.rubroOrigenId);
          if (m.importe.gt(s.disponible)) throw new ConflictException('Saldo presupuestal insuficiente');
        }
      }
      await tx.presupuestoModificacion.update({ where: { id }, data: { estado: dto.decision === 'APROBADO' ? 'APROBADA' : 'RECHAZADA', decididoPor: usuarioId, decididoEn: new Date(), motivoDecision: dto.motivo ?? null } });
      await this.auditoria.registrar(tx, { accion: dto.decision === 'APROBADO' ? 'presupuesto.modificacion_aprobada' : 'presupuesto.modificacion_rechazada', objetoTipo: 'presupuesto_modificacion', objetoId: id, condominioId, despues: { tipo: m.tipo, importe: m2(m.importe) } });
      return { id, estado: dto.decision === 'APROBADO' ? 'APROBADA' : 'RECHAZADA' };
    });
  }

  // ───────────────────────────── Niveles de autorización (11.03) ─────────────────────────────

  async listarNiveles() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.gastoNivel.findMany({ where: { condominioId }, orderBy: [{ activo: 'desc' }, { orden: 'asc' }], include: { rubro: { select: { codigo: true, nombre: true } } } });
      return filas.map((n) => ({ id: n.id, orden: n.orden, montoDesde: m2(n.montoDesde), rol: n.rol, activo: n.activo, rubro: n.rubro }));
    });
  }

  async crearNivel(dto: CrearNivel) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      if (dto.rubroId && !(await tx.presupuestoRubro.findFirst({ where: { condominioId, id: dto.rubroId }, select: { id: true } }))) throw new NotFoundException('No se encontró el rubro.');
      const n = await tx.gastoNivel.create({ data: { condominioId, orden: dto.orden, montoDesde: parsearValor(dto.montoDesde) ?? CERO, rubroId: dto.rubroId ?? null, rol: dto.rol, creadoPor: usuarioId } });
      await this.auditoria.registrar(tx, { accion: 'gasto.nivel_creado', objetoTipo: 'gasto_nivel', objetoId: n.id, condominioId, despues: { orden: n.orden, rol: n.rol, montoDesde: m2(n.montoDesde) } });
      return { id: n.id, mensaje: 'Nivel registrado' };
    });
  }

  async desactivarNivel(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const n = await tx.gastoNivel.findFirst({ where: { condominioId, id } });
      if (!n) throw new NotFoundException('No se encontró el nivel.');
      await tx.gastoNivel.update({ where: { id }, data: { activo: false } });
      await this.auditoria.registrar(tx, { accion: 'gasto.nivel_desactivado', objetoTipo: 'gasto_nivel', objetoId: id, condominioId });
      return { id, activo: false };
    });
  }

  // ───────────────────────────── Solicitudes (11.02) ─────────────────────────────

  async crearSolicitud(dto: CrearSolicitud) {
    const { condominioId, usuarioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        if (dto.claveIdempotencia) {
          const previa = await tx.gastoSolicitud.findFirst({ where: { condominioId, claveIdempotencia: dto.claveIdempotencia } });
          if (previa) return { id: previa.id, codigo: previa.codigo, estado: previa.estado, expedienteDigitalId: previa.expedienteDigitalId, repetida: true, mensaje: 'Solicitud registrada' };
        }
        const p = await this.presupuesto(tx, dto.presupuestoId);
        this.exigirAbierto(p);
        await this.hoja(tx, p.id, dto.rubroId);
        await this.miembro(tx, dto.responsableId);
        let proveedorId = dto.proveedorId ?? null;
        if (proveedorId && !(await tx.proveedor.findFirst({ where: { condominioId, id: proveedorId, activo: true }, select: { id: true } }))) throw new NotFoundException('No se encontró el proveedor activo en esta copropiedad.');
        if (dto.contratoId) {
          const c = await tx.contrato.findFirst({ where: { condominioId, id: dto.contratoId } });
          if (!c) throw new NotFoundException('No se encontró el contrato en esta copropiedad.');
          if (c.estado !== 'VIGENTE') throw new ConflictException('El contrato debe estar vigente.');
          if (proveedorId && proveedorId !== c.proveedorId) throw new ConflictException('El proveedor no corresponde al contrato.');
          proveedorId = c.proveedorId;
        }
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`gasto:${condominioId}`}, 0))`;
        const max = await tx.gastoSolicitud.aggregate({ where: { condominioId }, _max: { consecutivo: true } });
        const consecutivo = (max._max.consecutivo ?? 0) + 1;
        const codigo = `GAS-${String(consecutivo).padStart(4, '0')}`;
        const digital = await tx.expedienteDigital.create({ data: { condominioId, area: '02', codigo, titulo: `${codigo} · ${dto.concepto.slice(0, 120)}`, asunto: dto.concepto.slice(0, 2000), confidencial: false, creadoPor: usuarioId, responsableId: dto.responsableId } });
        const s = await tx.gastoSolicitud.create({ data: {
          condominioId, consecutivo, codigo, presupuestoId: p.id, rubroId: dto.rubroId, concepto: dto.concepto, monto: dec(dto.monto), fecha: fechaDb(hoyEnBogota()),
          proveedorId, contratoId: dto.contratoId ?? null, solicitanteId: usuarioId, responsableId: dto.responsableId, expedienteDigitalId: digital.id, claveIdempotencia: dto.claveIdempotencia ?? null,
        } });
        await this.auditoria.registrar(tx, { accion: 'gasto.solicitud_creada', objetoTipo: 'gasto_solicitud', objetoId: s.id, condominioId, despues: { codigo, monto: m2(s.monto), rubroId: s.rubroId } });
        return { id: s.id, codigo, estado: s.estado, expedienteDigitalId: digital.id, repetida: false, mensaje: 'Solicitud registrada' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('La solicitud ya fue registrada; intente de nuevo.');
      throw e;
    }
  }

  private async solicitud(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const s = await tx.gastoSolicitud.findFirst({ where: { condominioId, id } });
    if (!s) throw new NotFoundException('No se encontró la solicitud.');
    return s;
  }

  async enviar(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquear(tx, 'gasto_solicitud', [id]);
      const s = await this.solicitud(tx, id);
      const t = evaluarTransicionSolicitudGasto(s.estado, 'PENDIENTE');
      if (!t.ok) throw new ConflictException('Solo se envía una solicitud en borrador.');
      this.exigirAbierto(await this.presupuesto(tx, s.presupuestoId));
      const soportes = await tx.documentoDigital.count({ where: { condominioId, expedienteId: s.expedienteDigitalId, versiones: { some: {} } } });
      if (!soportes) throw new ConflictException('Adjunte soporte');
      const niveles = await tx.gastoNivel.findMany({ where: { condominioId, activo: true } });
      const requeridos = nivelesRequeridos(niveles.map((n) => ({ id: n.id, orden: n.orden, montoDesde: n.montoDesde.toNumber(), rubroId: n.rubroId, rol: n.rol })), s.monto.toNumber(), s.rubroId);
      const snapshot: NivelSnapshot[] = requeridos.length ? requeridos.map((n, i) => ({ orden: i + 1, rol: n.rol })) : [{ orden: 1, rol: null }];
      await tx.gastoSolicitud.update({ where: { id }, data: { estado: 'PENDIENTE', niveles: snapshot } });
      await this.auditoria.registrar(tx, { accion: 'gasto.solicitud_enviada', objetoTipo: 'gasto_solicitud', objetoId: id, condominioId, despues: { niveles: snapshot.length } });
      return { id, estado: 'PENDIENTE', niveles: snapshot, mensaje: 'Solicitud enviada a aprobación' };
    });
  }

  async decidir(id: string, dto: { decision: 'APROBADO' | 'RECHAZADO'; motivo?: string }) {
    const { condominioId, usuarioId, roles } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquear(tx, 'gasto_solicitud', [id]);
      const s = await this.solicitud(tx, id);
      if (s.estado !== 'PENDIENTE') throw new ConflictException('La solicitud no está pendiente de aprobación.');
      if (s.solicitanteId === usuarioId) throw new ForbiddenException('No puede aprobar su propia solicitud');
      this.exigirAbierto(await this.presupuesto(tx, s.presupuestoId));
      const niveles = (s.niveles as NivelSnapshot[] | null) ?? [{ orden: 1, rol: null }];
      const previas = await tx.gastoAutorizacion.findMany({ where: { condominioId, solicitudId: id, decision: 'APROBADO' } });
      const siguiente = niveles[previas.length];
      if (!siguiente) throw new ConflictException('La solicitud ya tiene todas las aprobaciones.');
      if (previas.some((a) => a.actorId === usuarioId)) throw new ForbiddenException('Ya aprobó un nivel de esta solicitud');
      if (siguiente.rol && !roles.includes(siguiente.rol as never)) throw new ForbiddenException('Su rol no puede aprobar este nivel');
      await tx.gastoAutorizacion.create({ data: { condominioId, solicitudId: id, nivelOrden: siguiente.orden, rolRequerido: siguiente.rol, actorId: usuarioId, decision: dto.decision, motivo: dto.motivo ?? null } });
      if (dto.decision === 'RECHAZADO') {
        await tx.gastoSolicitud.update({ where: { id }, data: { estado: 'RECHAZADO', motivoDecision: dto.motivo ?? null } });
        await this.auditoria.registrar(tx, { accion: 'gasto.solicitud_rechazada', objetoTipo: 'gasto_solicitud', objetoId: id, condominioId, despues: { nivel: siguiente.orden } });
        return { id, estado: 'RECHAZADO', mensaje: 'Solicitud rechazada' };
      }
      if (previas.length + 1 < niveles.length) {
        await this.auditoria.registrar(tx, { accion: 'gasto.nivel_aprobado', objetoTipo: 'gasto_solicitud', objetoId: id, condominioId, despues: { nivel: siguiente.orden } });
        return { id, estado: 'PENDIENTE', nivelesAprobados: previas.length + 1, nivelesTotales: niveles.length, mensaje: 'Nivel aprobado; falta el siguiente' };
      }
      // Aprobación final: reserva atómica del saldo bajo bloqueo del rubro (RN-03).
      await this.bloquear(tx, 'presupuesto_rubro', [s.rubroId]);
      const saldo = await this.saldosHoja(tx, s.rubroId);
      if (s.monto.gt(saldo.disponible)) throw new ConflictException('Saldo presupuestal insuficiente');
      await tx.gastoMovimiento.create({ data: { condominioId, presupuestoId: s.presupuestoId, rubroId: s.rubroId, solicitudId: id, tipo: 'COMPROMISO', importe: s.monto, fecha: fechaDb(hoyEnBogota()), referencia: s.codigo, creadoPor: usuarioId } });
      await tx.gastoSolicitud.update({ where: { id }, data: { estado: 'APROBADO' } });
      await this.auditoria.registrar(tx, { accion: 'gasto.solicitud_aprobada', objetoTipo: 'gasto_solicitud', objetoId: id, condominioId, despues: { monto: m2(s.monto), disponibleAntes: m2(saldo.disponible) } });
      return { id, estado: 'APROBADO', mensaje: 'Solicitud aprobada y saldo reservado' };
    });
  }

  async ejecutar(id: string, dto: { importe: string | number; referencia?: string; claveIdempotencia?: string }) {
    const { condominioId, usuarioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        if (dto.claveIdempotencia) {
          const previa = await tx.gastoMovimiento.findFirst({ where: { condominioId, claveIdempotencia: dto.claveIdempotencia } });
          if (previa) return { id, movimientoId: previa.id, repetida: true, mensaje: 'Ejecución registrada' };
        }
        await this.bloquear(tx, 'gasto_solicitud', [id]);
        const s = await this.solicitud(tx, id);
        if (!EN_CURSO.includes(s.estado)) throw new ConflictException('Solo se ejecuta una solicitud aprobada con compromiso pendiente.');
        this.exigirAbierto(await this.presupuesto(tx, s.presupuestoId));
        const importe = dec(dto.importe);
        const antes = await this.saldosSolicitud(tx, id);
        if (importe.gt(antes.pendiente)) throw new ConflictException('El importe supera el compromiso pendiente');
        if (dto.referencia && await tx.gastoMovimiento.findFirst({ where: { condominioId, solicitudId: id, tipo: 'EJECUCION', referencia: dto.referencia }, select: { id: true } })) {
          throw new ConflictException('Esa referencia ya fue registrada en la solicitud; no se descuenta dos veces.');
        }
        const mov = await tx.gastoMovimiento.create({ data: { condominioId, presupuestoId: s.presupuestoId, rubroId: s.rubroId, solicitudId: id, tipo: 'EJECUCION', importe, fecha: fechaDb(hoyEnBogota()), referencia: dto.referencia ?? null, claveIdempotencia: dto.claveIdempotencia ?? null, creadoPor: usuarioId } });
        const pendiente = antes.pendiente.minus(importe);
        const estado = estadoTrasEjecucion({ hayPendiente: pendiente.gt(0), hayEjecutado: true });
        await tx.gastoSolicitud.update({ where: { id }, data: { estado } });
        await this.auditoria.registrar(tx, { accion: 'gasto.ejecucion_registrada', objetoTipo: 'gasto_solicitud', objetoId: id, condominioId, despues: { importe: m2(importe), pendiente: m2(pendiente), estado } });
        return { id, movimientoId: mov.id, estado, pendiente: m2(pendiente), ejecutado: m2(antes.ejecutado.plus(importe)), repetida: false, mensaje: 'Ejecución registrada' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('La ejecución ya fue registrada con esa clave.');
      throw e;
    }
  }

  async cancelar(id: string, motivo: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.bloquear(tx, 'gasto_solicitud', [id]);
      const s = await this.solicitud(tx, id);
      const t = evaluarTransicionSolicitudGasto(s.estado, 'CANCELADO');
      if (!t.ok) throw new ConflictException(t.mensaje);
      const p = await this.presupuesto(tx, s.presupuestoId);
      if (p.estado === 'CERRADO') throw new ConflictException('Vigencia cerrada');
      const saldos = await this.saldosSolicitud(tx, id);
      if (saldos.pendiente.gt(0)) {
        await tx.gastoMovimiento.create({ data: { condominioId, presupuestoId: s.presupuestoId, rubroId: s.rubroId, solicitudId: id, tipo: 'LIBERACION', importe: saldos.pendiente, fecha: fechaDb(hoyEnBogota()), motivo, creadoPor: usuarioId } });
      }
      await tx.gastoSolicitud.update({ where: { id }, data: { estado: 'CANCELADO', motivoDecision: motivo } });
      await this.auditoria.registrar(tx, { accion: 'gasto.solicitud_cancelada', objetoTipo: 'gasto_solicitud', objetoId: id, condominioId, despues: { liberado: m2(saldos.pendiente.gt(0) ? saldos.pendiente : CERO), ejecutado: m2(saldos.ejecutado) } });
      return { id, estado: 'CANCELADO', liberado: m2(saldos.pendiente.gt(0) ? saldos.pendiente : CERO), ejecutado: m2(saldos.ejecutado), mensaje: 'Solicitud cancelada' };
    });
  }

  async reversar(movimientoId: string, motivo: string) {
    const { condominioId, usuarioId } = ctx();
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const mov = await tx.gastoMovimiento.findFirst({ where: { condominioId, id: movimientoId } });
        if (!mov) throw new NotFoundException('No se encontró el movimiento.');
        if (mov.tipo !== 'EJECUCION') throw new ConflictException('Solo se reversa una ejecución.');
        await this.bloquear(tx, 'gasto_solicitud', [mov.solicitudId]);
        if (await tx.gastoMovimiento.findFirst({ where: { condominioId, reversaDeId: mov.id }, select: { id: true } })) throw new ConflictException('La ejecución ya fue reversada.');
        const s = await this.solicitud(tx, mov.solicitudId);
        if ((await this.presupuesto(tx, s.presupuestoId)).estado === 'CERRADO') throw new ConflictException('Vigencia cerrada');
        const fecha = fechaDb(hoyEnBogota());
        await tx.gastoMovimiento.create({ data: { condominioId, presupuestoId: mov.presupuestoId, rubroId: mov.rubroId, solicitudId: mov.solicitudId, tipo: 'REVERSO_EJECUCION', importe: mov.importe, fecha, motivo, reversaDeId: mov.id, referencia: mov.referencia, creadoPor: usuarioId } });
        // Si la solicitud ya estaba cancelada, lo reversado no vuelve a quedar comprometido: se libera.
        if (s.estado === 'CANCELADO') await tx.gastoMovimiento.create({ data: { condominioId, presupuestoId: mov.presupuestoId, rubroId: mov.rubroId, solicitudId: mov.solicitudId, tipo: 'LIBERACION', importe: mov.importe, fecha, motivo: `Reverso: ${motivo}`, creadoPor: usuarioId } });
        const despues = await this.saldosSolicitud(tx, s.id);
        const estado = s.estado === 'CANCELADO' ? 'CANCELADO' : estadoTrasEjecucion({ hayPendiente: despues.pendiente.gt(0), hayEjecutado: despues.ejecutado.gt(0) });
        if (estado !== s.estado) await tx.gastoSolicitud.update({ where: { id: s.id }, data: { estado } });
        await this.auditoria.registrar(tx, { accion: 'gasto.ejecucion_reversada', objetoTipo: 'gasto_solicitud', objetoId: s.id, condominioId, despues: { importe: m2(mov.importe), estado } });
        return { id: s.id, estado, mensaje: 'Reverso registrado' };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('La ejecución ya fue reversada.');
      throw e;
    }
  }

  private resumen(s: Prisma.GastoSolicitudGetPayload<{ include: { rubro: { select: { codigo: true; nombre: true } }; proveedor: { select: { nombre: true } }; contrato: { select: { numero: true } } } }>, nombres: Map<string, string>) {
    return {
      id: s.id, codigo: s.codigo, concepto: s.concepto, monto: m2(s.monto), fecha: iso(s.fecha), estado: s.estado, rubro: s.rubro, proveedor: s.proveedor?.nombre ?? null,
      contrato: s.contrato?.numero ?? null, solicitante: nombres.get(s.solicitanteId) ?? null, solicitanteId: s.solicitanteId, responsable: nombres.get(s.responsableId) ?? null, presupuestoId: s.presupuestoId,
    };
  }

  async listarSolicitudes(f: FiltrosSolicitud) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const filas = await tx.gastoSolicitud.findMany({
        where: { condominioId, ...(f.presupuestoId ? { presupuestoId: f.presupuestoId } : {}), ...(f.rubroId ? { rubroId: f.rubroId } : {}), ...(f.estado ? { estado: f.estado } : {}) },
        orderBy: { consecutivo: 'desc' }, take: 200,
        include: { rubro: { select: { codigo: true, nombre: true } }, proveedor: { select: { nombre: true } }, contrato: { select: { numero: true } } },
      });
      const nombres = await this.nombres(tx, filas.flatMap((x) => [x.solicitanteId, x.responsableId]));
      return filas.map((x) => this.resumen(x, nombres));
    });
  }

  async detalleSolicitud(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const s = await tx.gastoSolicitud.findFirst({ where: { condominioId, id }, include: { rubro: { select: { codigo: true, nombre: true } }, proveedor: { select: { nombre: true } }, contrato: { select: { numero: true } } } });
      if (!s) throw new NotFoundException('No se encontró la solicitud.');
      const [auts, movs, saldoRubro, propios, soportes] = await Promise.all([
        tx.gastoAutorizacion.findMany({ where: { condominioId, solicitudId: id }, orderBy: { createdAt: 'asc' } }),
        tx.gastoMovimiento.findMany({ where: { condominioId, solicitudId: id }, orderBy: { createdAt: 'asc' } }),
        this.saldosHoja(tx, s.rubroId),
        this.saldosSolicitud(tx, id),
        tx.documentoDigital.count({ where: { condominioId, expedienteId: s.expedienteDigitalId, versiones: { some: {} } } }),
      ]);
      const nombres = await this.nombres(tx, [s.solicitanteId, s.responsableId, ...auts.map((a) => a.actorId), ...movs.map((m) => m.creadoPor)]);
      const niveles = (s.niveles as NivelSnapshot[] | null) ?? [];
      const aprobadas = auts.filter((a) => a.decision === 'APROBADO').length;
      const yaReversadas = new Set(movs.filter((m) => m.reversaDeId).map((m) => m.reversaDeId));
      return {
        ...this.resumen(s, nombres), expedienteDigitalId: s.expedienteDigitalId, motivoDecision: s.motivoDecision, soportes,
        niveles: niveles.map((n, i) => ({ ...n, estado: i < aprobadas ? 'APROBADO' : i === aprobadas && s.estado === 'PENDIENTE' ? 'ACTUAL' : 'PENDIENTE' })),
        autorizaciones: auts.map((a) => ({ id: a.id, nivel: a.nivelOrden, rol: a.rolRequerido, decision: a.decision, motivo: a.motivo, actor: nombres.get(a.actorId) ?? null, fecha: a.createdAt })),
        movimientos: movs.map((m) => ({ id: m.id, tipo: m.tipo, importe: m2(m.importe), referencia: m.referencia, motivo: m.motivo, fecha: iso(m.fecha), actor: nombres.get(m.creadoPor) ?? null, reversada: yaReversadas.has(m.id) })),
        comprometido: m2(propios.comprometido), pendiente: m2(propios.pendiente), ejecutado: m2(propios.ejecutado),
        disponibleRubro: m2(saldoRubro.disponible),
      };
    });
  }

  // ───────────────────────────── Tablero, conciliación, cierre y reportes (11.04, 11.06) ─────────────────────────────

  async conciliacion(presupuestoId: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => this.calcularConciliacion(tx, condominioId, presupuestoId));
  }

  private async calcularConciliacion(tx: Tx, condominioId: string, presupuestoId: string) {
    await this.presupuesto(tx, presupuestoId);
    const { rubros, hojas, saldos } = await this.saldosPresupuesto(tx, presupuestoId);
    const solicitudes = await tx.gastoSolicitud.findMany({ where: { condominioId, presupuestoId }, select: { id: true, codigo: true, rubroId: true, estado: true } });
    const porSolicitud = new Map<string, Sumas>(solicitudes.map((s) => [s.id, sumasVacias()]));
    const movs = await tx.gastoMovimiento.groupBy({ by: ['solicitudId', 'tipo'], where: { condominioId, presupuestoId }, _sum: { importe: true } });
    for (const g of movs) { const s = porSolicitud.get(g.solicitudId); if (s) this.acumular(s, g.tipo, g._sum.importe ?? CERO); }
    const diferencias: { rubro: string; concepto: string; detalle: string }[] = [];
    const codigo = new Map(rubros.map((r) => [r.id, r.codigo]));
    for (const [rubroId, saldo] of hojas) {
      const delRubro = solicitudes.filter((s) => s.rubroId === rubroId).map((s) => porSolicitud.get(s.id)!);
      const pend = delRubro.reduce((a, s) => a.plus(s.compromiso).minus(s.ejecucion).plus(s.reversoEjecucion).minus(s.liberacion), CERO);
      const ejec = delRubro.reduce((a, s) => a.plus(s.ejecucion).minus(s.reversoEjecucion), CERO);
      if (!pend.eq(saldo.pendiente) || !ejec.eq(saldo.ejecutado)) diferencias.push({ rubro: codigo.get(rubroId)!, concepto: 'Movimientos del rubro vs. solicitudes', detalle: 'El pendiente o el ejecutado no coinciden.' });
      if (saldo.disponible.lt(0)) diferencias.push({ rubro: codigo.get(rubroId)!, concepto: 'Saldo negativo', detalle: `Disponible ${m2(saldo.disponible)}` });
    }
    for (const s of solicitudes) {
      const x = porSolicitud.get(s.id)!;
      const pend = x.compromiso.minus(x.ejecucion).plus(x.reversoEjecucion).minus(x.liberacion);
      if (pend.lt(0)) diferencias.push({ rubro: codigo.get(s.rubroId)!, concepto: s.codigo, detalle: 'Ejecución mayor al compromiso.' });
      if (['EJECUTADO', 'CANCELADO', 'RECHAZADO'].includes(s.estado) && pend.gt(0)) diferencias.push({ rubro: codigo.get(s.rubroId)!, concepto: s.codigo, detalle: `Estado ${s.estado} con compromiso pendiente.` });
    }
    const raices = rubros.filter((r) => !r.padreId);
    const sumaHojas = [...hojas.values()].reduce((a, s) => a.plus(s.vigente), CERO);
    const sumaRaices = raices.reduce((a, r) => a.plus(saldos.get(r.id)!.vigente), CERO);
    if (!sumaHojas.eq(sumaRaices)) diferencias.push({ rubro: '—', concepto: 'Consolidado', detalle: 'La suma de hojas no coincide con los totales de los rubros raíz.' });
    return { cuadra: diferencias.length === 0, diferencias, totalVigente: m2(sumaRaices), solicitudesPendientes: solicitudes.filter((s) => s.estado === 'PENDIENTE').length };
  }

  async cerrar(id: string, dto: { tratamientoCompromisos?: 'LIBERAR' }) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await this.presupuesto(tx, id);
      if (p.estado === 'CERRADO') throw new ConflictException('Vigencia cerrada');
      if (p.estado !== 'APROBADO') throw new ConflictException('Solo se cierra una vigencia aprobada.');
      const conc = await this.calcularConciliacion(tx, condominioId, id);
      if (conc.solicitudesPendientes > 0) throw new ConflictException('Hay solicitudes pendientes de decisión; resuélvalas antes de cerrar.');
      if (!conc.cuadra) throw new ConflictException('La conciliación no cuadra; revise las diferencias antes de cerrar.');
      const abiertas = await tx.gastoSolicitud.findMany({ where: { condominioId, presupuestoId: id, estado: { in: EN_CURSO } } });
      if (abiertas.length && dto.tratamientoCompromisos !== 'LIBERAR') throw new ConflictException(`Hay ${abiertas.length} compromiso(s) abierto(s): indique su tratamiento.`);
      await this.bloquear(tx, 'gasto_solicitud', abiertas.map((s) => s.id));
      const fecha = fechaDb(hoyEnBogota());
      for (const s of abiertas) {
        const x = await this.saldosSolicitud(tx, s.id);
        if (x.pendiente.gt(0)) await tx.gastoMovimiento.create({ data: { condominioId, presupuestoId: id, rubroId: s.rubroId, solicitudId: s.id, tipo: 'LIBERACION', importe: x.pendiente, fecha, motivo: 'Cierre de vigencia', creadoPor: usuarioId } });
        await tx.gastoSolicitud.update({ where: { id: s.id }, data: { estado: x.ejecutado.gt(0) ? 'EJECUTADO' : 'CANCELADO', motivoDecision: 'Cierre de vigencia' } });
      }
      await tx.gastoSolicitud.updateMany({ where: { condominioId, presupuestoId: id, estado: 'BORRADOR' }, data: { estado: 'CANCELADO', motivoDecision: 'Cierre de vigencia' } });
      await tx.presupuesto.update({ where: { id }, data: { estado: 'CERRADO', cerradoPor: usuarioId, cerradoEn: new Date(), tratamientoCierre: abiertas.length ? 'LIBERAR' : null } });
      await this.auditoria.registrar(tx, { accion: 'presupuesto.cerrado', objetoTipo: 'presupuesto', objetoId: id, condominioId, despues: { compromisosLiberados: abiertas.length } });
      return { id, estado: 'CERRADO', compromisosLiberados: abiertas.length, mensaje: 'Vigencia cerrada' };
    });
  }

  async tablero(presupuestoId?: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = presupuestoId
        ? await this.presupuesto(tx, presupuestoId)
        : await tx.presupuesto.findFirst({ where: { condominioId }, orderBy: [{ estado: 'asc' }, { vigencia: 'desc' }] });
      if (!p) return { presupuesto: null };
      const { rubros, saldos, hojas } = await this.saldosPresupuesto(tx, p.id);
      const raices = rubros.filter((r) => !r.padreId);
      const total = raices.map((r) => saldos.get(r.id)!).reduce((a, b) => ({ inicial: a.inicial.plus(b.inicial), vigente: a.vigente.plus(b.vigente), pendiente: a.pendiente.plus(b.pendiente), ejecutado: a.ejecutado.plus(b.ejecutado), disponible: a.disponible.plus(b.disponible) }), saldosVacios());
      const porEstado = await tx.gastoSolicitud.groupBy({ by: ['estado'], where: { condominioId, presupuestoId: p.id }, _count: { _all: true } });
      const alertas = rubros
        .filter((r) => hojas.has(r.id) && !rubros.some((x) => x.padreId === r.id))
        .map((r) => ({ id: r.id, codigo: r.codigo, nombre: r.nombre, ...saldosJson(saldos.get(r.id)!) }))
        .filter((r) => r.alerta !== 'NORMAL');
      return {
        presupuesto: { id: p.id, vigencia: p.vigencia, nombre: p.nombre, estado: p.estado },
        total: saldosJson(total),
        solicitudesPorEstado: Object.fromEntries(porEstado.map((g) => [g.estado, g._count._all])),
        pendientesAprobacion: porEstado.find((g) => g.estado === 'PENDIENTE')?._count._all ?? 0,
        alertas,
      };
    });
  }

  /** Historial de movimientos de la vigencia, del más reciente al más antiguo (§9, CA-06). */
  async movimientos(presupuestoId: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.presupuesto(tx, presupuestoId);
      const filas = await tx.gastoMovimiento.findMany({ where: { condominioId, presupuestoId }, orderBy: { createdAt: 'desc' }, include: { rubro: { select: { codigo: true, nombre: true } }, solicitud: { select: { consecutivo: true, codigo: true } } } });
      const reversadas = new Set(filas.map((m) => m.reversaDeId).filter(Boolean));
      const usuarios = await tx.usuario.findMany({ where: { id: { in: [...new Set(filas.map((m) => m.creadoPor))] } }, select: { id: true, nombre: true } });
      const nombres = new Map(usuarios.map((u) => [u.id, u.nombre]));
      return filas.map((m) => ({
        id: m.id, fecha: m.fecha.toISOString().slice(0, 10), tipo: m.tipo, importe: m2(m.importe), rubro: m.rubro, solicitudId: m.solicitudId, solicitud: m.solicitud.codigo,
        referencia: m.referencia, motivo: m.motivo, actor: nombres.get(m.creadoPor) ?? null, reversada: reversadas.has(m.id),
      }));
    });
  }

  async matrizExcel(presupuestoId: string) {
    const m = await this.matriz(presupuestoId);
    const filas = m.rubros.map((r) => ({ Código: r.codigo, Rubro: r.nombre, 'Presupuesto inicial': r.inicial, Vigente: r.vigente, 'Compromiso pendiente': r.pendiente, Ejecutado: r.ejecutado, Disponible: r.disponible, '% usado': r.porcentajeUsado, Alerta: r.alerta }));
    filas.push({ Código: '', Rubro: 'TOTAL', 'Presupuesto inicial': m.total.inicial, Vigente: m.total.vigente, 'Compromiso pendiente': m.total.pendiente, Ejecutado: m.total.ejecutado, Disponible: m.total.disponible, '% usado': m.total.porcentajeUsado, Alerta: m.total.alerta });
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas), `Vigencia ${m.presupuesto.vigencia}`);
    const movimientos = (await this.movimientos(presupuestoId)).map((x) => ({ Fecha: x.fecha, Tipo: x.tipo, Importe: x.importe, Rubro: `${x.rubro.codigo} · ${x.rubro.nombre}`, Solicitud: x.solicitud, Referencia: x.referencia ?? '', Motivo: x.motivo ?? '', Usuario: x.actor ?? '', Reversada: x.reversada ? 'Sí' : '' }));
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(movimientos), 'Movimientos');
    const { condominioId } = ctx();
    await this.prisma.withTenant(condominioId, (tx) => this.auditoria.registrar(tx, { accion: 'presupuesto.exportado', objetoTipo: 'presupuesto', objetoId: presupuestoId, condominioId }));
    return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
