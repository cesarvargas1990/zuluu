/** REQ-020 · Reuniones, transcripciones y actas. Reglas puras (sin base de datos). */

export const TIPOS_REUNION = ['ASAMBLEA_ORDINARIA', 'ASAMBLEA_EXTRAORDINARIA', 'CONSEJO', 'COMITE'] as const;
export type TipoReunion = (typeof TIPOS_REUNION)[number];
export const ETIQUETA_TIPO_REUNION: Record<TipoReunion, string> = {
  ASAMBLEA_ORDINARIA: 'Asamblea ordinaria',
  ASAMBLEA_EXTRAORDINARIA: 'Asamblea extraordinaria',
  CONSEJO: 'Consejo de administración',
  COMITE: 'Comité',
};

export const ESTADOS_REUNION = ['PROGRAMADA', 'REALIZADA', 'CANCELADA'] as const;
export type EstadoReunion = (typeof ESTADOS_REUNION)[number];

export const CALIDADES_PARTICIPANTE = ['PROPIETARIO', 'APODERADO', 'MIEMBRO_CONSEJO', 'MIEMBRO_COMITE', 'ADMINISTRADOR', 'INVITADO'] as const;
export type CalidadParticipante = (typeof CALIDADES_PARTICIPANTE)[number];

export const TIPOS_DECISION_REUNION = ['DECISION', 'PROPOSICION', 'VOTACION'] as const;
export type TipoDecisionReunion = (typeof TIPOS_DECISION_REUNION)[number];
export const ETIQUETA_TIPO_DECISION_REUNION: Record<TipoDecisionReunion, string> = { DECISION: 'Decisión', PROPOSICION: 'Proposición', VOTACION: 'Votación' };

/** Lo que propone la herramienta nace SUGERIDA; solo una persona la vuelve VALIDADA (o la DESCARTA). */
export const ESTADOS_SUGERENCIA = ['SUGERIDA', 'VALIDADA', 'DESCARTADA'] as const;
export type EstadoSugerencia = (typeof ESTADOS_SUGERENCIA)[number];

export const ESTADOS_TRANSCRIPCION = ['PROCESANDO', 'LISTA', 'FALLIDA'] as const;
export type EstadoTranscripcion = (typeof ESTADOS_TRANSCRIPCION)[number];

export const ESTADOS_ACTA = ['BORRADOR', 'EN_REVISION', 'APROBADA', 'PUBLICADA', 'ANULADA', 'SUPERADA'] as const;
export type EstadoActa = (typeof ESTADOS_ACTA)[number];
export type AccionActa = 'enviar' | 'devolver' | 'aprobar' | 'publicar' | 'anular';

const TRANSICIONES_ACTA: Record<AccionActa, Partial<Record<EstadoActa, EstadoActa>>> = {
  enviar: { BORRADOR: 'EN_REVISION' },
  devolver: { EN_REVISION: 'BORRADOR' },
  aprobar: { EN_REVISION: 'APROBADA' },
  publicar: { APROBADA: 'PUBLICADA' },
  anular: { BORRADOR: 'ANULADA', EN_REVISION: 'ANULADA', APROBADA: 'ANULADA' },
};
export const transicionActa = (estado: EstadoActa, accion: AccionActa): EstadoActa | null => TRANSICIONES_ACTA[accion][estado] ?? null;

/** Finalidades de los proveedores conectables y sus opciones. «MANUAL» y «PLANTILLA» no salen del servidor. */
export const FINALIDADES_IA = ['TRANSCRIPCION', 'REDACCION'] as const;
export type FinalidadIa = (typeof FINALIDADES_IA)[number];
export const PROVEEDORES_IA: Record<FinalidadIa, readonly string[]> = {
  TRANSCRIPCION: ['MANUAL', 'OPENAI_COMPATIBLE', 'SIMULADO'],
  REDACCION: ['PLANTILLA', 'ANTHROPIC', 'OPENAI_COMPATIBLE'],
};
/** Proveedores que envían contenido a un tercero (exigen clave y aviso de tratamiento de datos). */
export const PROVEEDORES_EXTERNOS: readonly string[] = ['OPENAI_COMPATIBLE', 'ANTHROPIC'];

// ───────────────────────────── Quórum ─────────────────────────────

export interface ParticipanteQuorum { presente: boolean; coeficiente: number | null }
export interface ResultadoQuorum {
  presentes: number;
  coeficientePresente: number | null;
  /** `null` cuando algún presente no tiene coeficiente: no se rellena con cero. */
  porcentaje: number | null;
}
export function calcularQuorum(participantes: readonly ParticipanteQuorum[]): ResultadoQuorum {
  const presentes = participantes.filter((p) => p.presente);
  if (!presentes.length || presentes.some((p) => p.coeficiente === null)) return { presentes: presentes.length, coeficientePresente: null, porcentaje: null };
  const suma = presentes.reduce((s, p) => s + (p.coeficiente ?? 0), 0);
  const coeficientePresente = Math.round(suma * 1e6) / 1e6;
  return { presentes: presentes.length, coeficientePresente, porcentaje: coeficientePresente };
}

