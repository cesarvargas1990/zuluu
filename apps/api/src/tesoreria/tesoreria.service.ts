import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import * as XLSX from 'xlsx';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota, parsearValor } from '../recaudos/recaudos.reglas';
import type { ActualizarCuenta, CrearCuenta, CrearPartida, CrearTransferencia, FiltrosMovimientos, Vincular } from './tesoreria.dto';
import {
  ErrorTesoreria, VENTANA_DIAS, cuadreExtracto, huellaMovimiento, parsearFilasExtracto, parsearValorConSigno, periodoDe, rangoPeriodo, sugerirCruce, transicionConciliacion,
  type AccionConciliacion, type Candidato,
} from './tesoreria.reglas';

type Tx = Prisma.TransactionClient;
export type ArchivoExtracto = { buffer: Buffer; originalname: string };
const MS_DIA = 86_400_000;
const dia = (d: Date) => d.toISOString().slice(0, 10);
const num = (d: Prisma.Decimal) => d.toFixed(2);
const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

const ctx = () => {
  const c = contexto.actual();
  if (!c.condominioId || !c.usuarioId) throw new ForbiddenException();
  return { condominioId: c.condominioId, usuarioId: c.usuarioId };
};

@Injectable()
export class TesoreriaService {
  constructor(private readonly prisma: PrismaService, private readonly auditoria: AuditoriaService) {}

  // ───────────────────────────── Utilidades ─────────────────────────────

  private async cuenta(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const c = await tx.tesCuenta.findFirst({ where: { condominioId, id } });
    if (!c) throw new NotFoundException('No se encontró la cuenta.');
    return c;
  }

  private async bitacora(tx: Tx, accion: string, objetoTipo: string, objetoId: string, despues: Record<string, unknown> = {}) {
    const { condominioId } = ctx();
    await this.auditoria.registrar(tx, { accion: `tesoreria.${accion}`, objetoTipo, objetoId, condominioId, despues });
  }

  /** Un período con conciliación en revisión, aprobada o cerrada no admite cambios (se devuelve o reabre primero). */
  private async exigirModificable(tx: Tx, cuentaId: string, fecha: Date) {
    const { condominioId } = ctx();
    const c = await tx.tesConciliacion.findFirst({ where: { condominioId, cuentaId, periodo: periodoDe(fecha) }, select: { estado: true } });
    if (!c || c.estado === 'BORRADOR') return;
    if (c.estado === 'CERRADA') throw new ConflictException('Período cerrado');
    throw new ConflictException('La conciliación del período está en revisión o aprobada; devuélvala para modificar.');
  }

  private dineroConSigno(v: string | number, msj: string) {
    const d = parsearValorConSigno(v);
    if (!d) throw new BadRequestException(msj);
    return d;
  }

  private async saldoBanco(tx: Tx, cuenta: { id: string; saldoInicial: Prisma.Decimal; fechaSaldoInicial: Date }, hasta?: Date) {
    const { condominioId } = ctx();
    const a = await tx.tesMovimiento.aggregate({ where: { condominioId, cuentaId: cuenta.id, fecha: { gte: cuenta.fechaSaldoInicial, ...(hasta ? { lte: hasta } : {}) } }, _sum: { valor: true } });
    return cuenta.saldoInicial.plus(a._sum.valor ?? 0);
  }

  // ───────────────────────────── Cuentas ─────────────────────────────

