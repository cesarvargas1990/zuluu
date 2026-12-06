import type { EstadoInforme, TipoInforme } from '@zulu/shared';
export const ETIQUETA_TIPO_INFORME: Record<TipoInforme, string> = { ADMINISTRATIVO: 'Administrativo', FINANCIERO: 'Financiero', OPERATIVO: 'Operativo' };
export const ETIQUETA_ESTADO_INFORME: Record<EstadoInforme, string> = { BORRADOR: 'Borrador', EN_REVISION: 'En revisión', APROBADO: 'Aprobado', PUBLICADO: 'Publicado', ARCHIVADO: 'Archivado' };
export const ETIQUETA_SECCION_INFORME: Record<string, string> = { pqrs: 'PQRS', contratos: 'Contratos', juridico: 'Gestión jurídica', tareas: 'Tareas', documentos: 'Documentos', ingresos: 'Ingresos y causación', cartera: 'Cartera', gastos: 'Gastos', presupuesto: 'Presupuesto', mantenimiento: 'Mantenimiento' };
export const ETIQUETA_FUENTE_INFORME: Record<string, string> = { DISPONIBLE: 'Disponible', SIN_DATOS: 'Sin datos', NO_DISPONIBLE: 'Fuente no disponible' };
