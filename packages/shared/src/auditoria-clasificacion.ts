/**
 * REQ-023 · Reglas puras de clasificación de eventos de auditoría, frases legibles y reglas de alerta.
 * La clasificación se calcula al registrar el evento (queda guardada y entra en la huella encadenada).
 */
import {
  CRITICIDADES,
  ETIQUETA_MODULO_AUDITORIA,
  TIPOS_REGLA_ALERTA,
  type Criticidad,
  type ModuloAuditoria,
  type ReglaAlertaDto,
  type TipoOperacionAuditoria,
} from './auditoria';

export interface ClasificacionEvento {
  modulo: ModuloAuditoria;
  tipoOperacion: TipoOperacionAuditoria;
  criticidad: Criticidad;
}

const MODULO_POR_PREFIJO: Record<string, ModuloAuditoria> = {
  auth: 'AUTENTICACION',
  autorizacion: 'SEGURIDAD',
  permiso: 'SEGURIDAD',
  membresia: 'SEGURIDAD',
  acceso_excepcional: 'SEGURIDAD',
  usuario: 'ADMINISTRACION',
  condominio: 'ADMINISTRACION',
  grupo: 'ADMINISTRACION',
  parametros: 'ADMINISTRACION',
  programador: 'ADMINISTRACION',
  respaldo: 'ADMINISTRACION',
  datos: 'PROPIETARIOS',
  propietario: 'PROPIETARIOS',
  propietarios: 'PROPIETARIOS',
  unidad: 'PROPIETARIOS',
  titularidad: 'PROPIETARIOS',
  recaudo: 'RECAUDOS',
  recaudos: 'RECAUDOS',
  cartera: 'CARTERA',
  obligacion: 'CARTERA',
  compromiso: 'CARTERA',
  gestion: 'CARTERA',
  cobro: 'CUENTAS_COBRO',
  cuenta: 'CUENTAS_COBRO',
  periodo: 'CUENTAS_COBRO',
  envio: 'CUENTAS_COBRO',
  gasto: 'GASTOS',
  presupuesto: 'GASTOS',
  contrato: 'CONTRATOS',
  contratos: 'CONTRATOS',
  proveedor: 'CONTRATOS',
  juridico: 'JURIDICO',
  abogado: 'JURIDICO',
  asignacion: 'JURIDICO',
  actuacion: 'JURIDICO',
  expediente: 'JURIDICO',
  pqrs: 'PQRS',
  mantenimiento: 'MANTENIMIENTO',
  mant: 'MANTENIMIENTO',
  ambiental: 'AMBIENTAL',
  proceso: 'AMBIENTAL',
  documentos: 'DOCUMENTOS',
  generacion: 'DOCUMENTOS',
  documento: 'DOCUMENTOS',
  tarea: 'TAREAS',
  tareas: 'TAREAS',
  informe: 'INFORMES',
  informes: 'INFORMES',
  reserva: 'RESERVAS',
  reservas: 'RESERVAS',
  res: 'RESERVAS',
  tesoreria: 'TESORERIA',
  tes: 'TESORERIA',
  reunion: 'REUNIONES',
  reu: 'REUNIONES',
  acta: 'REUNIONES',
  reglamento: 'REGLAMENTO',
  reg: 'REGLAMENTO',
  auditoria: 'AUDITORIA',
};

/** Módulo por el prefijo de la acción; si no lo identifica, por el primer término del tipo de objeto. */
export function moduloDeEvento(accion: string, objetoTipo: string): ModuloAuditoria {
  const porAccion = MODULO_POR_PREFIJO[accion.split('.')[0] ?? ''];
  if (porAccion) return porAccion;
  return MODULO_POR_PREFIJO[objetoTipo.split('_')[0] ?? ''] ?? 'OTRO';
}

