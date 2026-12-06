import { Prisma } from '@prisma/client';
import { cumplimientoPorcentaje, ejecucionPorcentaje, type EstadoFuente } from '@zulu/shared';
import { calcularSaldo } from '../cartera/cartera.reglas';
import { calcularSaldos, CERO, sumasVacias, type Sumas } from '../gastos/gastos.reglas';

type Tx = Prisma.TransactionClient;
const fecha = (s: string) => new Date(`${s}T12:00:00.000Z`);
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? '';
const suma = (xs: Prisma.Decimal[]) => xs.reduce((s, x) => s.plus(x), CERO);
const dinero = (d: Prisma.Decimal) => d.toFixed(2);

export interface Indicador {
  clave: string;
  nombre: string;
  /** Cantidad, porcentaje o importe en texto decimal; null = no aplica o sin dato (nunca se sustituye por cero). */
  valor: number | string | null;
  unidad: 'cantidad' | 'COP' | '%';
  numerador?: number | string;
  denominador?: number | string;
  nota?: string;
}
export interface Fuente { modulo: string; estado: EstadoFuente; consultadoEn: string; referencia: string; nota?: string }
export interface Seccion { clave: string; titulo: string; indicadores: Indicador[]; detalle?: { columnas: string[]; filas: (string | number)[][] } }
export interface Consulta { condominioId: string; inicio: string; fin: string; corte: string; filtros: { activoId?: string; responsableId?: string } }
export interface Resultado { seccion: Seccion; fuente: Fuente }

const ind = (clave: string, nombre: string, valor: Indicador['valor'], unidad: Indicador['unidad'], extra: Partial<Indicador> = {}): Indicador => ({ clave, nombre, valor, unidad, ...extra });
const rango = (c: Consulta) => ({ gte: fecha(c.inicio), lte: fecha(c.fin) });
const hasta = (c: Consulta) => ({ lte: fecha(c.corte) });

