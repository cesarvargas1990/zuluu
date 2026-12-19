export const CONCEPTO: Record<string, string> = {
  CUOTA_ADMINISTRACION: 'Cuota de administración',
  CUOTA_VENCIDA: 'Cuota vencida',
  INTERESES: 'Intereses',
  CUOTA_EXTRAORDINARIA: 'Cuota extraordinaria',
  OTRO: 'Otro',
  SALDO_INICIAL: 'Saldo inicial',
};
export const ESTADO_PAGO: Record<string, string> = {
  PENDIENTE: 'En revisión',
  VERIFICADO: 'Verificado',
  OBSERVADO: 'Con observación',
  ANULADO: 'Anulado',
};
export const MEDIO: Record<string, string> = {
  TRANSFERENCIA: 'Transferencia',
  CONSIGNACION: 'Consignación',
  EFECTIVO: 'Efectivo',
  OTRO: 'Otro',
};
export const TIPO_PQRS: Record<string, string> = {
  PETICION: 'Petición',
  QUEJA: 'Queja',
  RECLAMO: 'Reclamo',
  SUGERENCIA: 'Sugerencia',
};
export const ESTADO_PQRS: Record<string, string> = {
  RADICADA: 'Radicada',
  EN_GESTION: 'En gestión',
  RESPONDIDA: 'Respondida',
  CERRADA: 'Cerrada',
  ANULADA: 'Anulada',
};
export const ESTADO_RESERVA: Record<string, string> = {
  PENDIENTE: 'Pendiente de autorización',
  AUTORIZADA: 'Autorizada',
  RECHAZADA: 'Rechazada',
  CANCELADA: 'Cancelada',
  FINALIZADA: 'Finalizada',
};
export const ESTADO_VISITANTE: Record<string, string> = {
  SOLICITADA: 'Pendiente de autorización',
  AUTORIZADA: 'Autorizada',
  RECHAZADA: 'Rechazada',
  CANCELADA: 'Cancelada',
};
export const TONO_VISITANTE: Record<string, 'ok' | 'aviso' | 'error' | 'info'> = {
  SOLICITADA: 'aviso',
  AUTORIZADA: 'ok',
  RECHAZADA: 'error',
  CANCELADA: 'info',
};
export const TIPO_COMUNICADO: Record<string, string> = {
  CIRCULAR: 'Circular',
  COMUNICADO: 'Comunicado',
  CONVOCATORIA: 'Convocatoria',
};
export const hora = (iso: string) =>
  new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });
