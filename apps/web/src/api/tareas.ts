import type { EstadoTarea, Semaforo } from '@zulu/shared';
import { api, apiArchivo } from './cliente';

export interface FilaTarea {
  id: string; codigo: string; titulo: string; categoria: string; origen: string; referencia: string | null; prioridad: string; estado: EstadoTarea; avance: number;
  inicio: string | null; vencimiento: string; vencimientoOriginal: string | null; reprogramada: boolean; responsableId: string; responsable: string | null;
  supervisorId: string | null; supervisor: string | null; semaforo: Semaforo; cerradoEn: string | null; serieId: string | null;
}
export interface DetalleTarea extends FilaTarea {
  descripcion: string | null; requiereEvidencia: boolean; requiereValidacion: boolean; evidencias: number; expedienteDigitalId: string;
  puede: { actualizar: boolean; cerrar: boolean; reasignar: boolean; reabrir: boolean };
  eventos: { id: string; accion: string; actor: string | null; anterior: Record<string, unknown> | null; nuevo: Record<string, unknown> | null; motivo: string | null; fecha: string }[];
  alertas: { id: string; tipo: string; destinatario: string | null; estado: string; intentos: number; detalle: string | null }[];
}
export interface TableroTareas {
  total: number; semaforos: Record<Semaforo, number>; porEstado: Record<string, number>; mias: number; cierreOportuno: number | null; finalizadas: number;
  config: ConfigTareas;
}
export interface ConfigTareas { umbralSemaforo: number; diasEscalamiento: number; requiereValidacion: boolean; requiereEvidencia: boolean }
export interface AlertaTarea { id: string; tipo: string; tareaId: string; codigo: string; titulo: string; vencimiento: string | null; destinatario: string | null; estado: string; intentos: number; detalle: string | null }
export interface SerieTarea { id: string; titulo: string; frecuencia: string; inicio: string | null; fin: string | null; activa: boolean; responsable: string | null; instancias: number }
export interface Calendario { desde: string; hasta: string; dias: { fecha: string; tareas: FilaTarea[] }[] }
export interface FiltrosTareas { estado?: string; origen?: string; responsableId?: string; desde?: string; hasta?: string; buscar?: string }

const post = (ruta: string, cuerpo: Record<string, unknown> = {}) => api(ruta, { metodo: 'POST', cuerpo });
const query = (f: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const tareasApi = {
  tablero: () => api<TableroTareas>('/tareas/tablero'),
  listar: (f: FiltrosTareas = {}) => api<FilaTarea[]>(`/tareas${query({ ...f })}`),
  calendario: (desde: string, hasta: string) => api<Calendario>(`/tareas/calendario${query({ desde, hasta })}`),
  alertas: () => api<AlertaTarea[]>('/tareas/alertas'),
  procesarAlertas: () => api<{ debidas: number; enviadas: number; fallidas: number; sinDestino: number }>('/tareas/alertas/procesar', { metodo: 'POST', cuerpo: {} }),
  series: () => api<SerieTarea[]>('/tareas/series'),
  crearSerie: (d: Record<string, unknown>) => post('/tareas/series', d),
  generarSerie: (id: string) => api<{ creadas: number; existentes: number; hasta: string }>(`/tareas/series/${id}/generar`, { metodo: 'POST', cuerpo: {} }),
  config: () => api<ConfigTareas>('/tareas/config'),
  actualizarConfig: (d: Record<string, unknown>) => api('/tareas/config', { metodo: 'PATCH', cuerpo: d }),
  excel: (f: FiltrosTareas = {}) => apiArchivo(`/tareas/reportes/listado${query({ ...f })}`),
  crear: (d: Record<string, unknown>) => api<{ id: string; codigo: string; mensaje: string }>('/tareas', { metodo: 'POST', cuerpo: d }),
  detalle: (id: string) => api<DetalleTarea>(`/tareas/${id}`),
  reasignar: (id: string, d: Record<string, unknown>) => post(`/tareas/${id}/reasignar`, d),
  reprogramar: (id: string, d: Record<string, unknown>) => post(`/tareas/${id}/reprogramar`, d),
  estado: (id: string, d: Record<string, unknown>) => post(`/tareas/${id}/estado`, d),
  avance: (id: string, d: Record<string, unknown>) => post(`/tareas/${id}/avance`, d),
  comentar: (id: string, texto: string) => post(`/tareas/${id}/comentarios`, { texto }),
  revision: (id: string) => post(`/tareas/${id}/revision`),
  cerrar: (id: string) => post(`/tareas/${id}/cerrar`),
  reabrir: (id: string, motivo: string) => post(`/tareas/${id}/reabrir`, { motivo }),
  cancelar: (id: string, motivo: string) => post(`/tareas/${id}/cancelar`, { motivo }),
};
