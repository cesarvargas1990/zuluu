/**
 * REQ-023 · Auditoría. Contrato compartido entre API y web (enumeraciones, etiquetas y formas de respuesta).
 * El API implementa estas formas; la web las consume. No cambiar sin avisar al otro lado.
 */

export const CRITICIDADES = ['INFORMATIVO', 'BAJO', 'MEDIO', 'ALTO', 'CRITICO'] as const;
export type Criticidad = (typeof CRITICIDADES)[number];

export const ETIQUETA_CRITICIDAD: Record<Criticidad, string> = {
  INFORMATIVO: 'Informativo',
  BAJO: 'Bajo',
  MEDIO: 'Medio',
  ALTO: 'Alto',
  CRITICO: 'Crítico',
};

export const TIPOS_OPERACION_AUDITORIA = [
  'ACCESO',
  'ACCESO_FALLIDO',
  'ACCESO_NO_AUTORIZADO',
  'CREACION',
  'MODIFICACION',
  'ELIMINACION',
  'ANULACION',
  'APROBACION',
  'CONSULTA',
  'EXPORTACION',
  'SEGURIDAD',
  'OTRO',
] as const;
export type TipoOperacionAuditoria = (typeof TIPOS_OPERACION_AUDITORIA)[number];

export const ETIQUETA_OPERACION_AUDITORIA: Record<TipoOperacionAuditoria, string> = {
  ACCESO: 'Acceso',
  ACCESO_FALLIDO: 'Acceso fallido',
  ACCESO_NO_AUTORIZADO: 'Acceso no autorizado',
  CREACION: 'Creación',
  MODIFICACION: 'Modificación',
  ELIMINACION: 'Eliminación',
  ANULACION: 'Anulación',
  APROBACION: 'Aprobación',
  CONSULTA: 'Consulta',
  EXPORTACION: 'Exportación',
  SEGURIDAD: 'Seguridad y permisos',
  OTRO: 'Otro',
};

/** Módulo afectado, derivado del `objetoTipo`/`accion` del evento. */
export const MODULOS_AUDITORIA = [
  'AUTENTICACION',
  'SEGURIDAD',
  'ADMINISTRACION',
  'PROPIETARIOS',
  'RECAUDOS',
  'CARTERA',
  'CUENTAS_COBRO',
  'GASTOS',
  'CONTRATOS',
  'JURIDICO',
  'PQRS',
  'MANTENIMIENTO',
  'AMBIENTAL',
  'DOCUMENTOS',
  'TAREAS',
  'INFORMES',
  'RESERVAS',
  'TESORERIA',
  'REUNIONES',
  'REGLAMENTO',
  'AUDITORIA',
  'OTRO',
] as const;
export type ModuloAuditoria = (typeof MODULOS_AUDITORIA)[number];

export const ETIQUETA_MODULO_AUDITORIA: Record<ModuloAuditoria, string> = {
  AUTENTICACION: 'Autenticación',
  SEGURIDAD: 'Seguridad y permisos',
  ADMINISTRACION: 'Administración',
  PROPIETARIOS: 'Propietarios y unidades',
  RECAUDOS: 'Recaudos',
  CARTERA: 'Cartera',
  CUENTAS_COBRO: 'Cuentas de cobro',
  GASTOS: 'Gastos y presupuestos',
  CONTRATOS: 'Contratos',
  JURIDICO: 'Jurídico',
  PQRS: 'PQRS',
  MANTENIMIENTO: 'Mantenimiento',
  AMBIENTAL: 'Ambiental y agua',
  DOCUMENTOS: 'Documentos',
  TAREAS: 'Tareas',
  INFORMES: 'Informes',
  RESERVAS: 'Reservas',
  TESORERIA: 'Tesorería',
  REUNIONES: 'Reuniones y actas',
  REGLAMENTO: 'Reglamento',
  AUDITORIA: 'Auditoría',
  OTRO: 'Otro',
};

