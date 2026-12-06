export const ETIQUETA_ESTADO_TAREA: Record<string, string> = {
  PENDIENTE: 'Pendiente', EN_CURSO: 'En curso', BLOQUEADA: 'Bloqueada', EN_REVISION: 'En revisión', FINALIZADA: 'Finalizada', CANCELADA: 'Cancelada',
};
export const ETIQUETA_PRIORIDAD_TAREA: Record<string, string> = { BAJA: 'Baja', MEDIA: 'Media', ALTA: 'Alta', URGENTE: 'Urgente' };
export const ETIQUETA_CATEGORIA_TAREA: Record<string, string> = {
  ADMINISTRATIVA: 'Administrativa', FINANCIERA: 'Financiera', JURIDICA: 'Jurídica', MANTENIMIENTO: 'Mantenimiento', AMBIENTAL: 'Ambiental', CONVIVENCIA: 'Convivencia', OTRA: 'Otra',
};
export const ETIQUETA_ORIGEN_TAREA: Record<string, string> = {
  MANUAL: 'Manual', JURIDICO: 'Jurídico', PQRS: 'PQRS', CONTRATOS: 'Contratos', GASTOS: 'Gastos', CARTERA: 'Cartera', OTRO: 'Otro',
};
export const ETIQUETA_FRECUENCIA_SERIE: Record<string, string> = { SEMANAL: 'Semanal', MENSUAL: 'Mensual', TRIMESTRAL: 'Trimestral', ANUAL: 'Anual' };
export const ETIQUETA_ALERTA_TAREA: Record<string, string> = {
  ASIGNACION: 'Asignación', PROXIMA: 'Próxima a vencer', VENCIMIENTO: 'Vence hoy', VENCIDA: 'Vencida', ESCALAMIENTO: 'Escalamiento',
};
export const ETIQUETA_EVENTO_TAREA: Record<string, string> = {
  CREADA: 'Creada', REASIGNADA: 'Reasignada', REPROGRAMADA: 'Reprogramada', ESTADO: 'Cambio de estado', AVANCE: 'Avance', COMENTARIO: 'Comentario', REVISION: 'Enviada a revisión', CERRADA: 'Finalizada', REABIERTA: 'Reabierta', CANCELADA: 'Cancelada',
};