const COLECTORES: Record<string, { titulo: string; modulo: string; referencia: string; leer: (tx: Tx, c: Consulta) => Promise<{ indicadores: Indicador[]; detalle?: Seccion['detalle']; vacia: boolean }> }> = {
  pqrs: {
    titulo: 'PQRS', modulo: 'PQRS (REQ-009)', referencia: 'pqrs_caso',
    async leer(tx, c) {
      const radicadas = await tx.pqrsCaso.findMany({ where: { condominioId: c.condominioId, fechaRadicacion: rango(c) }, select: { estado: true, tipo: true } });
      const cerradas = await tx.pqrsCaso.count({ where: { condominioId: c.condominioId, fechaCierre: rango(c) } });
      const vencidas = await tx.pqrsCaso.count({ where: { condominioId: c.condominioId, estado: { in: ['RADICADA', 'EN_GESTION'] }, fechaRadicacion: hasta(c), fechaVencimiento: { lt: fecha(c.corte) } } });
      const porTipo = new Map<string, number>();
      for (const r of radicadas) porTipo.set(r.tipo, (porTipo.get(r.tipo) ?? 0) + 1);
      return {
        vacia: radicadas.length === 0 && cerradas === 0,
        indicadores: [ind('pqrs_radicadas', 'Casos radicados en el período', radicadas.length, 'cantidad'), ind('pqrs_cerradas', 'Casos cerrados en el período', cerradas, 'cantidad'), ind('pqrs_vencidas', 'Casos abiertos vencidos al corte', vencidas, 'cantidad')],
        detalle: { columnas: ['Tipo', 'Casos'], filas: [...porTipo].map(([t, n]) => [t, n]) },
      };
    },
  },
  contratos: {
    titulo: 'Contratos', modulo: 'Contratos (REQ-010)', referencia: 'contrato',
    async leer(tx, c) {
      const vigentes = await tx.contrato.findMany({ where: { condominioId: c.condominioId, estado: 'VIGENTE', fechaInicio: hasta(c) }, select: { valor: true, fechaFin: true } });
      const limite = new Date(fecha(c.corte).getTime() + 60 * 86_400_000);
      const porVencer = vigentes.filter((v) => v.fechaFin >= fecha(c.corte) && v.fechaFin <= limite).length;
      return {
        vacia: vigentes.length === 0,
        indicadores: [ind('contratos_vigentes', 'Contratos vigentes al corte', vigentes.length, 'cantidad'), ind('contratos_por_vencer', 'Vencen en los 60 días siguientes al corte', porVencer, 'cantidad'), ind('contratos_valor', 'Valor de contratos vigentes', dinero(suma(vigentes.map((v) => v.valor))), 'COP')],
      };
    },
  },
  juridico: {
    titulo: 'Gestión jurídica', modulo: 'Jurídico (REQ-008)', referencia: 'expediente_juridico',
    async leer(tx, c) {
      // Solo agregados: sin partes, radicados ni datos personales (minimización).
      const abiertos = await tx.expedienteJuridico.count({ where: { condominioId: c.condominioId, fechaApertura: rango(c) } });
      const cerrados = await tx.expedienteJuridico.count({ where: { condominioId: c.condominioId, fechaCierre: rango(c) } });
      const activos = await tx.expedienteJuridico.count({ where: { condominioId: c.condominioId, fechaApertura: hasta(c), estado: { notIn: ['CERRADO', 'ARCHIVADO'] } } });
      return { vacia: abiertos + cerrados + activos === 0, indicadores: [ind('jur_abiertos', 'Expedientes abiertos en el período', abiertos, 'cantidad'), ind('jur_cerrados', 'Expedientes cerrados en el período', cerrados, 'cantidad'), ind('jur_activos', 'Expedientes activos al corte', activos, 'cantidad')] };
    },
  },
  tareas: {
    titulo: 'Cumplimiento de tareas', modulo: 'Tareas (REQ-012)', referencia: 'tarea',
    async leer(tx, c) {
      const filas = await tx.tarea.findMany({ where: { condominioId: c.condominioId, vencimientoOriginal: rango(c), estado: { not: 'CANCELADA' }, ...(c.filtros.responsableId ? { responsableId: c.filtros.responsableId } : {}) }, select: { estado: true, cerradoEn: true, vencimientoOriginal: true } });
      const aTiempo = filas.filter((t) => t.estado === 'FINALIZADA' && t.cerradoEn && t.cerradoEn <= t.vencimientoOriginal && t.cerradoEn <= fecha(c.corte)).length;
      const pendientes = filas.filter((t) => t.estado !== 'FINALIZADA').length;
      return { vacia: filas.length === 0, indicadores: [ind('tareas_con_vencimiento', 'Tareas con vencimiento en el período', filas.length, 'cantidad'), ind('tareas_a_tiempo', 'Completadas dentro del plazo', aTiempo, 'cantidad'), ind('tareas_cumplimiento', 'Cumplimiento', cumplimientoPorcentaje(aTiempo, filas.length), '%', { numerador: aTiempo, denominador: filas.length, nota: filas.length ? undefined : 'No aplica: sin tareas con vencimiento en el período' }), ind('tareas_pendientes', 'Pendientes', pendientes, 'cantidad')] };
    },
  },
  documentos: {
    titulo: 'Expedientes documentales', modulo: 'Documentos (REQ-006)', referencia: 'expediente_digital',
    async leer(tx, c) {
      const n = await tx.expedienteDigital.count({ where: { condominioId: c.condominioId, createdAt: { gte: fecha(c.inicio), lte: new Date(fecha(c.fin).getTime() + 86_400_000) } } });
      return { vacia: n === 0, indicadores: [ind('doc_expedientes', 'Expedientes creados en el período', n, 'cantidad')] };
    },
  },
  ingresos: {
    titulo: 'Ingresos y causación', modulo: 'Recaudos y cartera (REQ-003/004)', referencia: 'recaudo · movimiento_cartera',
    async leer(tx, c) {
      const rec = await tx.recaudo.findMany({ where: { condominioId: c.condominioId, estado: 'VERIFICADO', fechaPago: rango(c) }, select: { valor: true } });
      const cargos = await tx.movimientoCartera.findMany({ where: { condominioId: c.condominioId, tipo: 'CARGO', fecha: rango(c) }, select: { valor: true } });
      return { vacia: rec.length === 0 && cargos.length === 0, indicadores: [ind('ing_recaudado', 'Recaudo verificado (efectivo)', dinero(suma(rec.map((r) => r.valor))), 'COP', { nota: 'Recaudo verificado en el período; no es lo mismo que lo causado' }), ind('ing_causado', 'Causado (cargos de cartera)', dinero(suma(cargos.map((r) => r.valor))), 'COP'), ind('ing_pagos', 'Pagos verificados', rec.length, 'cantidad')] };
    },
  },
  cartera: {
    titulo: 'Cartera al corte', modulo: 'Cartera (REQ-004)', referencia: 'obligacion · movimiento_cartera',
    async leer(tx, c) {
      const obligaciones = await tx.obligacion.findMany({ where: { condominioId: c.condominioId, fechaEmision: hasta(c) }, select: { id: true, fechaVencimiento: true } });
      const movs = await tx.movimientoCartera.findMany({ where: { condominioId: c.condominioId, fecha: hasta(c) }, select: { obligacionId: true, tipo: true, valor: true } });
      const por = new Map<string, { tipo: (typeof movs)[number]['tipo']; valor: Prisma.Decimal }[]>();
      for (const m of movs) (por.get(m.obligacionId) ?? por.set(m.obligacionId, []).get(m.obligacionId)!).push(m);
      let total = CERO; let vencida = CERO; let conSaldo = 0;
      for (const o of obligaciones) {
        const s = calcularSaldo(por.get(o.id) ?? [], iso(o.fechaVencimiento), c.corte);
        if (s.saldo.gt(0)) { total = total.plus(s.saldo); conSaldo += 1; if (s.vencida) vencida = vencida.plus(s.saldo); }
      }
      return { vacia: obligaciones.length === 0, indicadores: [ind('car_saldo', 'Cartera total al corte', dinero(total), 'COP', { nota: 'Saldo calculado de los movimientos hasta la fecha de corte' }), ind('car_vencida', 'Cartera vencida al corte', dinero(vencida), 'COP'), ind('car_obligaciones', 'Obligaciones con saldo', conSaldo, 'cantidad')] };
    },
  },
  gastos: {
    titulo: 'Gastos ejecutados', modulo: 'Gastos (REQ-011)', referencia: 'gasto_movimiento',
    async leer(tx, c) {
      const m = await tx.gastoMovimiento.findMany({ where: { condominioId: c.condominioId, tipo: { in: ['EJECUCION', 'REVERSO_EJECUCION'] }, fecha: rango(c) }, select: { tipo: true, importe: true } });
      const neto = suma(m.map((x) => (x.tipo === 'EJECUCION' ? x.importe : x.importe.neg())));
      return { vacia: m.length === 0, indicadores: [ind('gas_ejecutado', 'Gasto ejecutado neto en el período', dinero(neto), 'COP'), ind('gas_movimientos', 'Movimientos de ejecución', m.length, 'cantidad')] };
    },
  },
  presupuesto: {
    titulo: 'Ejecución presupuestal', modulo: 'Presupuesto (REQ-011)', referencia: 'presupuesto · gasto_movimiento',
    async leer(tx, c) {
      const anio = Number(c.corte.slice(0, 4));
      const p = await tx.presupuesto.findFirst({ where: { condominioId: c.condominioId, vigencia: anio, estado: { in: ['APROBADO', 'CERRADO'] } }, include: { rubros: { select: { id: true, padreId: true, inicial: true } } } });
      if (!p) return { vacia: true, indicadores: [] };
      const padres = new Set(p.rubros.map((r) => r.padreId).filter(Boolean));
      const hojas = p.rubros.filter((r) => !padres.has(r.id));
      const s: Sumas = { ...sumasVacias(), inicial: suma(hojas.map((r) => r.inicial)) };
      const mods = await tx.presupuestoModificacion.findMany({ where: { condominioId: c.condominioId, presupuestoId: p.id, estado: 'APROBADA', decididoEn: { lte: new Date(fecha(c.corte).getTime() + 86_400_000) } }, select: { tipo: true, importe: true } });
      for (const m of mods) { if (m.tipo === 'ADICION') s.adiciones = s.adiciones.plus(m.importe); else if (m.tipo === 'REDUCCION') s.reducciones = s.reducciones.plus(m.importe); }
      const movs = await tx.gastoMovimiento.findMany({ where: { condominioId: c.condominioId, presupuestoId: p.id, fecha: hasta(c) }, select: { tipo: true, importe: true } });
      for (const m of movs) {
        if (m.tipo === 'EJECUCION') s.ejecucion = s.ejecucion.plus(m.importe);
        else if (m.tipo === 'REVERSO_EJECUCION') s.reversoEjecucion = s.reversoEjecucion.plus(m.importe);
      }
      const saldos = calcularSaldos(s);
      const pct = ejecucionPorcentaje(saldos.ejecutado.toString(), saldos.vigente.toString());
      return { vacia: false, indicadores: [ind('pre_vigente', 'Presupuesto vigente', dinero(saldos.vigente), 'COP'), ind('pre_ejecutado', 'Ejecutado acumulado al corte', dinero(saldos.ejecutado), 'COP'), ind('pre_ejecucion', 'Ejecución presupuestal', pct, '%', { numerador: dinero(saldos.ejecutado), denominador: dinero(saldos.vigente), nota: pct === null ? 'No aplica: presupuesto vigente en cero' : undefined })] };
    },
  },
  mantenimiento: {
    titulo: 'Mantenimiento', modulo: 'Mantenimiento (REQ-014)', referencia: 'mant_orden · mant_costo',
    async leer(tx, c) {
      const ordenes = await tx.mantOrden.findMany({
        where: { condominioId: c.condominioId, plazoOriginal: rango(c), estado: { not: 'CANCELADA' }, ...(c.filtros.activoId ? { activoId: c.filtros.activoId } : {}), ...(c.filtros.responsableId ? { responsableId: c.filtros.responsableId } : {}) },
        include: { costos: { select: { importe: true } }, activoRef: { select: { codigo: true } } },
      });
      const aTiempo = ordenes.filter((o) => o.estado === 'CERRADA' && o.cerradoEn && o.cerradoEn <= o.plazoOriginal && o.cerradoEn <= fecha(c.corte)).length;
      const pendientes = ordenes.filter((o) => o.estado !== 'CERRADA').length;
      const costo = suma(ordenes.flatMap((o) => o.costos.map((x) => x.importe)));
      const porActivo = new Map<string, { n: number; costo: Prisma.Decimal }>();
      for (const o of ordenes) { const a = porActivo.get(o.activoRef.codigo) ?? { n: 0, costo: CERO }; a.n += 1; a.costo = a.costo.plus(suma(o.costos.map((x) => x.importe))); porActivo.set(o.activoRef.codigo, a); }
      return {
        vacia: ordenes.length === 0,
        indicadores: [ind('man_ordenes', 'Órdenes con plazo en el período', ordenes.length, 'cantidad'), ind('man_a_tiempo', 'Cerradas dentro del plazo', aTiempo, 'cantidad'), ind('man_cumplimiento', 'Cumplimiento de mantenimiento', cumplimientoPorcentaje(aTiempo, ordenes.length), '%', { numerador: aTiempo, denominador: ordenes.length, nota: ordenes.length ? undefined : 'No aplica: sin órdenes con plazo en el período' }), ind('man_pendientes', 'Órdenes pendientes', pendientes, 'cantidad'), ind('man_costo', 'Costo real de las órdenes', dinero(costo), 'COP')],
        detalle: { columnas: ['Activo', 'Órdenes', 'Costo real'], filas: [...porActivo].map(([a, v]) => [a, v.n, dinero(v.costo)]) },
      };
    },
  },
};

export const SECCIONES_DISPONIBLES = Object.keys(COLECTORES);

/** Consulta una fuente; si falla o no tiene datos lo dice expresamente (RN-05), nunca sustituye por cero. */
export async function consultarSeccion(tx: Tx, clave: string, c: Consulta): Promise<Resultado> {
  const def = COLECTORES[clave];
  if (!def) throw new Error(`Sección desconocida: ${clave}`);
  const consultadoEn = new Date().toISOString();
  try {
    const r = await def.leer(tx, c);
    const estado: EstadoFuente = r.vacia ? 'SIN_DATOS' : 'DISPONIBLE';
    return {
      seccion: { clave, titulo: def.titulo, indicadores: r.indicadores, detalle: r.detalle },
      fuente: { modulo: def.modulo, estado, consultadoEn, referencia: def.referencia, nota: r.vacia ? 'Sin registros en la fuente para el período' : undefined },
    };
  } catch {
    return { seccion: { clave, titulo: def.titulo, indicadores: [] }, fuente: { modulo: def.modulo, estado: 'NO_DISPONIBLE', consultadoEn, referencia: def.referencia, nota: 'Fuente no disponible' } };
  }
}