// ───────────────────────────── Transcripción ─────────────────────────────

export interface SegmentoTexto { orden: number; inicioSeg: number | null; finSeg: number | null; interlocutor: string | null; texto: string }

export const marcaTiempo = (seg: number | null): string => {
  if (seg === null || !Number.isFinite(seg) || seg < 0) return '--:--';
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = Math.floor(seg % 60);
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

/** Texto pegado a mano: «[mm:ss] Nombre: texto», «Nombre: texto» o una línea simple. Sin hora no se inventa una. */
export function parsearTranscripcionManual(texto: string): SegmentoTexto[] {
  const salida: SegmentoTexto[] = [];
  for (const cruda of texto.split(/\r?\n/)) {
    const linea = cruda.trim();
    if (!linea) continue;
    let resto = linea;
    let inicio: number | null = null;
    const t = /^\[(?:(\d+):)?(\d{1,2}):(\d{2})\]\s*/.exec(resto);
    if (t) {
      inicio = Number(t[1] ?? 0) * 3600 + Number(t[2]) * 60 + Number(t[3]);
      resto = resto.slice(t[0].length);
    }
    let interlocutor: string | null = null;
    const n = /^([^:]{2,60}):\s+(.+)$/.exec(resto);
    if (n && !/^https?$/i.test(n[1] ?? '')) {
      interlocutor = (n[1] ?? '').trim();
      resto = n[2] ?? '';
    }
    if (resto.trim()) salida.push({ orden: salida.length + 1, inicioSeg: inicio, finSeg: null, interlocutor, texto: resto.trim() });
  }
  return salida;
}

// ───────────────────────────── Sugerencias por reglas ─────────────────────────────

export interface SugerenciaDecision {
  tipo: TipoDecisionReunion;
  texto: string;
  segmentoOrden: number;
  votosFavor: number | null;
  votosContra: number | null;
  votosAbstencion: number | null;
}
export interface SugerenciaCompromiso { texto: string; segmentoOrden: number; fechaLimite: string | null }

const RE_VOTACION = /\bvotos?\s+a\s+favor\b|\ba\s+favor\b.*\ben\s+contra\b|\bvotaci[oó]n\b/i;
const RE_PROPOSICION = /\b(proposici[oó]n|propongo|se\s+propone|moci[oó]n)\b/i;
const RE_DECISION = /\b(se\s+aprueba|queda\s+aprobad[oa]|aprobad[oa]\s+por|se\s+acuerda|se\s+decide|se\s+autoriza|se\s+rechaza|queda\s+rechazad[oa])\b/i;
const RE_COMPROMISO = /\b(se\s+compromete|me\s+comprometo|queda\s+encargad[oa]|ser[aá]\s+responsable|se\s+encargar[aá]|se\s+asigna\s+a|como\s+compromiso)\b/i;

const numeroDe = (re: RegExp, texto: string): number | null => {
  const m = re.exec(texto);
  return m ? Number(m[1]) : null;
};

/** Fecha explícita (AAAA-MM-DD o DD/MM/AAAA); si no hay, `null` (nunca se calcula una). */
export function fechaExplicita(texto: string): string | null {
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(texto);
  const co = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(texto);
  const [a, m, d] = iso ? [iso[1], iso[2], iso[3]] : co ? [co[3], (co[2] ?? '').padStart(2, '0'), (co[1] ?? '').padStart(2, '0')] : [undefined, undefined, undefined];
  if (!a || !m || !d) return null;
  const f = new Date(`${a}-${m}-${d}T00:00:00Z`);
  return Number.isNaN(f.getTime()) || f.toISOString().slice(0, 10) !== `${a}-${m}-${d}` ? null : `${a}-${m}-${d}`;
}

/** Reglas simples sobre la transcripción: cada hallazgo apunta al segmento de donde sale y siempre queda para validar. */
export function extraerSugerencias(segmentos: readonly SegmentoTexto[]): { decisiones: SugerenciaDecision[]; compromisos: SugerenciaCompromiso[] } {
  const decisiones: SugerenciaDecision[] = [];
  const compromisos: SugerenciaCompromiso[] = [];
  for (const s of segmentos) {
    const t = s.texto;
    const tipo: TipoDecisionReunion | null = RE_VOTACION.test(t) ? 'VOTACION' : RE_PROPOSICION.test(t) ? 'PROPOSICION' : RE_DECISION.test(t) ? 'DECISION' : null;
    if (tipo) {
      decisiones.push({
        tipo, texto: t.slice(0, 1000), segmentoOrden: s.orden,
        votosFavor: numeroDe(/(\d+)\s+votos?\s+a\s+favor/i, t),
        votosContra: numeroDe(/(\d+)\s+(?:votos?\s+)?en\s+contra/i, t),
        votosAbstencion: numeroDe(/(\d+)\s+(?:votos?\s+)?(?:de\s+)?abstenci/i, t),
      });
    }
    if (RE_COMPROMISO.test(t)) compromisos.push({ texto: t.slice(0, 1000), segmentoOrden: s.orden, fechaLimite: fechaExplicita(t) });
  }
  return { decisiones, compromisos };
}

// ───────────────────────────── Borrador por plantilla ─────────────────────────────

export interface DatosBorrador {
  tipo: TipoReunion;
  titulo: string;
  fecha: string; // ya formateada (hora de Bogotá)
  lugar: string | null;
  ordenDelDia: string | null;
  participantes: readonly { nombre: string; calidad: string; presente: boolean; coeficiente: number | null }[];
  decisiones: readonly { tipo: TipoDecisionReunion; texto: string; votosFavor: number | null; votosContra: number | null; votosAbstencion: number | null }[];
  compromisos: readonly { texto: string; responsable: string | null; fechaLimite: string | null }[];
  segmentos: readonly SegmentoTexto[];
}

const pendiente = (etiqueta: string) => `[PENDIENTE: ${etiqueta}]`;

/**
 * Acta armada solo con datos del sistema y de la transcripción. Lo que falta queda como marca `[PENDIENTE: …]`;
 * una votación sin conteos no inventa resultado y el quórum sin coeficientes no se calcula.
 */
export function armarBorradorActa(d: DatosBorrador): string {
  const l: string[] = [];
  l.push(`# ACTA DE ${ETIQUETA_TIPO_REUNION[d.tipo].toUpperCase()}`, `[centro]${d.titulo}`, '');
  l.push(`Fecha y hora: ${d.fecha}`, `Lugar: ${d.lugar ?? pendiente('lugar de la reunión')}`, '');
  const presentes = d.participantes.filter((p) => p.presente);
  l.push('## Asistentes');
  if (presentes.length) presentes.forEach((p) => l.push(`- ${p.nombre} (${p.calidad.replace(/_/g, ' ').toLowerCase()})`));
  else l.push(pendiente('lista de asistentes'));
  const q = calcularQuorum(d.participantes);
  l.push('', '## Verificación del quórum');
  l.push(q.porcentaje === null ? pendiente('quórum verificado (faltan coeficientes o asistentes)') : `Asistió el ${q.porcentaje}% de los coeficientes de copropiedad (${q.presentes} asistentes).`);
  l.push('', '## Orden del día', d.ordenDelDia?.trim() ? d.ordenDelDia.trim() : pendiente('orden del día'));
  l.push('', '## Desarrollo de la reunión');
  if (d.segmentos.length) d.segmentos.forEach((s) => l.push(`- [${marcaTiempo(s.inicioSeg)}] ${s.interlocutor ? `${s.interlocutor}: ` : ''}${s.texto}`));
  else l.push(pendiente('transcripción de la reunión'));
  l.push('', '## Proposiciones, votaciones y decisiones');
  if (d.decisiones.length) {
    for (const x of d.decisiones) {
      const hayVotos = x.votosFavor !== null || x.votosContra !== null || x.votosAbstencion !== null;
      const votos = hayVotos
        ? ` Votos a favor: ${x.votosFavor ?? pendiente('votos a favor')}; en contra: ${x.votosContra ?? pendiente('votos en contra')}; abstenciones: ${x.votosAbstencion ?? pendiente('abstenciones')}.`
        : x.tipo === 'VOTACION' ? ` ${pendiente('resultado de la votación')}` : '';
      l.push(`- ${ETIQUETA_TIPO_DECISION_REUNION[x.tipo]}: ${x.texto}${votos}`);
    }
  } else l.push(pendiente('decisiones validadas'));
  l.push('', '## Compromisos');
  if (d.compromisos.length) d.compromisos.forEach((c) => l.push(`- ${c.texto} — responsable: ${c.responsable ?? pendiente('responsable')}; fecha: ${c.fechaLimite ?? pendiente('fecha de cumplimiento')}.`));
  else l.push('Sin compromisos validados.');
  l.push('', '---', 'Borrador generado con los datos del sistema y la transcripción; requiere revisión, aprobación y firmas antes de ser acta oficial.');
  return l.join('\n');
}

// ───────────────────────────── Firmas y publicación ─────────────────────────────

export function evaluarPublicacion(a: { estado: EstadoActa; firmantes: number; firmas: number; marcasPendientes: number }): { ok: boolean; mensaje: string } {
  if (a.estado !== 'APROBADA') return { ok: false, mensaje: 'El acta debe estar aprobada antes de publicarla' };
  if (a.firmantes < 1) return { ok: false, mensaje: 'Defina al menos un firmante' };
  if (a.firmas < a.firmantes) return { ok: false, mensaje: 'Faltan firmas' };
  if (a.marcasPendientes > 0) return { ok: false, mensaje: 'El acta tiene marcas pendientes' };
  return { ok: true, mensaje: 'Lista para publicar' };
}

export const codigoReunion = (n: number) => `REU-${String(n).padStart(4, '0')}`;
