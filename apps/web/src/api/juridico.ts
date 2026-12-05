import type { EstadoExpedienteJuridico, EstadoVencimiento, TipoExpedienteJuridico } from '@zulu/shared';
import { api, apiArchivo } from './cliente';

export interface FilaExpediente {
  id: string; numero: number; codigo: string; tipo: TipoExpedienteJuridico; asunto: string; estado: EstadoExpedienteJuridico; prioridad: string;
  fechaApertura: string | null; radicado: string | null; autoridad: string | null; unidad: string | null; propietario: string | null;
  abogadoVigente: { id: string; nombre: string } | null; obligacionesAbiertas: number; obligacionesVencidas: number;
}
export interface Tablero {
  total: number; porEstado: Record<string, number>; porTipo: Record<string, number>;
  porAbogado: { abogadoId: string; nombre: string; activos: number }[]; vencidas: number; proximas: number;
}
export interface FilaAgenda {
  id: string; titulo: string; fechaLimite: string; estadoVencimiento: 'VENCIDA' | 'PROXIMA'; confirmada: boolean; prioridad: string;
  responsable: string | null; expedienteId: string; codigo: string; asunto: string;
}
export interface Abogado {
  id: string; nombre: string; identificacion: string; tarjetaProfesional: string | null; tipo: 'INTERNO' | 'EXTERNO';
  correo: string | null; telefono: string | null; usuarioId: string | null; activo: boolean; asignacionesVigentes: number;
}
export interface ObligacionJuridica {
  id: string; titulo: string; descripcion: string | null; responsable: string | null; fechaLimite: string | null; confirmada: boolean;
  prioridad: string; estado: 'ABIERTA' | 'EN_CURSO' | 'CUMPLIDA' | 'CANCELADA'; evidenciaCumplimiento: string | null;
  estadoVencimiento: EstadoVencimiento | null;
}
export interface DetalleJuridico {
  expediente: {
    id: string; codigo: string; numero: number; tipo: TipoExpedienteJuridico; asunto: string; descripcion: string | null; prioridad: string;
    estado: EstadoExpedienteJuridico; partes: string | null; origen: string | null; autoridad: string | null; radicado: string | null;
    fechaApertura: string | null; fechaCierre: string | null; resultadoCierre: string | null; expedienteDigitalId: string;
    unidad: { id: string; codigo: string } | null; propietario: { id: string; nombre: string } | null; responsable: { id: string; nombre: string } | null;
  };
  asignaciones: { id: string; inicio: string | null; fin: string | null; motivo: string | null; abogado: { id: string; nombre: string; tipo: string } }[];
  actuaciones: { id: string; tipo: string; fecha: string; descripcion: string; radicado: string | null; autorId: string; autor: string | null }[];
  obligaciones: ObligacionJuridica[];
  cartera: { id: string; numeroVisible: string; concepto: string; periodo: string; valor: string } | null;
}
export interface Filtros { buscar?: string; estado?: string; tipo?: string; prioridad?: string; abogadoId?: string }

const query = (f: Filtros) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};
const url = (id: string) => `/juridico/expedientes/${id}`;

export const juridicoApi = {
  tablero: () => api<Tablero>('/juridico/tablero'),
  agenda: (dias = 7) => api<FilaAgenda[]>(`/juridico/agenda?dias=${dias}`),
  listar: (f: Filtros = {}) => api<FilaExpediente[]>(`/juridico/expedientes${query(f)}`),
  listadoExcel: (f: Filtros = {}) => apiArchivo(`/juridico/reportes/listado${query(f)}`),
  abogados: () => api<Abogado[]>('/juridico/abogados'),
  crearAbogado: (data: Record<string, unknown>) => api('/juridico/abogados', { metodo: 'POST', cuerpo: data }),
  actualizarAbogado: (id: string, data: Record<string, unknown>) => api(`/juridico/abogados/${id}`, { metodo: 'PATCH', cuerpo: data }),
  crearExpediente: (data: Record<string, unknown>) => api<{ id: string; codigo: string }>('/juridico/expedientes', { metodo: 'POST', cuerpo: data }),
  detalle: (id: string) => api<DetalleJuridico>(url(id)),
  cambiarEstado: (id: string, data: Record<string, unknown>) => api(`${url(id)}/estado`, { metodo: 'POST', cuerpo: data }),
  asignar: (id: string, data: Record<string, unknown>) => api(`${url(id)}/asignaciones`, { metodo: 'POST', cuerpo: data }),
  actuacion: (id: string, data: Record<string, unknown>) => api(`${url(id)}/actuaciones`, { metodo: 'POST', cuerpo: data }),
  crearObligacion: (id: string, data: Record<string, unknown>) => api(`${url(id)}/obligaciones`, { metodo: 'POST', cuerpo: data }),
  actualizarObligacion: (id: string, obligacionId: string, data: Record<string, unknown>) => api(`${url(id)}/obligaciones/${obligacionId}`, { metodo: 'PATCH', cuerpo: data }),
};
