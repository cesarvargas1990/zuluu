/** Puente entre el texto que guarda la plataforma (marcas sencillas) y el documento del editor visual. */
import { aBloques, type Bloque, type Tramo } from '@zulu/shared';
import type { JSONContent } from '@tiptap/react';

const ALINEACION = { centro: 'center', derecha: 'right' } as const;
const MARCAS = [['negrita', 'bold', 'b'], ['cursiva', 'italic', 'i'], ['subrayado', 'underline', 'u']] as const;

const nodosDeLinea = (linea: Tramo[]): JSONContent[] =>
  linea.map((t) => {
    const marks = MARCAS.filter(([campo]) => t[campo]).map(([, type]) => ({ type }));
    return { type: 'text', text: t.texto, ...(marks.length ? { marks } : {}) };
  });
const contenidoDe = (b: Bloque): JSONContent[] =>
  b.lineas.flatMap((l, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...nodosDeLinea(l)]);
const atributos = (b: Bloque) => (b.alineacion ? { textAlign: ALINEACION[b.alineacion] } : {});

export function textoADoc(texto: string): JSONContent {
  const content: JSONContent[] = [];
  for (const b of aBloques(texto)) {
    if (b.tipo === 'separador') content.push({ type: 'horizontalRule' });
    else if (b.tipo === 'titulo' || b.tipo === 'subtitulo') content.push({ type: 'heading', attrs: { level: b.tipo === 'titulo' ? 1 : 2, ...atributos(b) }, content: contenidoDe(b) });
    else if (b.tipo === 'parrafo') content.push({ type: 'paragraph', attrs: atributos(b), content: contenidoDe(b) });
    else {
      const type = b.tipo === 'vineta' ? 'bulletList' : 'orderedList';
      let lista = content.at(-1);
      if (lista?.type !== type) { lista = { type, ...(type === 'orderedList' ? { attrs: { start: b.numero ?? 1 } } : {}), content: [] }; content.push(lista); }
      lista.content!.push({ type: 'listItem', content: [{ type: 'paragraph', content: contenidoDe(b) }] });
    }
  }
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

/** Líneas de un nodo de texto, cada una con sus marcas abiertas y cerradas. */
function lineasDe(nodo: JSONContent): string[] {
  const lineas = [''];
  for (const n of nodo.content ?? []) {
    if (n.type === 'hardBreak') { lineas.push(''); continue; }
    if (n.type !== 'text') { lineas[lineas.length - 1] += lineasDe(n).join(' '); continue; }
    let t = n.text ?? '';
    for (const [, type, letra] of [...MARCAS].reverse()) if (n.marks?.some((m) => m.type === type)) t = `[${letra}]${t}[/${letra}]`;
    lineas[lineas.length - 1] += t;
  }
  return lineas.map(limpiar);
}
/** Une formatos seguidos y saca las marcas de dentro de las variables para que no se rompan. */
function limpiar(linea: string): string {
  let r = linea;
  for (let previo = ''; previo !== r; ) { previo = r; r = r.replace(/\[\/([biu])\]\[\1\]/g, ''); }
  return r.replace(/\{\{[^{}]*\}\}/g, (v) => v.replace(/\[\/?[biu]\]/g, '') + (v.match(/\[\/?[biu]\]/g)?.join('') ?? ''));
}
const prefijoAlineacion = (n: JSONContent) => (n.attrs?.textAlign === 'center' ? '[centro]' : n.attrs?.textAlign === 'right' ? '[derecha]' : '');
/** Las listas anidadas se aplanan: el documento final maneja un solo nivel. */
function elementos(lista: JSONContent): string[] {
  return (lista.content ?? []).flatMap((item) => {
    const hijos = item.content ?? [];
    const propio = hijos.filter((h) => !h.type?.endsWith('List')).flatMap(lineasDe).join(' ').trim();
    return [propio, ...hijos.filter((h) => h.type?.endsWith('List')).flatMap(elementos)].filter(Boolean);
  });
}

export function docATexto(doc: JSONContent): string {
  const bloques: string[] = [];
  for (const n of doc.content ?? []) {
    if (n.type === 'horizontalRule') bloques.push('---');
    else if (n.type === 'heading') {
      const t = lineasDe(n).join(' ').trim();
      if (t) bloques.push(`${n.attrs?.level === 1 ? '#' : '##'} ${prefijoAlineacion(n)}${t}`);
    } else if (n.type === 'bulletList') bloques.push(elementos(n).map((t) => `- ${t}`).join('\n'));
    else if (n.type === 'orderedList') bloques.push(elementos(n).map((t, i) => `${Number(n.attrs?.start ?? 1) + i}. ${t}`).join('\n'));
    else {
      const lineas = lineasDe(n).filter((l) => l.trim());
      if (lineas.length) bloques.push(prefijoAlineacion(n) + lineas.join('\n'));
    }
  }
  return bloques.filter(Boolean).join('\n\n');
}
