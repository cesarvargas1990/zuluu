import type { EstadoSolicitudGasto, NivelAlertaPresupuestal } from '@zulu/shared';
import { api, apiArchivo } from './cliente';

export interface SaldosRubro {
  inicial: string; vigente: string; pendiente: string; ejecutado: string; disponible: string; porcentajeUsado: number; alerta: NivelAlertaPresupuestal;
}
export interface Presupuesto { id: string; vigencia: number; nombre: string; estado: 'BORRADOR' | 'APROBADO' | 'CERRADO' }
export interface FilaRubro extends SaldosRubro { id: string; codigo: string; nombre: string; padreId: string | null; esHoja: boolean }
export interface Matriz { presupuesto: Presupuesto; rubros: FilaRubro[]; total: SaldosRubro }
export interface Tablero {
  presupuesto: Presupuesto | null; total?: SaldosRubro; solicitudesPorEstado?: Record<string, number>; pendientesAprobacion?: number;
  alertas?: (SaldosRubro & { id: string; codigo: string; nombre: string })[];
}
export interface FilaSolicitud {
  id: string; codigo: string; concepto: string; monto: string; fecha: string | null; estado: EstadoSolicitudGasto; rubro: { codigo: string; nombre: string };
  proveedor: string | null; contrato: string | null; solicitante: string | null; solicitanteId: string; responsable: string | null; presupuestoId: string;
}
export interface DetalleSolicitud extends FilaSolicitud {
  expedienteDigitalId: string; motivoDecision: string | null; soportes: number;
  niveles: { orden: number; rol: string | null; estado: 'APROBADO' | 'ACTUAL' | 'PENDIENTE' }[];
  autorizaciones: { id: string; nivel: number; rol: string | null; decision: 'APROBADO' | 'RECHAZADO'; motivo: string | null; actor: string | null; fecha: string }[];
  movimientos: { id: string; tipo: string; importe: string; referencia: string | null; motivo: string | null; fecha: string | null; actor: string | null; reversada: boolean }[];
  comprometido: string; pendiente: string; ejecutado: string; disponibleRubro: string;
}
export interface Modificacion {
  id: string; tipo: string; importe: string; motivo: string; estado: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA'; origen: { codigo: string; nombre: string } | null;
  destino: { codigo: string; nombre: string } | null; solicitadoPor: string | null; solicitadoPorId: string; decididoPor: string | null; motivoDecision: string | null;
}
export interface Nivel { id: string; orden: number; montoDesde: string; rol: string; activo: boolean; rubro: { codigo: string; nombre: string } | null }
export interface Conciliacion { cuadra: boolean; diferencias: { rubro: string; concepto: string; detalle: string }[]; totalVigente: string; solicitudesPendientes: number }
export interface Movimiento {
  id: string; fecha: string; tipo: string; importe: string; rubro: { codigo: string; nombre: string }; solicitudId: string; solicitud: string;
  referencia: string | null; motivo: string | null; actor: string | null; reversada: boolean;
}
export interface FiltrosSolicitud { presupuestoId?: string; estado?: string }

const post = (ruta: string, cuerpo: Record<string, unknown> = {}) => api(ruta, { metodo: 'POST', cuerpo });
const query = (f: FiltrosSolicitud) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const gastosApi = {
  tablero: (presupuestoId?: string) => api<Tablero>(`/gastos/tablero${presupuestoId ? `?presupuestoId=${presupuestoId}` : ''}`),
  presupuestos: () => api<Presupuesto[]>('/gastos/presupuestos'),
  crearPresupuesto: (d: Record<string, unknown>) => post('/gastos/presupuestos', d),
  matriz: (id: string) => api<Matriz>(`/gastos/presupuestos/${id}/matriz`),
  matrizExcel: (id: string) => apiArchivo(`/gastos/presupuestos/${id}/matriz.xlsx`),
  crearRubro: (id: string, d: Record<string, unknown>) => post(`/gastos/presupuestos/${id}/rubros`, d),
  aprobarPresupuesto: (id: string) => post(`/gastos/presupuestos/${id}/aprobar`),
  cerrarPresupuesto: (id: string, d: Record<string, unknown>) => post(`/gastos/presupuestos/${id}/cerrar`, d),
  movimientos: (id: string) => api<Movimiento[]>(`/gastos/presupuestos/${id}/movimientos`),
  conciliacion: (id: string) => api<Conciliacion>(`/gastos/presupuestos/${id}/conciliacion`),
  modificaciones: (id: string) => api<Modificacion[]>(`/gastos/presupuestos/${id}/modificaciones`),
  solicitarModificacion: (id: string, d: Record<string, unknown>) => post(`/gastos/presupuestos/${id}/modificaciones`, d),
  decidirModificacion: (id: string, d: Record<string, unknown>) => post(`/gastos/modificaciones/${id}/decision`, d),
  niveles: () => api<Nivel[]>('/gastos/niveles'),
  crearNivel: (d: Record<string, unknown>) => post('/gastos/niveles', d),
  desactivarNivel: (id: string) => api(`/gastos/niveles/${id}/desactivar`, { metodo: 'PATCH', cuerpo: {} }),
  solicitudes: (f: FiltrosSolicitud = {}) => api<FilaSolicitud[]>(`/gastos/solicitudes${query(f)}`),
  crearSolicitud: (d: Record<string, unknown>) => api<{ id: string; codigo: string; expedienteDigitalId: string; mensaje: string }>('/gastos/solicitudes', { metodo: 'POST', cuerpo: d }),
  solicitud: (id: string) => api<DetalleSolicitud>(`/gastos/solicitudes/${id}`),
  enviar: (id: string) => post(`/gastos/solicitudes/${id}/enviar`),
  decidir: (id: string, d: Record<string, unknown>) => post(`/gastos/solicitudes/${id}/decision`, d),
  ejecutar: (id: string, d: Record<string, unknown>) => post(`/gastos/solicitudes/${id}/ejecuciones`, d),
  cancelar: (id: string, motivo: string) => post(`/gastos/solicitudes/${id}/cancelar`, { motivo }),
  reversar: (movimientoId: string, motivo: string) => post(`/gastos/movimientos/${movimientoId}/reversar`, { motivo }),
};
