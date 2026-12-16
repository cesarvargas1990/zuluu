import type { SegmentoTexto } from '@zulu/shared';
import { validarEndpoint } from './reuniones.reglas';

export interface ConfigProveedor { proveedor: string; endpoint: string | null; modelo: string | null; clave: string | null }
export type SegmentoProveedor = Pick<SegmentoTexto, 'inicioSeg' | 'finSeg' | 'interlocutor' | 'texto'>;

const BASE_OPENAI = 'https://api.openai.com/v1';
const MODELO_CLAUDE = 'claude-sonnet-5-5';

const base = (cfg: ConfigProveedor) => {
  if (!cfg.endpoint) return BASE_OPENAI;
  const v = validarEndpoint(cfg.endpoint);
  if (!v.ok) throw new Error(v.mensaje);
  return v.url;
};

const exigirClave = (cfg: ConfigProveedor) => {
  if (!cfg.clave) throw new Error('El proveedor no tiene clave configurada');
  return cfg.clave;
};

async function pedir(url: string, init: RequestInit, ms: number): Promise<unknown> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(ms), redirect: 'error' });
  if (!r.ok) throw new Error(`El proveedor respondió ${r.status}`);
  return r.json();
}

/** Audio → segmentos con marcas de tiempo. Los errores del proveedor se resumen sin devolver su cuerpo (puede traer datos). */
export async function transcribir(cfg: ConfigProveedor, archivo: { buffer: Buffer; mime: string; nombre: string }): Promise<SegmentoProveedor[]> {
  if (cfg.proveedor === 'SIMULADO') {
    return [{ inicioSeg: 0, finSeg: 5, interlocutor: null, texto: '[Transcripción de prueba: el proveedor simulado no procesa el audio real]' }];
  }
  if (cfg.proveedor !== 'OPENAI_COMPATIBLE') throw new Error('Proveedor de transcripción no disponible');
  const formulario = new FormData();
  formulario.append('file', new Blob([new Uint8Array(archivo.buffer)], { type: archivo.mime }), archivo.nombre);
  formulario.append('model', cfg.modelo || 'whisper-1');
  formulario.append('response_format', 'verbose_json');
  const j = (await pedir(`${base(cfg)}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${exigirClave(cfg)}` }, body: formulario }, 15 * 60_000)) as
    { text?: string; segments?: { start?: number; end?: number; text?: string; speaker?: string }[] };
  const segs = (j.segments ?? []).filter((s) => (s.text ?? '').trim());
  if (segs.length) return segs.map((s) => ({ inicioSeg: s.start ?? null, finSeg: s.end ?? null, interlocutor: s.speaker ?? null, texto: (s.text ?? '').trim().slice(0, 6000) }));
  if ((j.text ?? '').trim()) return [{ inicioSeg: null, finSeg: null, interlocutor: null, texto: (j.text ?? '').trim().slice(0, 6000) }];
  throw new Error('El proveedor no devolvió texto');
}

/** Texto → texto con un modelo de lenguaje. */
export async function redactar(cfg: ConfigProveedor, mensajes: { sistema: string; usuario: string }): Promise<string> {
  if (cfg.proveedor === 'ANTHROPIC') {
    const endpoint = cfg.endpoint ? base(cfg) : 'https://api.anthropic.com';
    const j = (await pedir(`${endpoint}/v1/messages`, {
      method: 'POST',
      headers: { 'x-api-key': exigirClave(cfg), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: cfg.modelo || MODELO_CLAUDE, max_tokens: 8000, system: mensajes.sistema, messages: [{ role: 'user', content: mensajes.usuario }] }),
    }, 5 * 60_000)) as { content?: { type: string; text?: string }[] };
    const t = (j.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n').trim();
    if (!t) throw new Error('El proveedor no devolvió texto');
    return t;
  }
  if (cfg.proveedor === 'OPENAI_COMPATIBLE') {
    const j = (await pedir(`${base(cfg)}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${exigirClave(cfg)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: cfg.modelo || 'gpt-4o', temperature: 0, messages: [{ role: 'system', content: mensajes.sistema }, { role: 'user', content: mensajes.usuario }] }),
    }, 5 * 60_000)) as { choices?: { message?: { content?: string } }[] };
    const t = (j.choices?.[0]?.message?.content ?? '').trim();
    if (!t) throw new Error('El proveedor no devolvió texto');
    return t;
  }
  throw new Error('Proveedor de redacción no disponible');
}
