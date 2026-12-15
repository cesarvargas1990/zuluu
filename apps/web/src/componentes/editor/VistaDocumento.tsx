import { aBloques, type Bloque, type Tramo } from '@zulu/shared';
import { Fragment, type ReactNode } from 'react';

const conFormato = (t: Tramo, clave: number) => {
  let r: ReactNode = t.texto;
  if (t.subrayado) r = <u>{r}</u>;
  if (t.cursiva) r = <em>{r}</em>;
  if (t.negrita) r = <strong>{r}</strong>;
  return <Fragment key={clave}>{r}</Fragment>;
};
const contenido = (b: Bloque) => b.lineas.map((l, i) => <Fragment key={i}>{i > 0 && <br />}{l.map(conFormato)}</Fragment>);
const clase = (b: Bloque) => (b.alineacion === 'centro' ? 'text-center' : b.alineacion === 'derecha' ? 'text-end' : undefined);

/** El documento como quedará al exportarlo. */
export function VistaDocumento({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  const nodos: ReactNode[] = [];
  let lista: Bloque[] = [];
  const cerrar = () => {
    if (!lista.length) return;
    const Lista = lista[0]!.tipo === 'vineta' ? 'ul' : 'ol';
    nodos.push(<Lista key={nodos.length} {...(Lista === 'ol' ? { start: lista[0]!.numero } : {})}>{lista.map((b, i) => <li key={i}>{contenido(b)}</li>)}</Lista>);
    lista = [];
  };
  for (const b of aBloques(texto)) {
    if (b.tipo === 'vineta' || b.tipo === 'numerada') {
      if (lista.length && lista[0]!.tipo !== b.tipo) cerrar();
      lista.push(b);
      continue;
    }
    cerrar();
    const k = nodos.length;
    if (b.tipo === 'separador') nodos.push(<hr key={k} />);
    else if (b.tipo === 'titulo') nodos.push(<h3 key={k} className={clase(b) ?? 'text-center'}>{contenido(b)}</h3>);
    else if (b.tipo === 'subtitulo') nodos.push(<h4 key={k} className={clase(b)}>{contenido(b)}</h4>);
    else nodos.push(<p key={k} className={clase(b)}>{contenido(b)}</p>);
  }
  cerrar();
  return <div className="editor-documento solo-lectura"><div className="editor-lienzo"><div className="hoja" role="region" aria-label={etiqueta}>{nodos}</div></div></div>;
}
