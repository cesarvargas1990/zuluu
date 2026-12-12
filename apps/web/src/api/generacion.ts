import type { EstadoDocumento, TipoDocumento, VariableDef } from '@zulu/shared';
import { api, apiArchivo } from './cliente';

const consulta = (f: object) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};
const post = <T = unknown>(ruta: string, cuerpo: unknown = {}) => api<T>(ruta, { metodo: 'POST', cuerpo });

export interface PlantillaResumen { id: string; codigo: string; nombre: string; tipo: TipoDocumento; tipoEtiqueta: string; descripcion: string | null; origen: 'MODELO' | 'PROPIA'; activa: boolean; versionPublicada: number | null; tieneBorrador: boolean; versiones: number }
export interface VersionPlantilla { id: string; numero: number; estado: 'BORRADOR' | 'PUBLICADA' | 'SUPERADA'; asunto: string; contenido: string; creadoPor: string | null; publicadaPor: string | null; publicadaEn: string | null; creadoEn: string; variables: string[] }
export type PlantillaCompleta = Omit<PlantillaResumen, 'versiones'> & { versiones: VersionPlantilla[] };
export interface DocumentoFila { id: string; codigo: string; titulo: string; tipo: TipoDocumento; tipoEtiqueta: string; estado: EstadoDocumento; version: number; creadoPor: string | null; creadoEn: string; aprobadoEn: string | null }
export interface VersionDocumento { numero: number; origen: 'GENERADA' | 'EDICION'; autor: string | null; creadoEn: string; asunto: string; contenido: string }
export interface DocumentoDetalle {
  id: string; codigo: string; titulo: string; tipo: TipoDocumento; tipoEtiqueta: string; estado: EstadoDocumento; version: number; asunto: string; contenido: string; pendientes: string[];
  creadoPor: string | null; creadoPorId: string; aprobadoPor: string | null; aprobadoEn: string | null; versionAprobada: number | null; firmado: boolean; motivoDecision: string | null;
  versiones: VersionDocumento[];
  eventos: { id: string; accion: string; actor: string | null; motivo: string | null; creadoEn: string }[];
  exportaciones: { id: string; version: number; formato: string; sha256: string; usuario: string | null; creadoEn: string }[];
  envios: { id: string; version: number; destinatario: string; correo: string; estado: 'PENDIENTE' | 'ENVIADO' | 'FALLIDO'; error: string | null; enviadoEn: string | null }[];
}
export interface Firma { id: string; usuarioId: string; usuario: string | null; nombre: string; cargo: string; activa: boolean; creadoEn: string }
export interface DatosGenerar {
  plantillaId: string; titulo?: string; unidadId?: string; propietarioId?: string; pqrsCasoId?: string; expedienteJuridicoId?: string; proveedorId?: string; contratoId?: string;
  manuales?: Record<string, string>; claveIdempotencia?: string;
}
export interface DatosEnvio { propietarioIds: string[]; correos: string[]; todosPropietarios: boolean; mensaje?: string }

export const generacionApi = {
  variables: () => api<VariableDef[]>('/generacion/variables'),
  plantillas: (tipo?: string) => api<PlantillaResumen[]>(`/generacion/plantillas${consulta({ tipo })}`),
  plantilla: (id: string) => api<PlantillaCompleta>(`/generacion/plantillas/${id}`),
  crearPlantilla: (d: Record<string, unknown>) => post<{ id: string }>('/generacion/plantillas', d),
  guardarBorrador: (id: string, d: Record<string, unknown>) => api(`/generacion/plantillas/${id}/borrador`, { metodo: 'PATCH', cuerpo: d }),
  nuevaVersion: (id: string) => post(`/generacion/plantillas/${id}/versiones`),
  publicar: (id: string) => post(`/generacion/plantillas/${id}/publicar`),
  activar: (id: string, activa: boolean) => api(`/generacion/plantillas/${id}/estado`, { metodo: 'PATCH', cuerpo: { activa } }),
  firmas: () => api<Firma[]>('/generacion/firmas'),
  imagenFirma: (id: string) => api<{ imagen: string }>(`/generacion/firmas/${id}/imagen`),
  registrarFirma: (d: Record<string, unknown>) => post('/generacion/firmas', d),
  inactivarFirma: (id: string) => post(`/generacion/firmas/${id}/inactivar`),
  documentos: (f: { tipo?: string; estado?: string; buscar?: string } = {}) => api<DocumentoFila[]>(`/generacion/documentos${consulta(f)}`),
  generar: (d: DatosGenerar) => post<{ id: string; codigo: string; pendientes: number }>('/generacion/documentos', { ...d, claveIdempotencia: d.claveIdempotencia ?? crypto.randomUUID() }),
  documento: (id: string) => api<DocumentoDetalle>(`/generacion/documentos/${id}`),
  editar: (id: string, d: { titulo?: string; asunto: string; contenido: string }) => api<{ version: number; sinCambios: boolean }>(`/generacion/documentos/${id}`, { metodo: 'PATCH', cuerpo: d }),
  enviarRevision: (id: string) => post(`/generacion/documentos/${id}/enviar-revision`),
  aprobar: (id: string, firmar = true) => post(`/generacion/documentos/${id}/aprobar`, { firmar }),
  devolver: (id: string, motivo: string) => post(`/generacion/documentos/${id}/devolver`, { motivo }),
  anular: (id: string, motivo: string) => post(`/generacion/documentos/${id}/anular`, { motivo }),
  exportar: (id: string, formato: 'pdf' | 'word') => apiArchivo(`/generacion/documentos/${id}/exportar?formato=${formato}`),
  enviarCorreo: (id: string, d: DatosEnvio) => post<{ enviados: number; fallidos: number; yaEnviados: number; sinCorreo: string[] }>(`/generacion/documentos/${id}/enviar-correo`, d),
};
