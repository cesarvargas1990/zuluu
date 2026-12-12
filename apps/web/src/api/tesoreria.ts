import { api, apiArchivo } from './cliente';

const consulta = (f: object) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};
const post = <T = unknown>(ruta: string, cuerpo: unknown = {}) => api<T>(ruta, { metodo: 'POST', cuerpo });

export type TipoCuenta = 'CORRIENTE' | 'AHORROS' | 'CAJA';
export interface Cuenta {
  id: string; codigo: string; nombre: string; banco: string | null; tipo: TipoCuenta; ultimosDigitos: string | null; activa: boolean;
  saldoInicial: string; fechaSaldoInicial: string; saldoBanco: string;
}
export type EstadoMovimiento = 'CONCILIADO' | 'CON_PARTIDA' | 'PENDIENTE';
export interface Movimiento {
  id: string; cuentaId: string; cuenta: string; fecha: string; descripcion: string; referencia: string | null; valor: string; estado: EstadoMovimiento;
  vinculo: { id: string; tipoOrigen: string; origenId: string | null; automatico: boolean; nota: string | null } | null;
}
export interface Candidatos { tipo: 'RECAUDO' | 'GASTO'; items: { id: string; etiqueta: string; fecha: string; detalle: string; valor: string }[] }
export interface Partida { id: string; codigo: string; cuentaId: string; movimientoId: string | null; tipo: string; descripcion: string; valor: string; fecha: string; estado: 'ABIERTA' | 'RESUELTA'; resolucion: string | null }
export interface Transferencia { id: string; fecha: string; origen: string; destino: string; valor: string; referencia: string | null; motivo: string | null }
export type EstadoConciliacion = 'BORRADOR' | 'EN_REVISION' | 'APROBADA' | 'CERRADA';
export interface ConciliacionLista { id: string; cuentaId: string; cuenta: string; periodo: string; estado: EstadoConciliacion }
export interface ConciliacionDetalle {
  id: string; cuentaId: string; cuenta: string; periodo: string; estado: EstadoConciliacion; motivoDevolucion: string | null;
  movimientos: { total: number; conciliados: number; conPartida: number; pendientes: number };
  saldoBanco: string; saldoLibros: string; diferencia: string; partidasAbiertas: { cantidad: number; valor: string };
  extractos: { id: string; archivo: string; saldoInicial: string; saldoFinal: string }[]; bloqueos: string[]; puedeEnviar: boolean;
  eventos?: { id: string; accion: string; motivo: string | null; creadoEn: string }[];
}
export interface PanelTesoreria {
  desde: string; hasta: string;
  cuentas: { cuentaId: string; codigo: string; nombre: string; activa: boolean; saldoActual: string; ingresos: string; egresos: string; transferenciasEntrantes: string; transferenciasSalientes: string; sinConciliar: number }[];
  flujo: { periodo: string; ingresos: string; egresos: string; neto: string }[];
  disponibilidad: { saldoTotal: string; comprometidoPendiente: string; disponible: string };
}
export interface ResultadoImportacion { id: string; importadas: number; duplicadas: number; errores: { fila: number; motivo: string }[]; cuadra: boolean; diferencia: string }

export const tesoreriaApi = {
  cuentas: () => api<Cuenta[]>('/tesoreria/cuentas'),
  crearCuenta: (d: Record<string, unknown>) => post<{ id: string }>('/tesoreria/cuentas', d),
  actualizarCuenta: (id: string, d: Record<string, unknown>) => api(`/tesoreria/cuentas/${id}`, { metodo: 'PATCH', cuerpo: d }),
  importar: (cuentaId: string, archivo: File, datos: { periodo: string; saldoInicial: string; saldoFinal: string }) => {
    const f = new FormData();
    f.append('archivo', archivo);
    for (const [k, v] of Object.entries(datos)) f.append(k, v);
    return api<ResultadoImportacion>(`/tesoreria/cuentas/${cuentaId}/extractos`, { metodo: 'POST', cuerpo: f });
  },
  movimientos: (f: { cuentaId?: string; estado?: string; periodo?: string } = {}) => api<Movimiento[]>(`/tesoreria/movimientos${consulta(f)}`),
  candidatos: (id: string) => api<Candidatos>(`/tesoreria/movimientos/${id}/candidatos`),
  vincular: (id: string, d: Record<string, unknown>) => post(`/tesoreria/movimientos/${id}/vincular`, d),
  deshacer: (vinculoId: string, motivo: string) => post(`/tesoreria/vinculos/${vinculoId}/deshacer`, { motivo }),
  automatica: (cuentaId: string, periodo: string) => post<{ evaluados: number; cruzados: number; pendientes: number }>('/tesoreria/conciliacion-automatica', { cuentaId, periodo }),
  partidas: (f: { cuentaId?: string; estado?: string } = {}) => api<Partida[]>(`/tesoreria/partidas${consulta(f)}`),
  crearPartida: (d: Record<string, unknown>) => post<{ id: string; codigo: string }>('/tesoreria/partidas', d),
  resolverPartida: (id: string, resolucion: string) => post(`/tesoreria/partidas/${id}/resolver`, { resolucion }),
  transferencias: () => api<Transferencia[]>('/tesoreria/transferencias'),
  transferir: (d: Record<string, unknown>) => post('/tesoreria/transferencias', d),
  panel: (f: { desde?: string; hasta?: string; cuentaId?: string } = {}) => api<PanelTesoreria>(`/tesoreria/panel${consulta(f)}`),
  excel: (f: { desde?: string; hasta?: string; cuentaId?: string } = {}) => apiArchivo(`/tesoreria/reportes/tesoreria${consulta(f)}`),
  conciliaciones: (cuentaId?: string) => api<ConciliacionLista[]>(`/tesoreria/conciliaciones${consulta({ cuentaId })}`),
  abrir: (cuentaId: string, periodo: string) => post<ConciliacionDetalle>('/tesoreria/conciliaciones', { cuentaId, periodo }),
  detalle: (id: string) => api<ConciliacionDetalle>(`/tesoreria/conciliaciones/${id}`),
  accion: (id: string, accion: 'enviar' | 'aprobar' | 'devolver' | 'cerrar' | 'reabrir', motivo?: string) => post(`/tesoreria/conciliaciones/${id}/${accion}`, motivo ? { motivo } : {}),
};
