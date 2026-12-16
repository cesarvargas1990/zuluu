import { marcaTiempo } from '@zulu/shared';
import { useState, type FormEvent } from 'react';
import Form from 'react-bootstrap/Form';
import { reunionesApi, type ReunionDetalle, type Segmento } from '@/api/reuniones';
import { Alerta, Boton, Campo, Etiqueta } from '@/componentes/ui';
import { ETIQUETA_PROVEEDOR, fechaHora } from './etiquetas';
import type { useAccion } from './useAccion';

type Accion = ReturnType<typeof useAccion>;

function Fila({ s, puedeEditar, guardar, ir }: { s: Segmento; puedeEditar: boolean; guardar: (s: Segmento, texto: string, interlocutor: string) => void; ir: (seg: number | null) => void }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(s.texto);
  const [quien, setQuien] = useState(s.interlocutor ?? '');
  return (
    <li className="py-2 border-bottom">
      <div className="d-flex flex-wrap gap-2 align-items-baseline">
        <Boton variante="enlace" onClick={() => ir(s.inicioSeg)} aria-label={`Ir al minuto ${marcaTiempo(s.inicioSeg)} de la grabación`}><code>{marcaTiempo(s.inicioSeg)}</code></Boton>
        <strong>{s.interlocutor ?? 'Interlocutor sin identificar'}</strong>
        {s.editado && <Etiqueta tono="info">Corregido</Etiqueta>}
        {puedeEditar && !editando && <Boton variante="enlace" onClick={() => setEditando(true)}>Corregir<span className="visually-hidden"> el segmento {s.orden}</span></Boton>}
      </div>
      {editando ? (
        <Form className="mt-2" onSubmit={(e: FormEvent) => { e.preventDefault(); guardar(s, texto, quien); setEditando(false); }}>
          <Campo etiqueta="Interlocutor" value={quien} onChange={(e) => setQuien(e.target.value)} maxLength={120} />
          <Form.Group className="mt-2"><Form.Label htmlFor={`seg-${s.id}`}>Texto</Form.Label><Form.Control id={`seg-${s.id}`} as="textarea" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} required maxLength={6000} /></Form.Group>
          <div className="d-flex gap-2 mt-2"><Boton type="submit">Guardar corrección</Boton><Boton variante="secundario" onClick={() => { setTexto(s.texto); setQuien(s.interlocutor ?? ''); setEditando(false); }}>Cancelar</Boton></div>
        </Form>
      ) : <p className="mb-0 mt-1">{s.texto}</p>}
      {s.editado && !editando && <p className="small text-body-secondary mb-0">Original: {s.textoOriginal}</p>}
    </li>
  );
}

export function Transcripcion({ r, puedeEditar, accion, audioRef }: { r: ReunionDetalle; puedeEditar: boolean; accion: Accion; audioRef: React.RefObject<HTMLAudioElement | null> }) {
  const [resultado, setResultado] = useState('');
  const pegar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const texto = String(new FormData(form).get('texto') ?? '');
    accion.ejecutar(() => reunionesApi.transcripcionManual(r.id, texto), 'Transcripción registrada');
    form.reset();
  };
  const ir = (seg: number | null) => {
    if (seg === null || !audioRef.current) { accion.fallar('Cargue el audio en la pestaña «Grabación» para saltar a esta marca.'); return; }
    audioRef.current.currentTime = seg;
    void audioRef.current.play();
  };
  const sugerir = (fuente: 'REGLAS' | 'IA') => accion.ejecutar(async () => {
    const x = await reunionesApi.sugerencias(r.id, fuente);
    setResultado(`${x.decisiones} decisiones y ${x.compromisos} compromisos sugeridos${x.descartadas ? `; ${x.descartadas} descartados por no tener sustento en la transcripción` : ''}. Revíselos en «Decisiones y compromisos».`);
  }, 'Sugerencias generadas');
  const guardar = (s: Segmento, texto: string, interlocutor: string) =>
    accion.ejecutar(() => reunionesApi.editarSegmento(r.id, s.id, { texto, interlocutor: interlocutor.trim() || null }), 'Segmento corregido');
  return (
    <>
      <p className="text-body-secondary">La transcripción es un apoyo: verifíquela contra la grabación original y corríjala antes de generar el acta. Las correcciones conservan el texto original.</p>
      {r.transcripciones.length > 0 && (
        <ul className="list-unstyled mb-3">
          {r.transcripciones.map((t) => (
            <li key={t.id} className="mb-1">
              {t.estado === 'PROCESANDO' && <Etiqueta tono="info">Procesando…</Etiqueta>}{t.estado === 'LISTA' && <Etiqueta tono="ok">Lista</Etiqueta>}{t.estado === 'FALLIDA' && <Etiqueta tono="error">Fallida</Etiqueta>}{' '}
              {ETIQUETA_PROVEEDOR[t.proveedor] ?? t.proveedor} · {fechaHora(t.createdAt)}{t.error ? ` · ${t.error}` : ''}
            </li>
          ))}
        </ul>
      )}
      {puedeEditar && r.estado !== 'CANCELADA' && (
        <div className="mb-4">
          <div className="d-flex flex-wrap gap-2 mb-3">
            <Boton onClick={() => accion.ejecutar(() => reunionesApi.transcribir(r.id), 'Transcripción en proceso')} disabled={!r.grabaciones.length} cargando={accion.cargando}>Transcribir la última grabación</Boton>
            <Boton variante="secundario" onClick={() => sugerir('REGLAS')} disabled={!r.segmentos.length}>Sugerir decisiones y compromisos (reglas)</Boton>
            <Boton variante="secundario" onClick={() => sugerir('IA')} disabled={!r.segmentos.length}>Sugerir con IA</Boton>
          </div>
          <Form aria-label="Pegar transcripción" onSubmit={pegar}>
            <Form.Label htmlFor="texto-transcripcion">Pegar una transcripción (una intervención por línea; opcional «[mm:ss] Nombre: texto»)</Form.Label>
            <Form.Control id="texto-transcripcion" name="texto" as="textarea" rows={5} required minLength={3} />
            <Boton type="submit" variante="secundario" className="mt-2" cargando={accion.cargando}>Registrar transcripción</Boton>
          </Form>
          {resultado && <Alerta tono="ok" className="mt-3">{resultado}</Alerta>}
        </div>
      )}
      {r.segmentos.length ? (
        <ol className="list-unstyled mb-0" aria-label="Transcripción vigente">
          {r.segmentos.map((s) => <Fila key={`${s.id}-${s.texto}-${s.interlocutor}`} s={s} puedeEditar={puedeEditar} guardar={guardar} ir={ir} />)}
        </ol>
      ) : <Alerta>Aún no hay una transcripción lista.</Alerta>}
    </>
  );
}
