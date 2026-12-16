import { api } from './cliente';

export interface Autorizacion {
  id: string;
  titular: string;
  documento: string;
  finalidad: string;
  versionPolitica: string;
  canal: string;
  otorgadaEn: string;
  revocadaEn: string | null;
}
export interface Solicitud {
  id: string;
  titular: string;
  documento: string;
  tipo: string;
  estado: 'RECIBIDA' | 'EN_TRAMITE' | 'ATENDIDA' | 'RECHAZADA';
  detalle: string;
  fechaRecibida: string;
  fechaLimite: string;
  prorrogada: boolean;
  respuesta: string | null;
}

export interface Textos {
  version: string;
  politica: string;
  autorizacion: string;
  aprobadoPor: string | null;
  politicaFinal: string | null;
  autorizacionFinal: string | null;
  valores: Record<string, string | null>;
}

const base = '/datos-personales';
export const datosApi = {
  textos: () => api<Textos>(`${base}/textos`),
  guardarTexto: (cuerpo: object) => api(`${base}/textos`, { metodo: 'POST', cuerpo }),
  autorizaciones: () => api<Autorizacion[]>(`${base}/autorizaciones`),
  crearAutorizacion: (cuerpo: object) => api(`${base}/autorizaciones`, { metodo: 'POST', cuerpo }),
  revocar: (id: string) => api(`${base}/autorizaciones/${id}/revocar`, { metodo: 'POST' }),
  solicitudes: () => api<Solicitud[]>(`${base}/solicitudes`),
  crearSolicitud: (cuerpo: object) => api(`${base}/solicitudes`, { metodo: 'POST', cuerpo }),
  actualizarSolicitud: (id: string, cuerpo: object) =>
    api(`${base}/solicitudes/${id}`, { metodo: 'PATCH', cuerpo }),
};
