export const ETIQUETA_ESTADO_ORDEN: Record<string,string> = { PROGRAMADA:'Programada', EN_EJECUCION:'En ejecución', EN_REVISION:'En revisión', CERRADA:'Cerrada', CANCELADA:'Cancelada' };
export const ETIQUETA_TIPO_ORDEN: Record<string,string> = { PREVENTIVO:'Preventivo', CORRECTIVO:'Correctivo' };
export const ETIQUETA_CATEGORIA_ACTIVO: Record<string,string> = { EQUIPO:'Equipo', INFRAESTRUCTURA:'Infraestructura', ZONA_COMUN:'Zona común', VEHICULO:'Vehículo', OTRO:'Otro' };
export const ETIQUETA_FASE: Record<string,string> = { ANTES:'Antes', DURANTE:'Durante', DESPUES:'Después' };
export const ETIQUETA_COSTO: Record<string,string> = { MATERIAL:'Materiales', MANO_OBRA:'Mano de obra', OTRO:'Otro' };
export const ETIQUETA_ALERTA_MANT: Record<string,string> = { ASIGNACION:'Asignación', PROXIMA:'Próxima a vencer', VENCIMIENTO:'Vence hoy', VENCIDA:'Vencida', ESCALAMIENTO:'Escalamiento' };
export const ETIQUETA_EVENTO_MANT: Record<string,string> = { CREADA:'Creada', INICIADA:'Iniciada', AVANCE:'Avance', COSTO:'Costo registrado', COMENTARIO:'Comentario', REVISION:'Enviada a revisión', DEVUELTA:'Devuelta', CERRADA:'Cerrada', CANCELADA:'Cancelada', REPROGRAMADA:'Reprogramada', REASIGNADA:'Reasignada', GASTO_VINCULADO:'Gasto vinculado' };
