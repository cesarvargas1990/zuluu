/** REQ-017 · Reglas puras de reglamento y cumplimiento. Propuestas a validar con asesoría jurídica: no hay términos, multas ni plazos legales precargados. */

export const TIPOS_NORMA = ['REGLAMENTO', 'MANUAL', 'DISPOSICION'] as const;
export type TipoNorma = (typeof TIPOS_NORMA)[number];

export const ESTADOS_VERSION_NORMA = ['BORRADOR', 'APROBADA', 'PUBLICADA', 'SUPERADA'] as const;
export type EstadoVersionNorma = (typeof ESTADOS_VERSION_NORMA)[number];

export const ESTADOS_CASO = ['RADICADO', 'NOTIFICADO', 'EN_DESCARGOS', 'EN_REVISION', 'DECIDIDO', 'EN_RECURSO', 'FIRME', 'CERRADO'] as const;
export type EstadoCaso = (typeof ESTADOS_CASO)[number];

export const ORGANOS = ['ADMINISTRACION', 'CONSEJO', 'ASAMBLEA', 'COMITE_CONVIVENCIA'] as const;
export type Organo = (typeof ORGANOS)[number];

export const TIPOS_DECISION = ['ARCHIVO', 'LLAMADO_ATENCION', 'SANCION'] as const;
export type TipoDecision = (typeof TIPOS_DECISION)[number];

export const CANALES_NOTIFICACION = ['CORREO', 'FISICA', 'PERSONAL', 'OTRO'] as const;
export const TIPOS_NOTIFICACION = ['REQUERIMIENTO', 'DECISION', 'RECURSO'] as const;
export const RESULTADOS_RECURSO = ['CONFIRMADA', 'MODIFICADA', 'REVOCADA'] as const;
export type ResultadoRecurso = (typeof RESULTADOS_RECURSO)[number];
export const ESTADOS_COMPROMISO = ['PENDIENTE', 'CUMPLIDO', 'INCUMPLIDO'] as const;

/** Garantías que revisa quien controla el debido proceso antes de decidir. */
export const GARANTIAS = ['requerimientoPrevio', 'notificacionVerificable', 'terminoOdescargos', 'competencia', 'proporcionalidad'] as const;
export type Garantia = (typeof GARANTIAS)[number];

const TRANSICIONES: Record<EstadoCaso, readonly EstadoCaso[]> = {
  RADICADO: ['NOTIFICADO', 'CERRADO'],
  NOTIFICADO: ['EN_DESCARGOS', 'EN_REVISION', 'CERRADO'],
  EN_DESCARGOS: ['EN_REVISION', 'CERRADO'],
  EN_REVISION: ['DECIDIDO', 'CERRADO'],
  DECIDIDO: ['EN_RECURSO', 'FIRME', 'CERRADO'],
  EN_RECURSO: ['DECIDIDO', 'CERRADO'],
  FIRME: ['CERRADO'],
  CERRADO: [],
};

/** RN-03: estados y transiciones del caso. */
export function evaluarTransicionCaso(desde: EstadoCaso, hacia: EstadoCaso): { ok: boolean; mensaje?: string } {
  if (TRANSICIONES[desde].includes(hacia)) return { ok: true };
  return { ok: false, mensaje: desde === 'CERRADO' ? 'El caso está cerrado.' : `No se puede pasar de ${desde} a ${hacia}.` };
}

/** RN-04: el comité de convivencia no impone sanciones; la sanción corresponde al consejo o a la asamblea (propuesta a validar). */
export function evaluarCompetencia(tipo: TipoDecision, organo: Organo): { ok: boolean; mensaje?: string } {
  if (tipo === 'SANCION' && organo === 'COMITE_CONVIVENCIA') return { ok: false, mensaje: 'El comité de convivencia no impone sanciones' };
  if (tipo === 'SANCION' && organo !== 'CONSEJO' && organo !== 'ASAMBLEA') return { ok: false, mensaje: 'Órgano no competente para sancionar' };
  if (organo === 'COMITE_CONVIVENCIA' && tipo !== 'ARCHIVO') return { ok: false, mensaje: 'El comité de convivencia solo asesora' };
  return { ok: true };
}

const aUtc = (f: string) => Date.parse(`${f}T00:00:00Z`);
const aFecha = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** RN-05: vencimiento del término en días calendario desde el día siguiente a la notificación; lo ingresa quien notifica, nunca se asume. */
export function vencimientoTermino(fechaNotificacion: string, terminoDias: number): string {
  return aFecha(aUtc(fechaNotificacion) + terminoDias * 86_400_000);
}

/** El término sigue corriendo hasta el final del día de vencimiento. */
export const terminoVencido = (vence: string, hoy: string) => hoy > vence;

/** RN-01: la versión aplicable a los hechos es la vigente en esa fecha (vigencia_hasta inclusive; sin hasta, abierta). */
export function versionAplicable(fechaHechos: string, v: { desde: string; hasta: string | null; estado: EstadoVersionNorma }): boolean {
  if (v.estado !== 'PUBLICADA' && v.estado !== 'SUPERADA') return false;
  return fechaHechos >= v.desde && (v.hasta === null || fechaHechos <= v.hasta);
}

/** Firmeza (RN-05): decisión notificada, sin recurso pendiente y término de recurso vencido o recurso resuelto sin revocar. */
export function evaluarFirmeza(x: { decisionNotificada: boolean; venceRecurso: string | null; recursoPendiente: boolean; ultimoRecurso: ResultadoRecurso | null; hoy: string }): { ok: boolean; mensaje?: string } {
  if (!x.decisionNotificada) return { ok: false, mensaje: 'Registre constancia de notificación' };
  if (x.recursoPendiente) return { ok: false, mensaje: 'Decisión pendiente de firmeza' };
  if (x.ultimoRecurso === 'REVOCADA') return { ok: false, mensaje: 'La decisión fue revocada.' };
  if (x.ultimoRecurso) return { ok: true };
  if (x.venceRecurso && !terminoVencido(x.venceRecurso, x.hoy)) return { ok: false, mensaje: 'Decisión pendiente de firmeza' };
  return { ok: true };
}

/** Semáforo de compromiso: derivado, nunca guardado. */
export function semaforoCompromiso(x: { estado: (typeof ESTADOS_COMPROMISO)[number]; plazo: string; hoy: string; umbral?: number }): 'ROJO' | 'AMARILLO' | 'VERDE' | 'AZUL' {
  if (x.estado === 'CUMPLIDO') return 'AZUL';
  if (x.estado === 'INCUMPLIDO' || x.hoy > x.plazo) return 'ROJO';
  const dias = Math.round((aUtc(x.plazo) - aUtc(x.hoy)) / 86_400_000);
  return dias <= (x.umbral ?? 3) ? 'AMARILLO' : 'VERDE';
}

export const garantiasCompletas = (g: Record<string, boolean>) => GARANTIAS.every((k) => g[k] === true);
