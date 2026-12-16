import { TIPOS_DECISION_REUNION, marcaTiempo, type SegmentoTexto, type SugerenciaCompromiso, type SugerenciaDecision } from '@zulu/shared';
import { z } from 'zod';

/** Endpoints de proveedores: solo https y nunca hacia redes internas (evita usar el servidor para llegar a servicios privados). */
export function validarEndpoint(valor: string): { ok: true; url: string } | { ok: false; mensaje: string } {
  let u: URL;
  try { u = new URL(valor); } catch { return { ok: false, mensaje: 'La dirección del servicio no es válida' }; }
  if (u.protocol !== 'https:') return { ok: false, mensaje: 'La dirección del servicio debe usar https' };
  const h = u.hostname.toLowerCase();
  const privada = h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '[::1]' || h.startsWith('[')
    || /^(127|10|0)\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
  if (privada) return { ok: false, mensaje: 'La dirección del servicio no puede ser una red interna' };
  return { ok: true, url: u.toString().replace(/\/+$/, '') };
}

export const PROMPT_ACTA = [
  'Eres redactor de actas de propiedad horizontal en Colombia (Ley 675 de 2001).',
  'Usa EXCLUSIVAMENTE los datos entregados. No inventes asistentes, quórum, votaciones, decisiones, cifras ni intervenciones.',
  'Si falta un dato escribe [PENDIENTE: descripción de lo que falta]. No completes votos ni resultados que no estén en los datos.',
  'Formato de salida: texto plano; títulos con "# ", secciones con "## ", viñetas con "- ". Sin Markdown adicional.',
  'Cuando afirmes algo de la deliberación, cita la marca de tiempo [mm:ss] del segmento de la transcripción.',
].join(' ');

export const PROMPT_EXTRACCION = [
  'Analiza la transcripción de una reunión de propiedad horizontal. Devuelve SOLO un JSON con la forma',
  '{"decisiones":[{"tipo":"DECISION|PROPOSICION|VOTACION","texto":"...","segmento":N,"votosFavor":n|null,"votosContra":n|null,"votosAbstencion":n|null}],',
  '"compromisos":[{"texto":"...","segmento":N,"fechaLimite":"AAAA-MM-DD"|null}]}.',
  '"segmento" es el número [N] del fragmento de donde sale. Incluye únicamente lo que se diga de forma expresa; si no hay, listas vacías.',
  'No inventes votos, responsables ni fechas: usa null cuando no se mencionen.',
].join(' ');

export const lineaTranscripcion = (s: SegmentoTexto) => `[${s.orden}] (${marcaTiempo(s.inicioSeg)}) ${s.interlocutor ? `${s.interlocutor}: ` : ''}${s.texto}`;

const entero = z.number().int().min(0).nullable().optional();
const esquemaIa = z.object({
  decisiones: z.array(z.object({ tipo: z.enum(TIPOS_DECISION_REUNION), texto: z.string().min(3), segmento: z.number().int(), votosFavor: entero, votosContra: entero, votosAbstencion: entero })).default([]),
  compromisos: z.array(z.object({ texto: z.string().min(3), segmento: z.number().int(), fechaLimite: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() })).default([]),
});

/**
 * Respuesta de un modelo → sugerencias. Se descarta todo lo que no apunte a un segmento real de la transcripción:
 * lo que no tiene sustento en el audio no entra, ni siquiera como sugerencia.
 */
export function parsearSugerenciasIa(texto: string, ordenesValidos: ReadonlySet<number>): { decisiones: SugerenciaDecision[]; compromisos: SugerenciaCompromiso[]; descartadas: number } {
  const bruto = /\{[\s\S]*\}/.exec(texto)?.[0];
  if (!bruto) return { decisiones: [], compromisos: [], descartadas: 0 };
  let json: unknown;
  try { json = JSON.parse(bruto); } catch { return { decisiones: [], compromisos: [], descartadas: 0 }; }
  const r = esquemaIa.safeParse(json);
  if (!r.success) return { decisiones: [], compromisos: [], descartadas: 0 };
  let descartadas = 0;
  const decisiones: SugerenciaDecision[] = [];
  for (const d of r.data.decisiones) {
    if (!ordenesValidos.has(d.segmento)) { descartadas++; continue; }
    decisiones.push({ tipo: d.tipo, texto: d.texto.slice(0, 1000), segmentoOrden: d.segmento, votosFavor: d.votosFavor ?? null, votosContra: d.votosContra ?? null, votosAbstencion: d.votosAbstencion ?? null });
  }
  const compromisos: SugerenciaCompromiso[] = [];
  for (const c of r.data.compromisos) {
    if (!ordenesValidos.has(c.segmento)) { descartadas++; continue; }
    const f = c.fechaLimite && !Number.isNaN(new Date(`${c.fechaLimite}T00:00:00Z`).getTime()) && new Date(`${c.fechaLimite}T00:00:00Z`).toISOString().slice(0, 10) === c.fechaLimite ? c.fechaLimite : null;
    compromisos.push({ texto: c.texto.slice(0, 1000), segmentoOrden: c.segmento, fechaLimite: f });
  }
  return { decisiones, compromisos, descartadas };
}

/** Rango HTTP «bytes=a-b» → límites dentro del tamaño; `null` si no es válido. */
export function interpretarRango(cabecera: string | undefined, tamano: number): { inicio: number; fin: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecera ?? '');
  if (!m || (!m[1] && !m[2]) || tamano <= 0) return null;
  let inicio = m[1] ? Number(m[1]) : tamano - Number(m[2]);
  const fin = m[1] && m[2] ? Math.min(Number(m[2]), tamano - 1) : tamano - 1;
  inicio = Math.max(0, inicio);
  return inicio > fin || inicio >= tamano ? null : { inicio, fin };
}
