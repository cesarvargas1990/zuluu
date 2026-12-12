export const ETIQUETA_ESTADO_MOV: Record<string, string> = { CONCILIADO: 'Conciliado', CON_PARTIDA: 'Con partida', PENDIENTE: 'Sin conciliar' };
export const ETIQUETA_ESTADO_CONC: Record<string, string> = { BORRADOR: 'Borrador', EN_REVISION: 'En revisión', APROBADA: 'Aprobada', CERRADA: 'Cerrada' };
export const ETIQUETA_TIPO_PARTIDA: Record<string, string> = {
  DIFERENCIA: 'Diferencia', DEPOSITO_NO_IDENTIFICADO: 'Depósito no identificado', MOVIMIENTO_SIN_CONCILIAR: 'Movimiento sin conciliar', OTRA: 'Otra',
};
export const ETIQUETA_TIPO_CUENTA: Record<string, string> = { CORRIENTE: 'Corriente', AHORROS: 'Ahorros', CAJA: 'Caja' };
export const ETIQUETA_ORIGEN: Record<string, string> = { RECAUDO: 'Recaudo', GASTO: 'Egreso', TRANSFERENCIA: 'Transferencia', MANUAL: 'Manual' };
export const VARIANTE_ESTADO: Record<string, string> = {
  CONCILIADO: 'success', CON_PARTIDA: 'warning', PENDIENTE: 'danger', BORRADOR: 'secondary', EN_REVISION: 'info', APROBADA: 'primary', CERRADA: 'success',
};
