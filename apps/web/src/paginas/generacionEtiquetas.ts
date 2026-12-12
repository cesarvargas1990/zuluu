import type { EstadoDocumento } from '@zulu/shared';

export const ETIQUETA_ESTADO_DOC: Record<EstadoDocumento, string> = { BORRADOR: 'Borrador', EN_REVISION: 'En revisión', APROBADO: 'Aprobado', ANULADO: 'Anulado' };
export const VARIANTE_ESTADO_DOC: Record<EstadoDocumento, string> = { BORRADOR: 'secondary', EN_REVISION: 'info', APROBADO: 'success', ANULADO: 'dark' };
export const ETIQUETA_ACCION_DOC: Record<string, string> = {
  GENERADO: 'Generado', EDITADO: 'Editado', ENVIADO_A_REVISION: 'Enviado a revisión', APROBADO: 'Aprobado', DEVUELTO: 'Devuelto', ANULADO: 'Anulado',
  EXPORTADO_PDF: 'Exportado a PDF', EXPORTADO_WORD: 'Exportado a Word', DISTRIBUCION_SOLICITADA: 'Distribución solicitada', DISTRIBUIDO: 'Distribuido por correo',
};
export const ETIQUETA_ESTADO_VERSION: Record<string, string> = { BORRADOR: 'Borrador', PUBLICADA: 'Publicada', SUPERADA: 'Superada' };
