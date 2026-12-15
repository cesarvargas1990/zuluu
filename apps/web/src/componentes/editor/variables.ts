/** Resalta en el editor las variables `{{…}}` y las marcas de dato pendiente, sin cambiar el texto. */
import { Extension } from '@tiptap/react';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const RE = /\{\{[^{}]*\}\}|\[PENDIENTE: [^\]]*\]/g;

export const ResaltarVariables = Extension.create({
  name: 'resaltarVariables',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations(estado) {
            const marcas: Decoration[] = [];
            estado.doc.descendants((nodo, pos) => {
              if (!nodo.isText) return;
              for (const m of (nodo.text ?? '').matchAll(RE)) {
                const clase = m[0].startsWith('{{') ? 'editor-variable' : 'editor-pendiente';
                marcas.push(Decoration.inline(pos + m.index, pos + m.index + m[0].length, { class: clase }));
              }
            });
            return DecorationSet.create(estado.doc, marcas);
          },
        },
      }),
    ];
  },
});