export const ESTADOS_ALERTA_AUDITORIA = ['ABIERTA', 'ATENDIDA', 'DESCARTADA'] as const;
export type EstadoAlertaAuditoria = (typeof ESTADOS_ALERTA_AUDITORIA)[number];

/** Reglas de detección configurables (REQ-023 §5). */
export const TIPOS_REGLA_ALERTA = [
  'ACCESOS_FALLIDOS_REITERADOS',
  'OPERACION_MASIVA',
  'MODIFICACION_SENSIBLE',
  'ACCESO_NO_AUTORIZADO',
  'MOVIMIENTO_INUSUAL',
] as const;
export type TipoReglaAlerta = (typeof TIPOS_REGLA_ALERTA)[number];

export interface EventoAuditoriaDto {
  id: string;
  fecha: string; // ISO
  actor: { id: string; nombre: string } | null;
  condominioId: string | null;
  modulo: ModuloAuditoria;
  tipoOperacion: TipoOperacionAuditoria;
  criticidad: Criticidad;
  accion: string; // clave técnica, p. ej. «recaudo.verificado»
  resumen: string; // frase legible en español
  objetoTipo: string;
  objetoId: string | null;
  ip: string | null;
  /** Valores sin credenciales ni tokens. */
  antes: unknown;
  despues: unknown;
  /** Huella encadenada (hex) de este registro. */
  hash: string;
}

export interface PaginaEventosDto {
  items: EventoAuditoriaDto[];
  siguienteCursor: string | null;
  /** Total que cumple los filtros (puede ser aproximado por rendimiento). */
  total: number;
}

export interface FiltrosEventosAuditoria {
  usuarioId?: string;
  modulo?: ModuloAuditoria;
  tipoOperacion?: TipoOperacionAuditoria;
  criticidad?: Criticidad;
  /** Fechas AAAA-MM-DD en hora de Bogotá, inclusivas. */
  desde?: string;
  hasta?: string;
  objetoTipo?: string;
  objetoId?: string;
  buscar?: string;
  limite?: number;
  cursor?: string;
}

export interface ResumenAuditoriaDto {
  desde: string;
  hasta: string;
  totalEventos: number;
  porCriticidad: Record<Criticidad, number>;
  porModulo: { modulo: ModuloAuditoria; total: number }[];
  accesosFallidos: number;
  alertasAbiertas: number;
  integridad: ResultadoIntegridadDto | null;
}

export interface AlertaAuditoriaDto {
  id: string;
  fecha: string;
  regla: TipoReglaAlerta;
  criticidad: Criticidad;
  estado: EstadoAlertaAuditoria;
  descripcion: string;
  actorId: string | null;
  eventoIds: string[];
  atendidaPor: { id: string; nombre: string } | null;
  atendidaEn: string | null;
  nota: string | null;
}

export interface ReglaAlertaDto {
  regla: TipoReglaAlerta;
  activa: boolean;
  criticidad: Criticidad;
  /** Umbral numérico (p. ej. intentos fallidos o registros por ventana). */
  umbral: number;
  ventanaMinutos: number;
}

export interface ResultadoIntegridadDto {
  ok: boolean;
  verificados: number;
  /** Primer registro cuya huella no coincide, si lo hay. */
  primerRotoId: string | null;
  verificadoEn: string;
  verificadoPor: { id: string; nombre: string } | null;
  /** Explicación cuando `ok` es falso (p. ej. «Faltan registros respecto de la verificación anterior»). */
  detalle?: string | null;
}

/** Respuesta de `POST /alertas/procesar`. */
export interface ResultadoProcesoAlertasDto {
  nuevas: number;
  /** Alertas abiertas tras el proceso. */
  abiertas: number;
}

export interface PoliticaRetencionDto {
  /** Meses mínimos de conservación; nunca menor que `mesesMinimoLegal`. */
  meses: number;
  mesesMinimoLegal: number;
  actualizadaEn: string | null;
  actualizadaPor: { id: string; nombre: string } | null;
}
