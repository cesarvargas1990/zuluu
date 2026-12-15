import { lazy, Suspense } from 'react';
import type { EditorDocumentoProps } from './EditorDocumento';

const EditorDocumento = lazy(() => import('./EditorDocumento'));

/** El editor se descarga solo cuando se abre una pantalla que lo usa. */
export function Editor(props: EditorDocumentoProps) {
  return (
    <Suspense fallback={<p role="status" className="text-body-secondary">Cargando editor…</p>}>
      <EditorDocumento {...props} />
    </Suspense>
  );
}
