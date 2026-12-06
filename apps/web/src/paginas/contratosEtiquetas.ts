export const ETIQUETA_ESTADO_CONTRATO: Record<string, string> = {
  BORRADOR: 'Borrador', VIGENTE: 'Vigente', VENCIDO: 'Vencido', SUSPENDIDO: 'Suspendido', TERMINADO: 'Terminado', ARCHIVADO: 'Archivado',
};
export const ETIQUETA_FRECUENCIA: Record<string, string> = { UNICA: 'Única', MENSUAL: 'Mensual', TRIMESTRAL: 'Trimestral', ANUAL: 'Anual' };
export const ETIQUETA_PARTE: Record<string, string> = { PROVEEDOR: 'Proveedor', COPROPIEDAD: 'Copropiedad' };
export const ETIQUETA_OCURRENCIA: Record<string, string> = { PENDIENTE: 'Pendiente', EVIDENCIADA: 'Con evidencia', CUMPLIDA: 'Cumplida' };
export const ETIQUETA_NOVEDAD: Record<string, string> = {
  NOVEDAD: 'Novedad', INCUMPLIMIENTO: 'Incumplimiento', OTROSI: 'Otrosí', SUSPENSION: 'Suspensión', REANUDACION: 'Reanudación', TERMINACION: 'Terminación', ARCHIVO: 'Archivo',
};
export const ETIQUETA_AGENDA: Record<string, string> = { VENCIMIENTO_CONTRATO: 'Fin de contrato', PREAVISO: 'Preaviso', GARANTIA: 'Garantía o póliza', OBLIGACION: 'Obligación' };
export const ETIQUETA_APROBACION: Record<string, string> = { PENDIENTE: 'Pendiente de aprobación', APROBADA: 'Aprobada', RECHAZADA: 'Rechazada', NO_APLICA: '' };

export const pesos = (v: string | number) => Number(v).toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