const REGLAS_TIPO: readonly (readonly [RegExp, TipoOperacionAuditoria])[] = [
  [/^auth\.(login_fallido|login_bloqueado|mfa_fallido)$/, 'ACCESO_FALLIDO'],
  [/^auth\.(login_exitoso|logout|mfa_verificado)$/, 'ACCESO'],
  [/^auth\./, 'SEGURIDAD'],
  [/^(autorizacion\.denegado|acceso_excepcional\.vencido)$/, 'ACCESO_NO_AUTORIZADO'],
  [/^acceso_excepcional\.usado$/, 'CONSULTA'],
  [/^(permiso|membresia|acceso_excepcional|parametros)\./, 'SEGURIDAD'],
  [/^usuario\.(creado|desactivado|reactivado|mfa_politica_cambiada)$/, 'SEGURIDAD'],
  [/^documentos\.acceso\./, 'SEGURIDAD'],
  [/(export|reporte)/, 'EXPORTACION'],
  [/(consultad|descargad|busqueda|comparadas)/, 'CONSULTA'],
  [/(anulad|cancelad|reversad|descartad)/, 'ANULACION'],
  [/(desactivad|eliminad|revocad|liberad)/, 'ELIMINACION'],
  [/(aprobad|verificad|rechazad|revisad|confirmad|validad)/, 'APROBACION'],
  [/(cread|registrad|radicad|cargad|generad|importad|emitid|enviad|identificad|relacionad)/, 'CREACION'],
  [/(actualizad|modificad|cambiad|configurad|asignad|cerrad|terminad|archivad|activad|renombrad|compartid|solicitad|observad|atendid)/, 'MODIFICACION'],
];

export function tipoOperacionDeEvento(accion: string): TipoOperacionAuditoria {
  return REGLAS_TIPO.find(([re]) => re.test(accion))?.[1] ?? 'OTRO';
}

const FINANCIEROS: ReadonlySet<ModuloAuditoria> = new Set(['RECAUDOS', 'CARTERA', 'CUENTAS_COBRO', 'GASTOS']);
const CRITICOS_EXACTOS: ReadonlySet<string> = new Set([
  'auth.reuso_renovacion',
  'parametros.mfa_global_cambiado',
  'usuario.mfa_politica_cambiada',
]);

const BASE: Record<TipoOperacionAuditoria, Criticidad> = {
  ACCESO: 'INFORMATIVO',
  ACCESO_FALLIDO: 'MEDIO',
  ACCESO_NO_AUTORIZADO: 'ALTO',
  CREACION: 'BAJO',
  MODIFICACION: 'MEDIO',
  ELIMINACION: 'ALTO',
  ANULACION: 'ALTO',
  APROBACION: 'MEDIO',
  CONSULTA: 'INFORMATIVO',
  EXPORTACION: 'MEDIO',
  SEGURIDAD: 'ALTO',
  OTRO: 'INFORMATIVO',
};

export function criticidadDeEvento(
  accion: string,
  modulo: ModuloAuditoria,
  tipo: TipoOperacionAuditoria,
): Criticidad {
  if (CRITICOS_EXACTOS.has(accion)) return 'CRITICO';
  if (accion === 'auth.login_bloqueado' || accion === 'acceso_excepcional.usado') return 'ALTO';
  const financiero = FINANCIEROS.has(modulo);
  if (financiero && tipo === 'ANULACION') return 'CRITICO';
  if (financiero && (tipo === 'MODIFICACION' || tipo === 'APROBACION' || tipo === 'EXPORTACION')) return 'ALTO';
  if (tipo === 'EXPORTACION' && (modulo === 'JURIDICO' || modulo === 'PROPIETARIOS')) return 'ALTO';
  return BASE[tipo];
}

export function clasificarEvento(accion: string, objetoTipo: string): ClasificacionEvento {
  const modulo = moduloDeEvento(accion, objetoTipo);
  const tipoOperacion = tipoOperacionDeEvento(accion);
  return { modulo, tipoOperacion, criticidad: criticidadDeEvento(accion, modulo, tipoOperacion) };
}

