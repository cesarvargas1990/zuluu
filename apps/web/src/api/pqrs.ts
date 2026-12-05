import type { EstadoPqrs, TipoPqrs, VencimientoPqrs } from '@zulu/shared';
import { api, apiArchivo } from './cliente';

export interface FilaPqrs {
  id: string; numero: number; codigo: string; tipo: TipoPqrs; canal: string; asunto: string; estado: EstadoPqrs; prioridad: string;
  solicitante: string; unidad: string | null; fechaRadicacion: string | null; fechaVencimiento: string | null;
  responsableId: string | null; responsable: string | null; vencimiento: VencimientoPqrs;
}
export interface TableroPqrs {
  total: number; porEstado: Record<string, number>; vencimientos: Record<VencimientoPqrs, number>; sinResponsable: number;
}
export interface DetallePqrs {
  id: string; codigo: string; tipo: TipoPqrs; canal: string; asunto: string; descripcion: string; estado: EstadoPqrs; prioridad: string;
  solicitanteNombre: string; solicitanteCorreo: string | null; solicitanteTelefono: string | null; unidad: string | null;
  fechaRadicacion: string | null; fechaVencimiento: string | null; plazoDias: number | null; vencimiento: VencimientoPqrs;
  responsableId: string | null; responsable: string | null; evidenciaCierre: string | null; fechaCierre: string | null; expedienteDigitalId: string;
  asignaciones: { id: string; responsableId: string; inicio: string | null; fin: string | null; motivo: string | null }[];
  actuaciones: { id: string; tipo: string; descripcion: string; createdAt: string }[];
  respuestas: { id: string; version: number; canal: string; contenido: string; estado: 'ENVIADA' | 'FALLIDA' | 'REGISTRADA'; evidencia: string | null; detalle: string | null; createdAt: string }[];
}
export interface PlazoPqrs { id: string; tipo: TipoPqrs; dias: number; diasHabiles: boolean }
export interface FestivoPqrs { id: string; fecha: string; nombre: string }
export interface FiltrosPqrs { buscar?: string; estado?: string; tipo?: string }

const query = (f: FiltrosPqrs) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};
const url = (id: string) => `/pqrs/casos/${id}`;

export const pqrsApi = {
  tablero: () => api<TableroPqrs>('/pqrs/tablero'),
  listar: (f: FiltrosPqrs = {}) => api<FilaPqrs[]>(`/pqrs/casos${query(f)}`),
  listadoExcel: (f: FiltrosPqrs = {}) => apiArchivo(`/pqrs/reportes/listado${query(f)}`),
  radicar: (data: Record<string, unknown>) => api<{ id: string; codigo: string; codigoSeguimiento?: string; mensaje: string }>('/pqrs/casos', { metodo: 'POST', cuerpo: data }),
  detalle: (id: string) => api<DetallePqrs>(url(id)),
  asignar: (id: string, data: Record<string, unknown>) => api(`${url(id)}/asignar`, { metodo: 'POST', cuerpo: data }),
  actuacion: (id: string, descripcion: string) => api(`${url(id)}/actuaciones`, { metodo: 'POST', cuerpo: { descripcion } }),
  responder: (id: string, data: Record<string, unknown>) => api<{ estado: string; mensaje?: string }>(`${url(id)}/respuestas`, { metodo: 'POST', cuerpo: data }),
  cerrar: (id: string, evidencia: string) => api(`${url(id)}/cerrar`, { metodo: 'POST', cuerpo: { evidencia } }),
  anular: (id: string, motivo: string) => api(`${url(id)}/anular`, { metodo: 'POST', cuerpo: { motivo } }),
  plazos: () => api<PlazoPqrs[]>('/pqrs/plazos'),
  configurarPlazo: (data: Record<string, unknown>) => api('/pqrs/plazos', { metodo: 'POST', cuerpo: data }),
  festivos: () => api<FestivoPqrs[]>('/pqrs/festivos'),
  crearFestivo: (data: Record<string, unknown>) => api('/pqrs/festivos', { metodo: 'POST', cuerpo: data }),
};
