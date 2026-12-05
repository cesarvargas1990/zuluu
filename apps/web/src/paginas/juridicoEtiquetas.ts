export const ETIQUETA_ESTADO: Record<string, string> = {
  ABIERTO: 'Abierto', EN_GESTION: 'En gestión', SUSPENDIDO: 'Suspendido', CERRADO: 'Cerrado', ARCHIVADO: 'Archivado',
};
export const ETIQUETA_TIPO: Record<string, string> = {
  COBRO: 'Cobro', CONVIVENCIA: 'Convivencia', CONTRACTUAL: 'Contractual', ADMINISTRATIVO: 'Administrativo', OTRO: 'Otro',
};
export const ETIQUETA_PRIORIDAD: Record<string, string> = { BAJA: 'Baja', MEDIA: 'Media', ALTA: 'Alta', URGENTE: 'Urgente' };
export const ETIQUETA_ACTUACION: Record<string, string> = {
  ACTUACION: 'Actuación', DEMANDA: 'Demanda', NOTIFICACION: 'Notificación', AUDIENCIA: 'Audiencia', COMUNICACION: 'Comunicación',
  ACUERDO_PAGO: 'Acuerdo de pago', RADICADO: 'Radicado', CAMBIO_ESTADO: 'Cambio de estado', ASIGNACION: 'Asignación', OTRO: 'Otro',
};
export const ETIQUETA_OBLIGACION: Record<string, string> = { ABIERTA: 'Abierta', EN_CURSO: 'En curso', CUMPLIDA: 'Cumplida', CANCELADA: 'Cancelada' };

export const mensajeError = (e: unknown) => (e instanceof Error ? e.message : 'No fue posible completar la operación.');

export function guardarArchivo(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.click();
  URL.revokeObjectURL(url);
}

/** Convierte un FormData de formulario en cuerpo JSON sin campos vacíos. */
export function datosDeFormulario(form: HTMLFormElement) {
  const dto: Record<string, unknown> = {};
  for (const [k, v] of new FormData(form).entries()) if (typeof v === 'string' && v.trim() !== '') dto[k] = v.trim();
  return dto;
}
