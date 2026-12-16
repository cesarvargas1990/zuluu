import { useEffect, useRef, useState, type FormEvent } from 'react';
import Form from 'react-bootstrap/Form';
import Table from 'react-bootstrap/Table';
import { reunionesApi, type ReunionDetalle } from '@/api/reuniones';
import { Alerta, Boton, Campo } from '@/componentes/ui';
import { fechaHora, tamanoLegible } from './etiquetas';
import { mensajeDe, type useAccion } from './useAccion';

type Accion = ReturnType<typeof useAccion>;

/** Autorización, carga de archivos y grabación desde el navegador; el audio se reproduce desde aquí para verificar la transcripción. */
export function Grabacion({ r, puedeEditar, accion, audioRef }: { r: ReunionDetalle; puedeEditar: boolean; accion: Accion; audioRef: React.RefObject<HTMLAudioElement | null> }) {
  const [grabando, setGrabando] = useState(false);
  const [errorLocal, setErrorLocal] = useState('');
  const [urlAudio, setUrlAudio] = useState<{ id: string; url: string } | null>(null);
  const grabador = useRef<MediaRecorder | null>(null);
  const trozos = useRef<Blob[]>([]);
  useEffect(() => () => { if (urlAudio) URL.revokeObjectURL(urlAudio.url); }, [urlAudio]);

  const guardarAutorizacion = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const cuerpo = { autorizaGrabacion: d.get('autoriza') === 'on', notaAutorizacion: String(d.get('nota') ?? '').trim() || null };
    accion.ejecutar(() => reunionesApi.actualizar(r.id, cuerpo), 'Autorización registrada');
  };
  const cargar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const archivo = (new FormData(form).get('archivo') as File | null);
    if (!archivo || !archivo.size) { accion.fallar('Seleccione la grabación.'); return; }
    accion.ejecutar(() => reunionesApi.subirGrabacion(r.id, archivo, archivo.name, 'CARGA'), 'Grabación guardada');
    form.reset();
  };
  const iniciar = async () => {
    setErrorLocal('');
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
      const g = new MediaRecorder(flujo);
      trozos.current = [];
      g.ondataavailable = (ev) => { if (ev.data.size) trozos.current.push(ev.data); };
      g.onstop = () => {
        flujo.getTracks().forEach((t) => t.stop());
        const blob = new Blob(trozos.current, { type: g.mimeType || 'audio/webm' });
        const ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm';
        accion.ejecutar(() => reunionesApi.subirGrabacion(r.id, blob, `grabacion-${r.codigo}.${ext}`, 'GRABADA'), 'Grabación guardada');
      };
      g.start();
      grabador.current = g;
      setGrabando(true);
    } catch {
      setErrorLocal('No se pudo acceder al micrófono. Revise el permiso del navegador.');
    }
  };
  const detener = () => { grabador.current?.stop(); setGrabando(false); };
  const escuchar = async (id: string) => {
    try {
      const blob = await reunionesApi.audio(r.id, id);
      setUrlAudio({ id, url: URL.createObjectURL(blob) });
    } catch (e) { setErrorLocal(mensajeDe(e)); }
  };
  const bloqueada = !r.autorizaGrabacion;
  return (
    <>
      {puedeEditar && (
        <Form aria-label="Autorización de grabación" className="mb-4" onSubmit={guardarAutorizacion} key={`${r.autorizaGrabacion}`}>
          <Form.Check type="checkbox" name="autoriza" id="autoriza" label="Los participantes autorizaron la grabación de esta reunión" defaultChecked={r.autorizaGrabacion} />
          <div className="mt-2" style={{ maxWidth: 520 }}><Campo etiqueta="Cómo se obtuvo la autorización" name="nota" defaultValue={r.notaAutorizacion ?? ''} maxLength={1000} /></div>
          <Boton type="submit" variante="secundario" className="mt-2" cargando={accion.cargando}>Guardar autorización</Boton>
        </Form>
      )}
      {!puedeEditar && <p>Autorización de grabación: {r.autorizaGrabacion ? 'registrada' : 'no registrada'}.</p>}
      {errorLocal && <Alerta tono="error" className="mb-3">{errorLocal}</Alerta>}
      {puedeEditar && (
        <div className="mb-4">
          {bloqueada && <Alerta tono="aviso" className="mb-3">Registre la autorización de grabación para cargar o grabar audio.</Alerta>}
          <Form aria-label="Cargar grabación" className="d-flex flex-wrap gap-2 align-items-end" onSubmit={cargar}>
            <div><Form.Label htmlFor="archivo-grabacion">Cargar audio o video (hasta 100 MB)</Form.Label><Form.Control id="archivo-grabacion" name="archivo" type="file" accept="audio/*,video/mp4,video/webm,video/quicktime" disabled={bloqueada} /></div>
            <Boton type="submit" disabled={bloqueada} cargando={accion.cargando}>Subir archivo</Boton>
            {grabando
              ? <Boton variante="peligro" onClick={detener}>Detener y guardar</Boton>
              : <Boton variante="secundario" onClick={iniciar} disabled={bloqueada}>Grabar desde el navegador</Boton>}
          </Form>
          {grabando && <p role="status" className="mt-2 mb-0">Grabando… pulse «Detener y guardar» al terminar.</p>}
        </div>
      )}
      {r.grabaciones.length ? (
        <Table responsive size="sm" className="align-middle">
          <thead><tr><th>Archivo</th><th>Origen</th><th>Tamaño</th><th>Fecha</th><th>Huella SHA-256</th><th><span className="visually-hidden">Escuchar</span></th></tr></thead>
          <tbody>
            {r.grabaciones.map((g) => (
              <tr key={g.id}>
                <td>{g.nombreArchivo}</td><td>{g.origen === 'GRABADA' ? 'Grabada en la plataforma' : 'Cargada'}</td><td>{tamanoLegible(g.tamano)}</td><td>{fechaHora(g.createdAt)}</td>
                <td><code title={g.sha256}>{g.sha256.slice(0, 12)}…</code></td>
                <td><Boton variante="enlace" onClick={() => escuchar(g.id)}>Escuchar<span className="visually-hidden"> {g.nombreArchivo}</span></Boton></td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <Alerta>Aún no hay grabaciones.</Alerta>}
      {urlAudio && <audio ref={audioRef} controls src={urlAudio.url} className="w-100 mt-3" aria-label="Grabación original de la reunión" />}
    </>
  );
}
