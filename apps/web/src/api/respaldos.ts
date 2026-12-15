import { api } from './cliente';

export interface Politica {
  frecuenciaHoras: number;
  diarios: number;
  semanales: number;
  mensuales: number;
}
export interface Destinos {
  correo: string;
  s3Uri: string;
  s3Endpoint: string;
  latidoUrl: string;
}
export interface Ejecucion {
  id: string;
  tipo: 'RESPALDO' | 'COPIA_EXTERNA' | 'RESTAURACION';
  origen: 'AUTOMATICO' | 'MANUAL';
  inicio: string;
  fin: string;
  resultado: 'EXITOSO' | 'FALLIDO';
  tamanoBytes: number | null;
  destino: string | null;
  operador: string;
  motivo: string | null;
  detalle: string | null;
}
export interface PanelRespaldos {
  politica: Politica;
  destinos: Destinos;
  rpoHoras: number;
  rtoHoras: number;
  pendiente: { motivo: string; solicitadoEn: string } | null;
  alertas: { codigo: string; mensaje: string }[];
  ejecuciones: Ejecucion[];
}

export const respaldosApi = {
  panel: () => api<PanelRespaldos>('/admin/respaldos'),
  guardarPolitica: (p: Politica) =>
    api<PanelRespaldos>('/admin/respaldos/politica', { metodo: 'PATCH', cuerpo: p }),
  guardarDestinos: (cuerpo: Destinos) =>
    api<PanelRespaldos>('/admin/respaldos/destinos', { metodo: 'PATCH', cuerpo }),
  solicitar: (motivo: string) =>
    api('/admin/respaldos/solicitudes', { metodo: 'POST', cuerpo: { motivo } }),
};
