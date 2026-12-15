import TextAlign from '@tiptap/extension-text-align';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, type Ref, useImperativeHandle } from 'react';
import Button from 'react-bootstrap/Button';
import ButtonGroup from 'react-bootstrap/ButtonGroup';
import { docATexto, textoADoc } from './formato';
import { ResaltarVariables } from './variables';

export interface ControlEditor { insertar: (texto: string) => void }
export interface EditorDocumentoProps {
  id: string;
  /** id del rótulo visible. */
  rotulo: string;
  valor: string;
  alCambiar: (texto: string) => void;
  soloLectura?: boolean;
  control?: Ref<ControlEditor>;
}

type Accion = { nombre: string; icono?: string; texto?: string; activo?: (e: Editor) => boolean; hacer: (e: Editor) => void; disponible?: (e: Editor) => boolean };
const GRUPOS: { nombre: string; acciones: Accion[] }[] = [
  { nombre: 'Historial', acciones: [
    { nombre: 'Deshacer', icono: 'bi-arrow-counterclockwise', hacer: (e) => e.chain().focus().undo().run(), disponible: (e) => e.can().undo() },
    { nombre: 'Rehacer', icono: 'bi-arrow-clockwise', hacer: (e) => e.chain().focus().redo().run(), disponible: (e) => e.can().redo() },
  ] },
  { nombre: 'Estilo de párrafo', acciones: [
    { nombre: 'Texto normal', texto: 'Normal', activo: (e) => e.isActive('paragraph'), hacer: (e) => e.chain().focus().setParagraph().run() },
    { nombre: 'Título', texto: 'Título', activo: (e) => e.isActive('heading', { level: 1 }), hacer: (e) => e.chain().focus().toggleHeading({ level: 1 }).run() },
    { nombre: 'Subtítulo', texto: 'Subtítulo', activo: (e) => e.isActive('heading', { level: 2 }), hacer: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  ] },
  { nombre: 'Formato', acciones: [
    { nombre: 'Negrita', icono: 'bi-type-bold', activo: (e) => e.isActive('bold'), hacer: (e) => e.chain().focus().toggleBold().run() },
    { nombre: 'Cursiva', icono: 'bi-type-italic', activo: (e) => e.isActive('italic'), hacer: (e) => e.chain().focus().toggleItalic().run() },
    { nombre: 'Subrayado', icono: 'bi-type-underline', activo: (e) => e.isActive('underline'), hacer: (e) => e.chain().focus().toggleUnderline().run() },
    { nombre: 'Quitar formato', icono: 'bi-eraser', hacer: (e) => e.chain().focus().unsetAllMarks().run() },
  ] },
  { nombre: 'Listas', acciones: [
    { nombre: 'Viñetas', icono: 'bi-list-ul', activo: (e) => e.isActive('bulletList'), hacer: (e) => e.chain().focus().toggleBulletList().run() },
    { nombre: 'Lista numerada', icono: 'bi-list-ol', activo: (e) => e.isActive('orderedList'), hacer: (e) => e.chain().focus().toggleOrderedList().run() },
    { nombre: 'Línea separadora', icono: 'bi-hr', hacer: (e) => e.chain().focus().setHorizontalRule().run() },
  ] },
  { nombre: 'Alineación', acciones: [
    { nombre: 'Alineación normal', icono: 'bi-justify', activo: (e) => !e.isActive({ textAlign: 'center' }) && !e.isActive({ textAlign: 'right' }), hacer: (e) => e.chain().focus().unsetTextAlign().run() },
    { nombre: 'Centrar', icono: 'bi-text-center', activo: (e) => e.isActive({ textAlign: 'center' }), hacer: (e) => e.chain().focus().setTextAlign('center').run() },
    { nombre: 'Alinear a la derecha', icono: 'bi-text-right', activo: (e) => e.isActive({ textAlign: 'right' }), hacer: (e) => e.chain().focus().setTextAlign('right').run() },
  ] },
];

/** Editor visual (TipTap) de plantillas y documentos. Lee y entrega el mismo texto que guarda la plataforma. */
export default function EditorDocumento({ id, rotulo, valor, alCambiar, soloLectura, control }: EditorDocumentoProps) {
  // Último texto que ya refleja el editor: lo que no se toca no se reescribe.
  const reflejado = useRef(valor);
  const avisar = useRef(alCambiar);
  avisar.current = alCambiar;
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2] }, blockquote: false, code: false, codeBlock: false, strike: false, link: false }),
      TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right'] }),
      ResaltarVariables,
    ],
    content: textoADoc(valor),
    editable: !soloLectura,
    shouldRerenderOnTransaction: true,
    editorProps: { attributes: { id, role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': rotulo, lang: 'es', spellcheck: 'true', class: 'hoja' } },
    onUpdate: ({ editor: e }) => {
      reflejado.current = docATexto(e.getJSON());
      avisar.current(reflejado.current);
    },
  });
  useEffect(() => {
    if (!editor || valor === reflejado.current) return;
    reflejado.current = valor;
    editor.commands.setContent(textoADoc(valor), { emitUpdate: false });
  }, [editor, valor]);
  useEffect(() => {
    editor?.setEditable(!soloLectura, false);
  }, [editor, soloLectura]);
  useImperativeHandle(control, () => ({ insertar: (texto) => { editor?.chain().focus().insertContent({ type: 'text', text: texto }).run(); } }), [editor]);

  return (
    <div className={`editor-documento${soloLectura ? ' solo-lectura' : ''}`}>
      {!soloLectura && editor && (
        <div className="editor-barra" role="toolbar" aria-label="Formato del texto" aria-controls={id}>
          {GRUPOS.map((g) => (
            <ButtonGroup key={g.nombre} size="sm" aria-label={g.nombre}>
              {g.acciones.map((a) => (
                <Button key={a.nombre} variant="outline-secondary" type="button" title={a.nombre} aria-label={a.nombre} active={a.activo?.(editor)} aria-pressed={a.activo ? a.activo(editor) : undefined} disabled={a.disponible ? !a.disponible(editor) : false} onMouseDown={(ev) => ev.preventDefault()} onClick={() => a.hacer(editor)}>
                  {a.icono ? <i className={`bi ${a.icono}`} aria-hidden="true" /> : a.texto}
                </Button>
              ))}
            </ButtonGroup>
          ))}
        </div>
      )}
      <div className="editor-lienzo"><EditorContent editor={editor} /></div>
    </div>
  );
}