  async listarCuentas() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const cuentas = await tx.tesCuenta.findMany({ where: { condominioId }, orderBy: { codigo: 'asc' } });
      return Promise.all(cuentas.map(async (c) => ({
        id: c.id, codigo: c.codigo, nombre: c.nombre, banco: c.banco, tipo: c.tipo, ultimosDigitos: c.ultimosDigitos, activa: c.activa,
        saldoInicial: num(c.saldoInicial), fechaSaldoInicial: dia(c.fechaSaldoInicial), saldoBanco: num(await this.saldoBanco(tx, c)),
      })));
    });
  }

  async crearCuenta(dto: CrearCuenta) {
    const { condominioId, usuarioId } = ctx();
    const saldo = this.dineroConSigno(dto.saldoInicial, 'Saldo inicial inválido');
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        const c = await tx.tesCuenta.create({ data: { condominioId, codigo: dto.codigo, nombre: dto.nombre, banco: dto.banco ?? null, tipo: dto.tipo, ultimosDigitos: dto.ultimosDigitos ?? null, saldoInicial: saldo, fechaSaldoInicial: new Date(dto.fechaSaldoInicial), creadoPor: usuarioId } });
        await this.bitacora(tx, 'cuenta_creada', 'tes_cuenta', c.id, { codigo: c.codigo, tipo: c.tipo });
        return { id: c.id };
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe una cuenta con ese código.');
      throw e;
    }
  }

  async actualizarCuenta(id: string, dto: ActualizarCuenta) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cuenta(tx, id);
      await tx.tesCuenta.update({ where: { condominioId_id: { condominioId, id } }, data: { nombre: dto.nombre, banco: dto.banco, activa: dto.activa } });
      await this.bitacora(tx, 'cuenta_actualizada', 'tes_cuenta', id, { ...dto });
      return { id };
    });
  }

  // ───────────────────────────── Extractos ─────────────────────────────

  private leerArchivo(a: ArchivoExtracto) {
    if (!/\.(xlsx|xls|csv)$/i.test(a.originalname)) throw new BadRequestException('Use un archivo Excel (.xlsx, .xls) o CSV.');
    const csv = /\.csv$/i.test(a.originalname);
    try {
      // En CSV se decodifica como UTF-8 (si no, las tildes de los encabezados se corrompen) y se conserva el texto tal cual.
      const libro = csv ? XLSX.read(a.buffer.toString('utf8').replace(/^\uFEFF/, ''), { type: 'string', raw: true }) : XLSX.read(a.buffer, { type: 'buffer', cellDates: true });
      const hoja = libro.Sheets[libro.SheetNames[0] ?? ''];
      if (!hoja) throw new Error('sin hojas');
      return XLSX.utils.sheet_to_json<Record<string, unknown>>(hoja, { defval: '', raw: true, blankrows: false });
    } catch {
      throw new BadRequestException('No se pudo leer el archivo. Verifique que sea un Excel o CSV válido.');
    }
  }

  async importarExtracto(cuentaId: string, archivo: ArchivoExtracto, datos: { periodo: string; saldoInicial: string | number; saldoFinal: string | number }) {
    const { condominioId, usuarioId } = ctx();
    const saldoInicial = this.dineroConSigno(datos.saldoInicial, 'Saldo inicial del extracto inválido');
    const saldoFinal = this.dineroConSigno(datos.saldoFinal, 'Saldo final del extracto inválido');
    const filas = this.leerArchivo(archivo);
    if (filas.length === 0) throw new BadRequestException('El archivo no tiene filas con datos.');
    if (filas.length > 5000) throw new BadRequestException('El archivo supera el máximo de 5.000 filas.');
    let leidas: ReturnType<typeof parsearFilasExtracto>;
    try { leidas = parsearFilasExtracto(filas); } catch (e) {
      if (e instanceof ErrorTesoreria) throw new BadRequestException(e.message);
      throw e;
    }
    const hash = createHash('sha256').update(archivo.buffer).digest('hex');
    const rango = rangoPeriodo(datos.periodo);
    return this.prisma.withTenant(condominioId, async (tx) => {
      const cuenta = await this.cuenta(tx, cuentaId);
      if (!cuenta.activa) throw new ConflictException('La cuenta está inactiva.');
      await this.exigirModificable(tx, cuentaId, rango.desde);
      if (await tx.tesExtracto.findFirst({ where: { condominioId, cuentaId, archivoHash: hash }, select: { id: true } })) throw new ConflictException('Este archivo ya fue importado.');

      const errores = [...leidas.errores];
      const conOrdinal: { fila: number; datos: (typeof leidas.filas)[number]; huella: string }[] = [];
      const vistas = new Map<string, number>();
      leidas.filas.forEach((f) => {
        const fila = f.fila;
        if (f.fecha < rango.desde || f.fecha > rango.hasta) return void errores.push({ fila, motivo: 'Fecha fuera del período' });
        if (f.fecha < cuenta.fechaSaldoInicial) return void errores.push({ fila, motivo: 'Fecha anterior al saldo inicial de la cuenta' });
        const llave = [dia(f.fecha), num(f.valor), f.descripcion.toLowerCase(), f.referencia ?? ''].join('|');
        const n = vistas.get(llave) ?? 0;
        vistas.set(llave, n + 1);
        conOrdinal.push({ fila, datos: f, huella: huellaMovimiento({ cuentaId, fecha: dia(f.fecha), valor: f.valor, descripcion: f.descripcion, referencia: f.referencia }, n) });
      });
      const existentes = new Set((await tx.tesMovimiento.findMany({ where: { condominioId, cuentaId, huella: { in: conOrdinal.map((x) => x.huella) } }, select: { huella: true } })).map((m) => m.huella));
      const nuevos = conOrdinal.filter((x) => !existentes.has(x.huella));
      if (nuevos.length === 0) throw new ConflictException('No hay filas nuevas para importar (todas son duplicadas o inválidas).');
      const cuadre = cuadreExtracto(saldoInicial, saldoFinal, nuevos.map((x) => x.datos.valor));
      const extracto = await tx.tesExtracto.create({ data: {
        condominioId, cuentaId, periodo: datos.periodo, nombreArchivo: archivo.originalname.slice(0, 200), archivoHash: hash, saldoInicial, saldoFinal,
        filasLeidas: filas.length, filasImportadas: nuevos.length, filasDuplicadas: conOrdinal.length - nuevos.length, filasConError: errores.length, creadoPor: usuarioId,
      } });
      await tx.tesMovimiento.createMany({ data: nuevos.map((x) => ({ condominioId, cuentaId, extractoId: extracto.id, fecha: x.datos.fecha, descripcion: x.datos.descripcion, referencia: x.datos.referencia, valor: x.datos.valor, huella: x.huella })) });
      await this.bitacora(tx, 'extracto_importado', 'tes_extracto', extracto.id, { cuentaId, periodo: datos.periodo, importadas: nuevos.length, duplicadas: conOrdinal.length - nuevos.length, errores: errores.length });
      return { id: extracto.id, importadas: nuevos.length, duplicadas: conOrdinal.length - nuevos.length, errores, cuadra: cuadre.cuadra, diferencia: num(cuadre.diferencia) };
    });
  }

  async listarExtractos(cuentaId?: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const lista = await tx.tesExtracto.findMany({ where: { condominioId, ...(cuentaId ? { cuentaId } : {}) }, orderBy: { createdAt: 'desc' }, take: 200 });
      return lista.map((e) => ({ id: e.id, cuentaId: e.cuentaId, periodo: e.periodo, archivo: e.nombreArchivo, saldoInicial: num(e.saldoInicial), saldoFinal: num(e.saldoFinal), importadas: e.filasImportadas, duplicadas: e.filasDuplicadas, errores: e.filasConError, creadoEn: e.createdAt }));
    });
  }

  // ───────────────────────────── Movimientos y cruces ─────────────────────────────

  async listarMovimientos(f: FiltrosMovimientos) {
    const { condominioId } = ctx();
    const rango = f.periodo ? rangoPeriodo(f.periodo) : null;
    return this.prisma.withTenant(condominioId, async (tx) => {
      const movs = await tx.tesMovimiento.findMany({
        where: { condominioId, ...(f.cuentaId ? { cuentaId: f.cuentaId } : {}), ...(rango ? { fecha: { gte: rango.desde, lte: rango.hasta } } : {}) },
        include: { vinculos: { where: { activo: true } }, partidas: { select: { id: true, estado: true } }, cuenta: { select: { codigo: true, nombre: true } } },
        orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }], take: 1000,
      });
      const filas = movs.map((m) => ({
        id: m.id, cuentaId: m.cuentaId, cuenta: m.cuenta.nombre, fecha: dia(m.fecha), descripcion: m.descripcion, referencia: m.referencia, valor: num(m.valor),
        estado: m.vinculos.length ? 'CONCILIADO' : m.partidas.length ? 'CON_PARTIDA' : 'PENDIENTE',
        vinculo: m.vinculos[0] ? { id: m.vinculos[0].id, tipoOrigen: m.vinculos[0].tipoOrigen, origenId: m.vinculos[0].origenId, automatico: m.vinculos[0].automatico, nota: m.vinculos[0].nota } : null,
      }));
      return f.estado ? filas.filter((x) => x.estado === f.estado) : filas;
    });
  }

  /** Candidatos para cruzar a mano un movimiento: mismo valor, fecha cercana y sin cruce activo. */
  async candidatos(movimientoId: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const m = await tx.tesMovimiento.findFirst({ where: { condominioId, id: movimientoId } });
      if (!m) throw new NotFoundException('No se encontró el movimiento.');
      const usados = await this.origenesUsados(tx);
      const desde = new Date(m.fecha.getTime() - 30 * MS_DIA), hasta = new Date(m.fecha.getTime() + 30 * MS_DIA);
      const valor = m.valor.abs();
      if (m.valor.gt(0)) {
        const r = await tx.recaudo.findMany({ where: { condominioId, estado: 'VERIFICADO', valor, fechaPago: { gte: desde, lte: hasta } }, select: { id: true, numero: true, fechaPago: true, pagador: true, referencia: true, valor: true }, take: 50 });
        return { tipo: 'RECAUDO' as const, items: r.filter((x) => !usados.has(`RECAUDO:${x.id}`)).map((x) => ({ id: x.id, etiqueta: `RC-${String(x.numero).padStart(4, '0')}`, fecha: dia(x.fechaPago), detalle: x.pagador ?? x.referencia ?? '', valor: num(x.valor) })) };
      }
      const g = await tx.gastoMovimiento.findMany({ where: { condominioId, tipo: 'EJECUCION', importe: valor, fecha: { gte: desde, lte: hasta } }, include: { solicitud: { select: { codigo: true, concepto: true } } }, take: 50 });
      const reversos = new Set((await tx.gastoMovimiento.findMany({ where: { condominioId, reversaDeId: { in: g.map((x) => x.id) } }, select: { reversaDeId: true } })).map((x) => x.reversaDeId));
      return { tipo: 'GASTO' as const, items: g.filter((x) => !usados.has(`GASTO:${x.id}`) && !reversos.has(x.id)).map((x) => ({ id: x.id, etiqueta: x.solicitud.codigo, fecha: dia(x.fecha), detalle: x.solicitud.concepto, valor: num(x.importe) })) };
    });
  }

  private async origenesUsados(tx: Tx) {
    const { condominioId } = ctx();
    const v = await tx.tesVinculo.findMany({ where: { condominioId, activo: true, origenId: { not: null }, tipoOrigen: { in: ['RECAUDO', 'GASTO'] } }, select: { tipoOrigen: true, origenId: true } });
    return new Set(v.map((x) => `${x.tipoOrigen}:${x.origenId}`));
  }

  /** Los movimientos son de solo inserción: se serializa por cuenta (FOR UPDATE de la cuenta) antes de validar el cruce. */
  private async bloquearMovimiento(tx: Tx, id: string) {
    const { condominioId } = ctx();
    const m = await tx.tesMovimiento.findFirst({ where: { condominioId, id } });
    if (!m) throw new NotFoundException('No se encontró el movimiento.');
    await tx.$queryRaw`SELECT id FROM tes_cuenta WHERE id = ${m.cuentaId}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
    return m;
  }

  private async crearVinculo(tx: Tx, mov: { id: string; cuentaId: string; valor: Prisma.Decimal }, v: { tipoOrigen: string; origenId: string | null; nota: string | null; automatico: boolean }) {
    const { condominioId, usuarioId } = ctx();
    const x = await tx.tesVinculo.create({ data: { condominioId, movimientoId: mov.id, tipoOrigen: v.tipoOrigen, origenId: v.origenId, valor: mov.valor.abs(), nota: v.nota, automatico: v.automatico, creadoPor: usuarioId } });
    await this.bitacora(tx, 'movimiento_conciliado', 'tes_movimiento', mov.id, { tipoOrigen: v.tipoOrigen, origenId: v.origenId, automatico: v.automatico });
    return x;
  }

  async vincular(movimientoId: string, dto: Vincular) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const m = await this.bloquearMovimiento(tx, movimientoId);
      await this.exigirModificable(tx, m.cuentaId, m.fecha);
      if (await tx.tesVinculo.findFirst({ where: { condominioId, movimientoId, activo: true }, select: { id: true } })) throw new ConflictException('El movimiento ya está conciliado.');
      const abs = m.valor.abs();
      if (dto.tipoOrigen === 'MANUAL') {
        if (!dto.nota || dto.nota.length < 10) throw new BadRequestException('Explique el cruce manual (mínimo 10 caracteres).');
        return { id: (await this.crearVinculo(tx, m, { tipoOrigen: 'MANUAL', origenId: null, nota: dto.nota, automatico: false })).id };
      }
      if (!dto.origenId) throw new BadRequestException('Seleccione el registro a cruzar.');
      const usados = await this.origenesUsados(tx);
      if (dto.tipoOrigen === 'RECAUDO') {
        const r = await tx.recaudo.findFirst({ where: { condominioId, id: dto.origenId }, select: { estado: true, valor: true } });
        if (!r) throw new NotFoundException('No se encontró el recaudo.');
        if (m.valor.lte(0)) throw new ConflictException('Un recaudo solo se cruza con un ingreso.');
        if (r.estado !== 'VERIFICADO') throw new ConflictException('El recaudo debe estar verificado.');
        if (!r.valor.eq(abs)) throw new ConflictException('El valor del recaudo no coincide con el movimiento.');
        if (usados.has(`RECAUDO:${dto.origenId}`)) throw new ConflictException('El recaudo ya está conciliado con otro movimiento.');
      } else if (dto.tipoOrigen === 'GASTO') {
        const g = await tx.gastoMovimiento.findFirst({ where: { condominioId, id: dto.origenId }, select: { tipo: true, importe: true } });
        if (!g) throw new NotFoundException('No se encontró el egreso.');
        if (m.valor.gte(0)) throw new ConflictException('Un egreso solo se cruza con una salida.');
        if (g.tipo !== 'EJECUCION') throw new ConflictException('Solo se cruzan ejecuciones de gasto.');
        if (await tx.gastoMovimiento.findFirst({ where: { condominioId, reversaDeId: dto.origenId }, select: { id: true } })) throw new ConflictException('La ejecución fue reversada.');
        if (!g.importe.eq(abs)) throw new ConflictException('El valor del egreso no coincide con el movimiento.');
        if (usados.has(`GASTO:${dto.origenId}`)) throw new ConflictException('El egreso ya está conciliado con otro movimiento.');
      } else {
        const t = await tx.tesTransferencia.findFirst({ where: { condominioId, id: dto.origenId } });
        if (!t) throw new NotFoundException('No se encontró la transferencia.');
        const lado = m.valor.gt(0) ? t.cuentaDestinoId : t.cuentaOrigenId;
        if (m.cuentaId !== lado || !t.valor.eq(abs)) throw new ConflictException('El movimiento no corresponde a la transferencia.');
        const otros = await tx.tesVinculo.findMany({ where: { condominioId, activo: true, tipoOrigen: 'TRANSFERENCIA', origenId: dto.origenId }, include: { movimiento: { select: { cuentaId: true } } } });
        if (otros.some((o) => o.movimiento.cuentaId === m.cuentaId)) throw new ConflictException('Ese lado de la transferencia ya está conciliado.');
      }
      return { id: (await this.crearVinculo(tx, m, { tipoOrigen: dto.tipoOrigen, origenId: dto.origenId, nota: dto.nota ?? null, automatico: false })).id };
    });
  }

  async deshacerVinculo(vinculoId: string, motivo: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const v = await tx.tesVinculo.findFirst({ where: { condominioId, id: vinculoId }, include: { movimiento: { select: { cuentaId: true, fecha: true } } } });
      if (!v) throw new NotFoundException('No se encontró el cruce.');
      if (!v.activo) throw new ConflictException('El cruce ya fue deshecho.');
      await this.exigirModificable(tx, v.movimiento.cuentaId, v.movimiento.fecha);
      await tx.tesVinculo.update({ where: { condominioId_id: { condominioId, id: vinculoId } }, data: { activo: false, deshechoPor: usuarioId, deshechoEn: new Date(), motivoDeshecho: motivo } });
      await this.bitacora(tx, 'conciliacion_deshecha', 'tes_movimiento', v.movimientoId, { vinculoId, motivo });
      return { id: vinculoId };
    });
  }

  /** Cruza solo los movimientos con un único candidato razonable (RN: nunca adivina). */
  async conciliarAutomaticamente(cuentaId: string, periodo: string) {
    const { condominioId } = ctx();
    const rango = rangoPeriodo(periodo);
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cuenta(tx, cuentaId);
      await this.exigirModificable(tx, cuentaId, rango.desde);
      const movs = await tx.tesMovimiento.findMany({ where: { condominioId, cuentaId, fecha: { gte: rango.desde, lte: rango.hasta }, vinculos: { none: { activo: true } }, partidas: { none: {} } }, orderBy: { fecha: 'asc' } });
      const usados = await this.origenesUsados(tx);
      const desde = new Date(rango.desde.getTime() - VENTANA_DIAS * MS_DIA), hasta = new Date(rango.hasta.getTime() + VENTANA_DIAS * MS_DIA);
      const recaudos = await tx.recaudo.findMany({ where: { condominioId, estado: 'VERIFICADO', fechaPago: { gte: desde, lte: hasta } }, select: { id: true, valor: true, fechaPago: true, referencia: true } });
      const gastos = await tx.gastoMovimiento.findMany({ where: { condominioId, tipo: 'EJECUCION', fecha: { gte: desde, lte: hasta } }, select: { id: true, importe: true, fecha: true, referencia: true } });
      const reversados = new Set((await tx.gastoMovimiento.findMany({ where: { condominioId, reversaDeId: { in: gastos.map((g) => g.id) } }, select: { reversaDeId: true } })).map((x) => x.reversaDeId));
      const poolR: Candidato[] = recaudos.filter((r) => !usados.has(`RECAUDO:${r.id}`)).map((r) => ({ id: r.id, valor: r.valor, fecha: r.fechaPago, referencia: r.referencia }));
      const poolG: Candidato[] = gastos.filter((g) => !usados.has(`GASTO:${g.id}`) && !reversados.has(g.id)).map((g) => ({ id: g.id, valor: g.importe, fecha: g.fecha, referencia: g.referencia }));
      let cruzados = 0;
      for (const m of movs) {
        const credito = m.valor.gt(0);
        const pool = credito ? poolR : poolG;
        const hit = sugerirCruce({ valor: m.valor, fecha: m.fecha, referencia: m.referencia }, pool);
        if (!hit) continue;
        pool.splice(pool.findIndex((c) => c.id === hit.id), 1);
        await this.crearVinculo(tx, m, { tipoOrigen: credito ? 'RECAUDO' : 'GASTO', origenId: hit.id, nota: null, automatico: true });
        cruzados++;
      }
      await this.bitacora(tx, 'cruce_automatico_ejecutado', 'tes_cuenta', cuentaId, { periodo, evaluados: movs.length, cruzados });
      return { evaluados: movs.length, cruzados, pendientes: movs.length - cruzados };
    });
  }

  // ───────────────────────────── Partidas pendientes ─────────────────────────────

  async listarPartidas(f: { cuentaId?: string; estado?: 'ABIERTA' | 'RESUELTA' }) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await tx.tesPartida.findMany({ where: { condominioId, ...(f.cuentaId ? { cuentaId: f.cuentaId } : {}), ...(f.estado ? { estado: f.estado } : {}) }, orderBy: { consecutivo: 'desc' }, take: 500 });
      return p.map((x) => ({ id: x.id, codigo: `PP-${String(x.consecutivo).padStart(4, '0')}`, cuentaId: x.cuentaId, movimientoId: x.movimientoId, tipo: x.tipo, descripcion: x.descripcion, valor: num(x.valor), fecha: dia(x.fecha), estado: x.estado, resolucion: x.resolucion, resueltoEn: x.resueltoEn }));
    });
  }

  async crearPartida(dto: CrearPartida) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      await this.cuenta(tx, dto.cuentaId);
      let valor: Prisma.Decimal, fecha: Date;
      if (dto.movimientoId) {
        const m = await this.bloquearMovimiento(tx, dto.movimientoId);
        if (m.cuentaId !== dto.cuentaId) throw new ConflictException('El movimiento no pertenece a la cuenta.');
        if (await tx.tesVinculo.findFirst({ where: { condominioId, movimientoId: m.id, activo: true }, select: { id: true } })) throw new ConflictException('El movimiento ya está conciliado.');
        valor = m.valor; fecha = m.fecha;
      } else {
        if (dto.valor === undefined || !dto.fecha) throw new BadRequestException('Indique el valor y la fecha de la partida.');
        valor = this.dineroConSigno(dto.valor, 'Valor inválido'); fecha = new Date(dto.fecha);
      }
      await this.exigirModificable(tx, dto.cuentaId, fecha);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`tes_partida:${condominioId}`}, 0))`;
      const max = await tx.tesPartida.aggregate({ where: { condominioId }, _max: { consecutivo: true } });
      const consecutivo = (max._max.consecutivo ?? 0) + 1;
      const p = await tx.tesPartida.create({ data: { condominioId, consecutivo, cuentaId: dto.cuentaId, movimientoId: dto.movimientoId ?? null, tipo: dto.tipo, descripcion: dto.descripcion, valor, fecha, creadoPor: usuarioId } });
      await this.bitacora(tx, 'partida_registrada', 'tes_partida', p.id, { tipo: dto.tipo, valor: num(valor) });
      return { id: p.id, codigo: `PP-${String(consecutivo).padStart(4, '0')}` };
    });
  }

  async resolverPartida(id: string, resolucion: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const p = await tx.tesPartida.findFirst({ where: { condominioId, id } });
      if (!p) throw new NotFoundException('No se encontró la partida.');
      if (p.estado === 'RESUELTA') throw new ConflictException('La partida ya fue resuelta.');
      await this.exigirModificable(tx, p.cuentaId, p.fecha);
      await tx.tesPartida.update({ where: { condominioId_id: { condominioId, id } }, data: { estado: 'RESUELTA', resolucion, resueltoPor: usuarioId, resueltoEn: new Date() } });
      await this.bitacora(tx, 'partida_resuelta', 'tes_partida', id, { resolucion });
      return { id };
    });
  }

  // ───────────────────────────── Transferencias ─────────────────────────────

  async crearTransferencia(dto: CrearTransferencia) {
    const { condominioId, usuarioId } = ctx();
    if (dto.cuentaOrigenId === dto.cuentaDestinoId) throw new BadRequestException('La cuenta de origen y la de destino deben ser distintas.');
    const valor = parsearValor(dto.valor);
    if (!valor) throw new BadRequestException('El valor debe ser mayor que cero.');
    const fecha = new Date(dto.fecha);
    if (fecha.getTime() > new Date(hoyEnBogota()).getTime()) throw new BadRequestException('La fecha no puede ser futura.');
    try {
      return await this.prisma.withTenant(condominioId, async (tx) => {
        if (dto.claveIdempotencia) {
          const previa = await tx.tesTransferencia.findFirst({ where: { condominioId, claveIdempotencia: dto.claveIdempotencia }, select: { id: true } });
          if (previa) return { id: previa.id, repetida: true };
        }
        const [o, d] = await Promise.all([this.cuenta(tx, dto.cuentaOrigenId), this.cuenta(tx, dto.cuentaDestinoId)]);
        if (!o.activa || !d.activa) throw new ConflictException('Las cuentas deben estar activas.');
        await this.exigirModificable(tx, o.id, fecha);
        await this.exigirModificable(tx, d.id, fecha);
        const t = await tx.tesTransferencia.create({ data: { condominioId, cuentaOrigenId: o.id, cuentaDestinoId: d.id, valor, fecha, referencia: dto.referencia ?? null, motivo: dto.motivo ?? null, claveIdempotencia: dto.claveIdempotencia ?? null, creadoPor: usuarioId } });
        await this.bitacora(tx, 'transferencia_registrada', 'tes_transferencia', t.id, { origen: o.codigo, destino: d.codigo, valor: num(valor) });
        return { id: t.id, repetida: false };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError || (e instanceof Error && /Período cerrado/.test(e.message))) {
        if (esDuplicado(e)) throw new ConflictException('La transferencia ya fue registrada.');
        if (e instanceof Error && /Período cerrado/.test(e.message)) throw new ConflictException('Período cerrado');
      }
      throw e;
    }
  }

  async listarTransferencias() {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const t = await tx.tesTransferencia.findMany({ where: { condominioId }, include: { cuentaOrigen: { select: { nombre: true } }, cuentaDestino: { select: { nombre: true } } }, orderBy: { fecha: 'desc' }, take: 200 });
      return t.map((x) => ({ id: x.id, fecha: dia(x.fecha), origen: x.cuentaOrigen.nombre, destino: x.cuentaDestino.nombre, cuentaOrigenId: x.cuentaOrigenId, cuentaDestinoId: x.cuentaDestinoId, valor: num(x.valor), referencia: x.referencia, motivo: x.motivo }));
    });
  }

  // ───────────────────────────── Conciliación y cierre ─────────────────────────────

  private async resumen(tx: Tx, conc: { id: string; cuentaId: string; periodo: string; estado: string; preparadoPor: string | null; aprobadoPor: string | null; cerradoPor: string | null; motivoDevolucion: string | null }) {
    const { condominioId } = ctx();
    const cuenta = await this.cuenta(tx, conc.cuentaId);
    const rango = rangoPeriodo(conc.periodo);
    const movs = await tx.tesMovimiento.findMany({
      where: { condominioId, cuentaId: cuenta.id, fecha: { gte: rango.desde, lte: rango.hasta } },
      include: { vinculos: { where: { activo: true }, select: { id: true } }, partidas: { select: { id: true } } },
    });
    const estados = { conciliados: 0, conPartida: 0, pendientes: 0 };
    for (const m of movs) { if (m.vinculos.length) estados.conciliados++; else if (m.partidas.length) estados.conPartida++; else estados.pendientes++; }
    const extractos = await tx.tesExtracto.findMany({ where: { condominioId, cuentaId: cuenta.id, periodo: conc.periodo }, orderBy: { createdAt: 'asc' } });
    const saldoBanco = await this.saldoBanco(tx, cuenta, rango.hasta);
    const noConc = await tx.tesMovimiento.aggregate({ where: { condominioId, cuentaId: cuenta.id, fecha: { gte: cuenta.fechaSaldoInicial, lte: rango.hasta }, vinculos: { none: { activo: true } } }, _sum: { valor: true } });
    const saldoLibros = saldoBanco.minus(noConc._sum.valor ?? 0);
    const abiertas = await tx.tesPartida.findMany({ where: { condominioId, cuentaId: cuenta.id, estado: 'ABIERTA' }, select: { valor: true } });
    const bloqueos: string[] = [];
    if (extractos.length === 0) bloqueos.push('Importe el extracto del período');
    else {
      const primero = extractos[0]!, ultimo = extractos[extractos.length - 1]!;
      const cuadre = cuadreExtracto(primero.saldoInicial, ultimo.saldoFinal, movs.map((m) => m.valor));
      if (!cuadre.cuadra) bloqueos.push(`El extracto no cuadra (diferencia ${num(cuadre.diferencia)})`);
    }
    if (estados.pendientes > 0) bloqueos.push(`${estados.pendientes} movimiento(s) sin conciliar ni partida`);
    return {
      id: conc.id, cuentaId: cuenta.id, cuenta: cuenta.nombre, periodo: conc.periodo, estado: conc.estado, preparadoPor: conc.preparadoPor, aprobadoPor: conc.aprobadoPor, cerradoPor: conc.cerradoPor, motivoDevolucion: conc.motivoDevolucion,
      movimientos: { total: movs.length, ...estados }, saldoBanco: num(saldoBanco), saldoLibros: num(saldoLibros), diferencia: num(saldoBanco.minus(saldoLibros)),
      partidasAbiertas: { cantidad: abiertas.length, valor: num(abiertas.reduce((a, p) => a.plus(p.valor), new Prisma.Decimal(0))) },
      extractos: extractos.map((e) => ({ id: e.id, archivo: e.nombreArchivo, saldoInicial: num(e.saldoInicial), saldoFinal: num(e.saldoFinal) })),
      bloqueos, puedeEnviar: bloqueos.length === 0,
    };
  }

  async abrirConciliacion(cuentaId: string, periodo: string) {
    const { condominioId, usuarioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const cuenta = await this.cuenta(tx, cuentaId);
      let c = await tx.tesConciliacion.findFirst({ where: { condominioId, cuentaId, periodo } });
      if (!c) {
        if (!cuenta.activa) throw new ConflictException('La cuenta está inactiva.');
        c = await tx.tesConciliacion.create({ data: { condominioId, cuentaId, periodo, creadoPor: usuarioId } });
        await tx.tesEvento.create({ data: { condominioId, conciliacionId: c.id, accion: 'ABIERTA', actorId: usuarioId } });
        await this.bitacora(tx, 'conciliacion_abierta', 'tes_conciliacion', c.id, { cuentaId, periodo });
      }
      return this.resumen(tx, c);
    });
  }

  async listarConciliaciones(cuentaId?: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const l = await tx.tesConciliacion.findMany({ where: { condominioId, ...(cuentaId ? { cuentaId } : {}) }, include: { cuenta: { select: { nombre: true } } }, orderBy: [{ periodo: 'desc' }], take: 200 });
      return l.map((c) => ({ id: c.id, cuentaId: c.cuentaId, cuenta: c.cuenta.nombre, periodo: c.periodo, estado: c.estado, aprobadoEn: c.aprobadoEn, cerradoEn: c.cerradoEn }));
    });
  }

  async detalleConciliacion(id: string) {
    const { condominioId } = ctx();
    return this.prisma.withTenant(condominioId, async (tx) => {
      const c = await tx.tesConciliacion.findFirst({ where: { condominioId, id }, include: { eventos: { orderBy: { createdAt: 'asc' } } } });
      if (!c) throw new NotFoundException('No se encontró la conciliación.');
      return { ...(await this.resumen(tx, c)), eventos: c.eventos.map((e) => ({ id: e.id, accion: e.accion, actorId: e.actorId, motivo: e.motivo, creadoEn: e.createdAt })) };
    });
  }

  async transicionar(id: string, accion: AccionConciliacion, motivo?: string) {
    const { condominioId, usuarioId } = ctx();
    if ((accion === 'devolver' || accion === 'reabrir') && (!motivo || motivo.trim().length < 3)) throw new BadRequestException('Indique el motivo');
    return this.prisma.withTenant(condominioId, async (tx) => {
      const f = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM tes_conciliacion WHERE id = ${id}::uuid AND condominio_id = ${condominioId}::uuid FOR UPDATE`;
      if (!f.length) throw new NotFoundException('No se encontró la conciliación.');
      const c = await tx.tesConciliacion.findFirstOrThrow({ where: { condominioId, id } });
      let nuevo;
      try { nuevo = transicionConciliacion(c.estado as 'BORRADOR', accion); } catch (e) {
        if (e instanceof ErrorTesoreria) throw new ConflictException(e.message);
        throw e;
      }
      const datos: Prisma.TesConciliacionUncheckedUpdateInput = { estado: nuevo };
      if (accion === 'enviar' || accion === 'aprobar') {
        const r = await this.resumen(tx, c);
        if (r.bloqueos.length) throw new ConflictException(r.bloqueos.join('. '));
        datos.saldoBanco = new Prisma.Decimal(r.saldoBanco);
        datos.saldoLibros = new Prisma.Decimal(r.saldoLibros);
      }
      const ahora = new Date();
      if (accion === 'enviar') Object.assign(datos, { preparadoPor: usuarioId, preparadoEn: ahora, motivoDevolucion: null });
      if (accion === 'aprobar') {
        if (c.preparadoPor === usuarioId) throw new ForbiddenException('No puede aprobar su propia conciliación');
        Object.assign(datos, { aprobadoPor: usuarioId, aprobadoEn: ahora });
      }
      if (accion === 'devolver') Object.assign(datos, { motivoDevolucion: motivo, aprobadoPor: null, aprobadoEn: null });
      if (accion === 'cerrar') Object.assign(datos, { cerradoPor: usuarioId, cerradoEn: ahora });
      if (accion === 'reabrir') Object.assign(datos, { cerradoPor: null, cerradoEn: null, aprobadoPor: null, aprobadoEn: null, motivoDevolucion: motivo });
      await tx.tesConciliacion.update({ where: { condominioId_id: { condominioId, id } }, data: datos });
      await tx.tesEvento.create({ data: { condominioId, conciliacionId: id, accion: accion.toUpperCase(), actorId: usuarioId, motivo: motivo ?? null } });
      const verbo: Record<AccionConciliacion, string> = { enviar: 'enviada', aprobar: 'aprobada', devolver: 'devuelta', cerrar: 'cerrada', reabrir: 'reabierta' };
      await this.bitacora(tx, `conciliacion_${verbo[accion]}`, 'tes_conciliacion', id, { periodo: c.periodo, cuentaId: c.cuentaId, motivo });
      return { id, estado: nuevo };
    });
  }

  // ───────────────────────────── Tesorería y reportes ─────────────────────────────

  async panel(desde: string, hasta: string, cuentaId?: string) {
    const { condominioId } = ctx();
    const d = new Date(desde), h = new Date(hasta);
    return this.prisma.withTenant(condominioId, async (tx) => {
      const cuentas = await tx.tesCuenta.findMany({ where: { condominioId, ...(cuentaId ? { id: cuentaId } : {}) }, orderBy: { codigo: 'asc' } });
      const movs = await tx.tesMovimiento.findMany({ where: { condominioId, cuentaId: { in: cuentas.map((c) => c.id) }, fecha: { gte: d, lte: h } }, include: { vinculos: { where: { activo: true }, select: { tipoOrigen: true } } } });
      const porCuenta = await Promise.all(cuentas.map(async (c) => {
        const mias = movs.filter((m) => m.cuentaId === c.id);
        const suma = (xs: typeof mias) => xs.reduce((a, m) => a.plus(m.valor.abs()), new Prisma.Decimal(0));
        const esTransf = (m: (typeof mias)[number]) => m.vinculos.some((v) => v.tipoOrigen === 'TRANSFERENCIA');
        return {
          cuentaId: c.id, codigo: c.codigo, nombre: c.nombre, activa: c.activa, saldoActual: await this.saldoBanco(tx, c),
          ingresos: suma(mias.filter((m) => m.valor.gt(0) && !esTransf(m))), egresos: suma(mias.filter((m) => m.valor.lt(0) && !esTransf(m))),
          transferenciasEntrantes: suma(mias.filter((m) => m.valor.gt(0) && esTransf(m))), transferenciasSalientes: suma(mias.filter((m) => m.valor.lt(0) && esTransf(m))),
          sinConciliar: mias.filter((m) => m.vinculos.length === 0).length,
        };
      }));
      const mensual = new Map<string, { ingresos: Prisma.Decimal; egresos: Prisma.Decimal }>();
      for (const m of movs) {
        if (m.vinculos.some((v) => v.tipoOrigen === 'TRANSFERENCIA')) continue;
        const k = periodoDe(m.fecha);
        const x = mensual.get(k) ?? { ingresos: new Prisma.Decimal(0), egresos: new Prisma.Decimal(0) };
        if (m.valor.gt(0)) x.ingresos = x.ingresos.plus(m.valor); else x.egresos = x.egresos.plus(m.valor.abs());
        mensual.set(k, x);
      }
      const g = await tx.gastoMovimiento.groupBy({ by: ['tipo'], where: { condominioId }, _sum: { importe: true } });
      const s = (t: string) => g.find((x) => x.tipo === t)?._sum.importe ?? new Prisma.Decimal(0);
      const comprometido = new Prisma.Decimal(s('COMPROMISO')).minus(s('EJECUCION')).plus(s('REVERSO_EJECUCION')).minus(s('LIBERACION'));
      const saldoTotal = porCuenta.filter((c) => c.activa).reduce((a, c) => a.plus(c.saldoActual), new Prisma.Decimal(0));
      return {
        desde, hasta,
        cuentas: porCuenta.map((c) => ({ ...c, saldoActual: num(c.saldoActual), ingresos: num(c.ingresos), egresos: num(c.egresos), transferenciasEntrantes: num(c.transferenciasEntrantes), transferenciasSalientes: num(c.transferenciasSalientes) })),
        flujo: [...mensual.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([periodo, x]) => ({ periodo, ingresos: num(x.ingresos), egresos: num(x.egresos), neto: num(x.ingresos.minus(x.egresos)) })),
        disponibilidad: { saldoTotal: num(saldoTotal), comprometidoPendiente: num(comprometido.lt(0) ? new Prisma.Decimal(0) : comprometido), disponible: num(saldoTotal.minus(comprometido.lt(0) ? 0 : comprometido)) },
      };
    });
  }

  async excel(desde: string, hasta: string, cuentaId?: string) {
    const { condominioId } = ctx();
    const p = await this.panel(desde, hasta, cuentaId);
    const [movs, partidas, conc] = await Promise.all([
      this.listarMovimientos({ cuentaId }), this.listarPartidas({ cuentaId, estado: 'ABIERTA' }), this.listarConciliaciones(cuentaId),
    ]);
    const libro = XLSX.utils.book_new();
    const hoja = (nombre: string, filas: Record<string, unknown>[]) => XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas.length ? filas : [{ Sin_datos: '' }]), nombre);
    hoja('Cuentas', p.cuentas.map((c) => ({ Código: c.codigo, Cuenta: c.nombre, 'Saldo actual': c.saldoActual, Ingresos: c.ingresos, Egresos: c.egresos, 'Transf. entrantes': c.transferenciasEntrantes, 'Transf. salientes': c.transferenciasSalientes, 'Sin conciliar': c.sinConciliar })));
    hoja('Flujo de caja', p.flujo.map((f) => ({ Período: f.periodo, Ingresos: f.ingresos, Egresos: f.egresos, Neto: f.neto })));
    hoja('Movimientos', movs.filter((m) => m.fecha >= desde && m.fecha <= hasta).map((m) => ({ Fecha: m.fecha, Cuenta: m.cuenta, Descripción: m.descripcion, Referencia: m.referencia ?? '', Valor: m.valor, Estado: m.estado })));
    hoja('Partidas abiertas', partidas.map((x) => ({ Código: x.codigo, Tipo: x.tipo, Descripción: x.descripcion, Valor: x.valor, Fecha: x.fecha })));
    hoja('Conciliaciones', conc.map((c) => ({ Cuenta: c.cuenta, Período: c.periodo, Estado: c.estado })));
    await this.prisma.withTenant(condominioId, (tx) => this.bitacora(tx, 'reporte_exportado', 'tes_cuenta', condominioId, { desde, hasta, cuentaId }));
    return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
