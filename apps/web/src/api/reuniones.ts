import type { EstadoActa, EstadoReunion, TipoReunion } from '@zulu/shared';
import { api, apiArchivo } from './cliente';

export interface ReunionResumen {
  id: string;
  codigo: string;
  tipo: TipoReunion;
  titulo: string;
  fechaHora: string;
  lugar: string | null;
  estado: EstadoReunion;
  participantes: number;
  grabaciones: number;
  actaEstado: EstadoActa | null;
}
export interface Participante {
  id: string;
  nombre: string;
  calidad: string;
  coeficiente: number | null;
  presente: boolean;
  autorizaGrabacion: boolean | null;
}
export interface Segmento {
  id: string;
  orden: number;
  inicioSeg: number | null;
  interlocutor: string | null;
  texto: string;
  textoOriginal: string;
  editado: boolean;
}
export interface Decision {
  id: string;
  tipo: 'DECISION' | 'PROPOSICION' | 'VOTACION';
  texto: string;
  votosFavor: number | null;
  votosContra: number | null;
  votosAbstencion: number | null;
  estado: 'SUGERIDA' | 'VALIDADA' | 'DESCARTADA';
  origen: string;
  segmentoId: string | null;
}
export interface Compromiso {
  id: string;
  texto: string;
  responsable: string | null;
  fechaLimite: string | null;
  estado: 'SUGERIDA' | 'VALIDADA' | 'DESCARTADA';
  origen: string;
  tareaId: string | null;
  segmentoId: string | null;
}
export interface Firma { id: string; usuarioId: string; nombre: string; cargo: string; firmadoEn: string | null; huella: string | null }
export interface VersionActa {
  id: string;
  numero: number;
  estado: EstadoActa;
  contenido: string;
  origen: string;
  proveedor: string | null;
  autor: string | null;
  autorId: string;
  aprobadoPor: string | null;
  aprobadoEn: string | null;
  motivoDevolucion: string | null;
  huella: string | null;
  marcasPendientes: number;
  firmas: Firma[];
}
export interface Grabacion { id: string; nombreArchivo: string; mime: string; tamano: number; sha256: string; origen: string; createdAt: string }
export interface Transcripcion { id: string; proveedor: string; estado: 'PROCESANDO' | 'LISTA' | 'FALLIDA'; error: string | null; createdAt: string }
export interface ReunionDetalle {
  id: string;
  codigo: string;
  tipo: TipoReunion;
  titulo: string;
  fechaHora: string;
  lugar: string | null;
  ordenDelDia: string | null;
  estado: EstadoReunion;
  autorizaGrabacion: boolean;
  notaAutorizacion: string | null;
  participantes: Participante[];
  quorum: { presentes: number; coeficientePresente: number | null; porcentaje: number | null };
  grabaciones: Grabacion[];
  transcripciones: Transcripcion[];
  transcripcionVigenteId: string | null;
  segmentos: Segmento[];
  decisiones: Decision[];
  compromisos: Compromiso[];
  acta: { id: string; versiones: VersionActa[] } | null;
  eventos: { id: string; accion: string; actor: string | null; motivo: string | null; createdAt: string }[];
}
export interface ProveedorIa {
  finalidad: 'TRANSCRIPCION' | 'REDACCION';
  proveedor: string;
  endpoint: string | null;
  modelo: string | null;
  activo: boolean;
  tieneClave: boolean;
  claveUltimos4: string | null;
  externo: boolean;
  opciones: string[];
  cifradoDisponible: boolean;
}

const post = <T = unknown>(ruta: string, cuerpo: unknown = {}) => api<T>(ruta, { metodo: 'POST', cuerpo });
const patch = <T = unknown>(ruta: string, cuerpo: unknown) => api<T>(ruta, { metodo: 'PATCH', cuerpo });
const filtros = (f: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  Object.entries(f).forEach(([k, v]) => v && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const reunionesApi = {
  listar: (f: { tipo?: string; estado?: string; buscar?: string } = {}) => api<ReunionResumen[]>(`/reuniones${filtros(f)}`),
  crear: (d: object) => post<{ id: string; codigo: string }>('/reuniones', d),
  detalle: (id: string) => api<ReunionDetalle>(`/reuniones/${id}`),
  actualizar: (id: string, d: object) => patch(`/reuniones/${id}`, d),
  realizada: (id: string) => post(`/reuniones/${id}/realizada`),
  cancelar: (id: string, motivo: string) => post(`/reuniones/${id}/cancelar`, { motivo }),
  agregarParticipante: (id: string, d: object) => post(`/reuniones/${id}/participantes`, d),
  actualizarParticipante: (id: string, pid: string, d: object) => patch(`/reuniones/${id}/participantes/${pid}`, d),
  quitarParticipante: (id: string, pid: string) => api(`/reuniones/${id}/participantes/${pid}`, { metodo: 'DELETE' }),
  subirGrabacion: (id: string, archivo: Blob, nombre: string, origen: 'CARGA' | 'GRABADA') => {
    const f = new FormData();
    f.append('archivo', archivo, nombre);
    f.append('origen', origen);
    return api(`/reuniones/${id}/grabaciones`, { metodo: 'POST', cuerpo: f });
  },
  audio: (id: string, gid: string) => apiArchivo(`/reuniones/${id}/grabaciones/${gid}/archivo`),
  transcribir: (id: string) => post(`/reuniones/${id}/transcripciones`),
  transcripcionManual: (id: string, texto: string) => post(`/reuniones/${id}/transcripciones/manual`, { texto }),
  editarSegmento: (id: string, sid: string, d: { texto: string; interlocutor: string | null }) => patch(`/reuniones/${id}/segmentos/${sid}`, d),
  sugerencias: (id: string, fuente: 'REGLAS' | 'IA') => post<{ decisiones: number; compromisos: number; descartadas: number }>(`/reuniones/${id}/sugerencias`, { fuente }),
  crearDecision: (id: string, d: object) => post(`/reuniones/${id}/decisiones`, d),
  actualizarDecision: (id: string, did: string, d: object) => patch(`/reuniones/${id}/decisiones/${did}`, d),
  crearCompromiso: (id: string, d: object) => post(`/reuniones/${id}/compromisos`, d),
  validarCompromiso: (id: string, cid: string, d: object) => post<{ tarea: { codigo: string } | null; aviso?: string }>(`/reuniones/${id}/compromisos/${cid}/validar`, d),
  descartarCompromiso: (id: string, cid: string) => post(`/reuniones/${id}/compromisos/${cid}/descartar`),
  generarActa: (id: string, modo: 'PLANTILLA' | 'IA') => post(`/reuniones/${id}/acta/generar`, { modo }),
  editarActa: (id: string, vid: string, contenido: string) => patch(`/reuniones/${id}/acta/versiones/${vid}`, { contenido }),
  accionActa: (id: string, vid: string, accion: 'enviar' | 'devolver' | 'aprobar' | 'firmar' | 'publicar' | 'anular', d: object = {}) =>
    post(`/reuniones/${id}/acta/versiones/${vid}/${accion}`, d),
  exportarActa: (id: string, vid: string, formato: 'pdf' | 'word') => apiArchivo(`/reuniones/${id}/acta/versiones/${vid}/exportar?formato=${formato}`),
  proveedores: () => api<ProveedorIa[]>('/reuniones/proveedores'),
  guardarProveedor: (finalidad: string, d: object) => api(`/reuniones/proveedores/${finalidad}`, { metodo: 'PUT', cuerpo: d }),
};