const FRASES: Record<string, string> = {
  'auth.login_exitoso': 'Inicio de sesión exitoso',
  'auth.login_fallido': 'Intento de inicio de sesión fallido',
  'auth.login_bloqueado': 'Cuenta bloqueada por intentos fallidos',
  'auth.logout': 'Cierre de sesión',
  'auth.mfa_fallido': 'Verificación en dos pasos fallida',
  'auth.mfa_verificado': 'Verificación en dos pasos exitosa',
  'auth.reuso_renovacion': 'Reutilización de un token de renovación',
  'autorizacion.denegado': 'Acceso no autorizado',
  'acceso_excepcional.usado': 'Consulta con acceso excepcional',
  'permiso.creado': 'Permiso concedido o restringido',
  'permiso.revocado': 'Permiso revocado',
  'membresia.creada': 'Rol asignado a un usuario',
  'membresia.modificada': 'Rol de un usuario modificado',
  'membresia.desactivada': 'Rol de un usuario desactivado',
  'usuario.creado': 'Usuario creado',
  'usuario.desactivado': 'Usuario inactivado',
  'usuario.reactivado': 'Usuario reactivado',
  'parametros.mfa_global_cambiado': 'Control global de verificación en dos pasos modificado',
  'auditoria.consultada': 'Consulta de la bitácora de auditoría',
  'auditoria.exportada': 'Exportación de la bitácora de auditoría',
  'auditoria.integridad_verificada': 'Verificación de integridad de la bitácora',
  'auditoria.alerta_generada': 'Alerta de auditoría generada',
  'auditoria.alerta_atendida': 'Alerta de auditoría atendida',
  'auditoria.reglas_actualizadas': 'Reglas de alerta modificadas',
  'auditoria.retencion_actualizada': 'Política de conservación modificada',
};

/** Frase legible en español; para acciones sin frase propia, «Módulo: acción». */
export function resumenEvento(accion: string, objetoTipo: string): string {
  const conocida = FRASES[accion];
  if (conocida) return conocida;
  const modulo = moduloDeEvento(accion, objetoTipo);
  const partes = accion.split('.');
  const verbo = partes.slice(1).join(' ').replace(/_/g, ' ') || partes[0]!.replace(/_/g, ' ');
  return `${ETIQUETA_MODULO_AUDITORIA[modulo]}: ${verbo}`;
}

export const REGLAS_ALERTA_POR_DEFECTO: readonly ReglaAlertaDto[] = [
  { regla: 'ACCESOS_FALLIDOS_REITERADOS', activa: true, criticidad: 'ALTO', umbral: 5, ventanaMinutos: 15 },
  { regla: 'ACCESO_NO_AUTORIZADO', activa: true, criticidad: 'MEDIO', umbral: 3, ventanaMinutos: 60 },
  { regla: 'OPERACION_MASIVA', activa: true, criticidad: 'MEDIO', umbral: 100, ventanaMinutos: 10 },
  { regla: 'MODIFICACION_SENSIBLE', activa: true, criticidad: 'ALTO', umbral: 1, ventanaMinutos: 60 },
  { regla: 'MOVIMIENTO_INUSUAL', activa: true, criticidad: 'MEDIO', umbral: 3, ventanaMinutos: 1440 },
];

export const UMBRAL_MAXIMO_REGLA = 100_000;
export const VENTANA_MAXIMA_MINUTOS = 60 * 24 * 7;

/** Errores de validación de una regla de alerta (vacío si es válida). */
export function validarReglaAlerta(r: ReglaAlertaDto): string[] {
  const errores: string[] = [];
  if (!TIPOS_REGLA_ALERTA.includes(r.regla)) errores.push('Regla no reconocida');
  if (!CRITICIDADES.includes(r.criticidad)) errores.push('Criticidad no válida');
  if (!Number.isInteger(r.umbral) || r.umbral < 1 || r.umbral > UMBRAL_MAXIMO_REGLA)
    errores.push(`El umbral debe estar entre 1 y ${UMBRAL_MAXIMO_REGLA}`);
  if (!Number.isInteger(r.ventanaMinutos) || r.ventanaMinutos < 1 || r.ventanaMinutos > VENTANA_MAXIMA_MINUTOS)
    errores.push(`La ventana debe estar entre 1 minuto y ${VENTANA_MAXIMA_MINUTOS} minutos (7 días)`);
  return errores;
}

/** Supuesto a validar con ZULU: conservación mínima de la bitácora (5 años). */
export const MESES_MINIMO_RETENCION_AUDITORIA = 60;
export const MESES_RETENCION_AUDITORIA_POR_DEFECTO = 120;
export const MESES_MAXIMO_RETENCION_AUDITORIA = 600;
