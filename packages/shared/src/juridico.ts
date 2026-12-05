/** REQ-008 · Gestión jurídica: catálogos y reglas puras compartidas por API y web. */

export const TIPOS_EXPEDIENTE_JURIDICO = ['COBRO', 'CONVIVENCIA', 'CONTRACTUAL', 'ADMINISTRATIVO', 'OTRO'] as const;
export type TipoExpedienteJuridico = (typeof TIPOS_EXPEDIENTE_JURIDICO)[number];

export const ESTADOS_EXPEDIENTE_JURIDICO = ['ABIERTO', 'EN_GESTION', 'SUSPENDIDO', 'CERRADO', 'ARCHIVADO'] as const;
export type EstadoExpedienteJuridico = (typeof ESTADOS_EXPEDIENTE_JURIDICO)[number];

export const PRIORIDADES_JURIDICAS = ['BAJA', 'MEDIA', 'ALTA', 'URGENTE'] as const;
export type PrioridadJuridica = (typeof PRIORIDADES_JURIDICAS)[number];

export const TIPOS_ACTUACION_JURIDICA = [
  'ACTUACION', 'DEMANDA', 'NOTIFICACION', 'AUDIENCIA', 'COMUNICACION', 'ACUERDO_PAGO', 'RADICADO', 'CAMBIO_ESTADO', 'ASIGNACION', 'OTRO',
] as const;
export type TipoActuacionJuridica = (typeof TIPOS_ACTUACION_JURIDICA)[number];
/** Tipos que registra el sistema; una persona no puede crearlos a mano. */
export const TIPOS_ACTUACION_MANUAL = TIPOS_ACTUACION_JURIDICA.filter((t) => t !== 'CAMBIO_ESTADO' && t !== 'ASIGNACION');

export const ESTADOS_OBLIGACION_JURIDICA = ['ABIERTA', 'EN_CURSO', 'CUMPLIDA', 'CANCELADA'] as const;
export type EstadoObligacionJuridica = (typeof ESTADOS_OBLIGACION_JURIDICA)[number];

export const CATEGORIAS_DOCUMENTO_JURIDICO = ['Poder', 'Contrato', 'Demanda', 'Requerimiento', 'Notificación', 'Decisión', 'Soporte', 'Otro'] as const;

/** Consecutivo visible: JUR-0001. */
export const codigoExpedienteJuridico = (numero: number) => `JUR-${String(numero).padStart(4, '0')}`;

const FLUJO: Record<EstadoExpedienteJuridico, readonly EstadoExpedienteJuridico[]> = {
  ABIERTO: ['EN_GESTION', 'SUSPENDIDO', 'CERRADO'],
  EN_GESTION: ['SUSPENDIDO', 'CERRADO'],
  SUSPENDIDO: ['EN_GESTION', 'CERRADO'],
  CERRADO: ['ARCHIVADO'],
  ARCHIVADO: [],
};
const REAPERTURA: readonly EstadoExpedienteJuridico[] = ['CERRADO', 'ARCHIVADO'];

/** RN-02: transiciones válidas; reabrir solo con permiso `aprobar`. */
export function evaluarTransicion(desde: EstadoExpedienteJuridico, hacia: EstadoExpedienteJuridico) {
  if (REAPERTURA.includes(desde) && hacia === 'EN_GESTION') return { permitida: true, requiereAprobar: true };
  return { permitida: FLUJO[desde].includes(hacia), requiereAprobar: false };
}

export type EstadoVencimiento = 'SIN_FECHA' | 'VENCIDA' | 'PROXIMA' | 'EN_PLAZO';

const dias = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Date.UTC(a, m - 1, d) / 86_400_000;
};

/** Fechas AAAA-MM-DD; `hoy` debe venir de la zona Bogotá (nunca `new Date()` en UTC). */
export function clasificarVencimiento(fechaLimite: string | null | undefined, hoy: string, ventanaDias = 7): EstadoVencimiento {
  if (!fechaLimite) return 'SIN_FECHA';
  const restantes = dias(fechaLimite) - dias(hoy);
  if (restantes < 0) return 'VENCIDA';
  return restantes <= ventanaDias ? 'PROXIMA' : 'EN_PLAZO';
}
