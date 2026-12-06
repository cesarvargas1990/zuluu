export { pesos } from './contratosEtiquetas';

export const ETIQUETA_ESTADO_SOLICITUD: Record<string, string> = {
  BORRADOR: 'Borrador', PENDIENTE: 'Pendiente de aprobación', APROBADO: 'Aprobado', RECHAZADO: 'Rechazado',
  PARCIALMENTE_EJECUTADO: 'Parcialmente ejecutado', EJECUTADO: 'Ejecutado', CANCELADO: 'Cancelado',
};
export const ETIQUETA_ESTADO_PRESUPUESTO: Record<string, string> = { BORRADOR: 'En formulación', APROBADO: 'Aprobado', CERRADO: 'Cerrado' };
export const ETIQUETA_TIPO_MODIFICACION: Record<string, string> = { ADICION: 'Adición', REDUCCION: 'Reducción', TRASLADO: 'Traslado' };
export const ETIQUETA_ESTADO_MODIFICACION: Record<string, string> = { PENDIENTE: 'Pendiente', APROBADA: 'Aprobada', RECHAZADA: 'Rechazada' };
export const ETIQUETA_MOVIMIENTO: Record<string, string> = { COMPROMISO: 'Compromiso', EJECUCION: 'Ejecución', REVERSO_EJECUCION: 'Reverso de ejecución', LIBERACION: 'Liberación' };
export const ETIQUETA_ROL: Record<string, string> = {
  ADMINISTRADORA: 'Administración', ASISTENTE: 'Asistente', CONTADORA: 'Contabilidad', ASESOR_JURIDICO: 'Asesoría jurídica', OPERACIONES: 'Operaciones', CONSEJO: 'Consejo',
};
export const ETIQUETA_ALERTA: Record<string, string> = { NORMAL: 'En rango', ALERTA: 'Alerta 80 %', CRITICO: 'Crítico 95 %', AGOTADO: 'Agotado' };
