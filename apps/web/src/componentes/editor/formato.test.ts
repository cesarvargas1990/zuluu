import { MODELOS_PLANTILLA, aBloques } from '@zulu/shared';
import { describe, expect, it } from 'vitest';
import { docATexto, textoADoc } from './formato';

describe('texto ↔ editor', () => {
  it('no cambia el documento final de ningún modelo al pasar por el editor', () => {
    for (const m of MODELOS_PLANTILLA) expect(aBloques(docATexto(textoADoc(m.contenido))), m.codigo).toEqual(aBloques(m.contenido));
  });
  it('conserva formato, alineación, listas y separador', () => {
    const texto = '# TÍTULO\n\n[derecha]Cali\n\nUno [b]dos [i]tres[/i][/b] y [u]{{unidad.codigo}}[/u]\notra línea\n\n- a\n- b\n\n3. c\n4. d\n\n---';
    expect(docATexto(textoADoc(texto))).toBe(texto);
  });
  it('no parte una variable con marcas de formato', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '{{unidad.', marks: [{ type: 'bold' }] }, { type: 'text', text: 'codigo}}' }] }] };
    expect(docATexto(doc)).toBe('[b]{{unidad.codigo}}[/b]');
  });
});
