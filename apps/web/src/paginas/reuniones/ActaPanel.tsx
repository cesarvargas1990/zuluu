import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import Form from 'react-bootstrap/Form';
import Table from 'react-bootstrap/Table';
import { membresiasApi } from '@/api/membresias';
import { reunionesApi, type ReunionDetalle, type VersionActa } from '@/api/reuniones';
import { Combo } from '@/componentes/Combo';
import { Alerta, Boton, Campo, Etiqueta } from '@/componentes/ui';
import { ETIQUETA_ESTADO_ACTA, TONO_ACTA, fechaHora } from './etiquetas';
import type { useAccion } from './useAccion';

type Accion = ReturnType<typeof useAccion>;
interface Derechos { crear: boolean; editar: boolean; aprobar: boolean; exportar: boolean }

const descargar = (blob: Blob, nombre: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.click();
  URL.revokeObjectURL(url);
};

function Firmantes({ r, v, accion }: { r: ReunionDetalle; v: VersionActa; accion: Accion }) {
  const miembros = useQuery({ queryKey: ['membresias-reunion'], queryFn: membresiasApi.listar, retry: false });
  const lista = (miembros.data ?? []).filter((m) => m.activo && m.usuario.activo).map((m) => ({ id: m.usuario.id, nombre: m.usuario.nombre }));
  const [elegidos, setElegidos] = useState<{ usuarioId: string; nombre: string; cargo: string }[]>([]);
  const agregar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const id = String(d.get('usuarioId') ?? '');
    const cargo = String(d.get('cargo') ?? '').trim();
    const m = lista.find((x) => x.id === id);
    if (!m || cargo.length < 2) { accion.fallar('Seleccione al firmante e indique su cargo'); return; }
    if (elegidos.some((x) => x.usuarioId === id)) { accion.fallar('Un firmante no puede repetirse'); return; }
    setElegidos([...elegidos, { usuarioId: id, nombre: m.nombre, cargo }]);
    form.reset();
  };
  return (
    <section aria-label="Firmantes" className="mt-3">
      <h4 className="h6">Firmantes del acta</h4>
      {elegidos.length > 0 && <ul>{elegidos.map((f) => <li key={f.usuarioId}>{f.nombre} — {f.cargo} <Boton variante="enlace" onClick={() => setElegidos(elegidos.filter((x) => x.usuarioId !== f.usuarioId))}>Quitar<span className="visually-hidden"> a {f.nombre}</span></Boton></li>)}</ul>}
      <Form aria-label="Agregar firmante" className="row g-2 align-items-end" onSubmit={agregar}>
        <div className="col-md-4"><Form.Label htmlFor="firmante">Persona</Form.Label><Combo id="firmante" name="usuarioId" defaultValue=""><option value="">Seleccione…</option>{lista.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}</Combo></div>
        <div className="col-md-4"><Campo etiqueta="Cargo con el que firma" name="cargo" maxLength={120} /></div>
        <div className="col-md-2"><Boton type="submit" variante="secundario">Agregar firmante</Boton></div>
      </Form>
      <Boton className="mt-3" disabled={!elegidos.length} cargando={accion.cargando}
        onClick={() => accion.ejecutar(() => reunionesApi.accionActa(r.id, v.id, 'enviar', { firmantes: elegidos.map(({ usuarioId, cargo }) => ({ usuarioId, cargo })) }), 'Acta enviada a revisión')}>Enviar a revisión</Boton>
    </section>
  );
}

function Version({ r, v, vigente, d, yoId, accion }: { r: ReunionDetalle; v: VersionActa; vigente: boolean; d: Derechos; yoId: string; accion: Accion }) {
  const [texto, setTexto] = useState(v.contenido);
  const [motivo, setMotivo] = useState('');
  const pendiente = v.firmas.find((f) => f.usuarioId === yoId && !f.firmadoEn);
  const firmadas = v.firmas.filter((f) => f.firmadoEn).length;
  const esAutor = v.autorId === yoId;
  const pedirMotivo = (fn: (m: string) => Promise<unknown>, ok: string) => {
    if (motivo.trim().length < 3) { accion.fallar('Indique el motivo'); return; }
    accion.ejecutar(() => fn(motivo.trim()), ok);
    setMotivo('');
  };
  const bajar = (formato: 'pdf' | 'word') => accion.ejecutar(async () => descargar(await reunionesApi.exportarActa(r.id, v.id, formato), `ACTA-${r.codigo}-v${v.numero}.${formato === 'pdf' ? 'pdf' : 'docx'}`), 'Acta exportada');
  return (
    <article aria-label={`Versión ${v.numero} del acta`} className="mb-4">
      <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
        <h3 className="h5 mb-0">Versión {v.numero}</h3><Etiqueta tono={TONO_ACTA[v.estado]}>{ETIQUETA_ESTADO_ACTA[v.estado]}</Etiqueta>
        <span className="small text-body-secondary">Origen: {v.origen === 'IA' ? `IA (${v.proveedor})` : v.origen === 'PLANTILLA' ? 'plantilla' : 'manual'} · Autor: {v.autor ?? '—'}</span>
      </div>
      {v.motivoDevolucion && v.estado === 'BORRADOR' && <Alerta tono="aviso" className="mb-2">Devuelta: {v.motivoDevolucion}</Alerta>}
      {v.marcasPendientes > 0 && ['BORRADOR', 'EN_REVISION'].includes(v.estado) && <Alerta tono="aviso" className="mb-2">Quedan {v.marcasPendientes} marcas «[PENDIENTE: …]». No se puede aprobar hasta resolverlas.</Alerta>}
      {v.estado === 'BORRADOR' && vigente && d.editar ? (
        <>
          <Form.Label htmlFor={`acta-${v.id}`} className="visually-hidden">Contenido del acta</Form.Label>
          <Form.Control id={`acta-${v.id}`} as="textarea" rows={18} value={texto} onChange={(e) => setTexto(e.target.value)} className="font-monospace" />
          <div className="d-flex gap-2 mt-2"><Boton cargando={accion.cargando} disabled={texto.trim().length < 10} onClick={() => accion.ejecutar(() => reunionesApi.editarActa(r.id, v.id, texto), 'Borrador guardado')}>Guardar borrador</Boton></div>
          <Firmantes r={r} v={v} accion={accion} />
        </>
      ) : <pre className="border rounded p-3 bg-body-tertiary" style={{ whiteSpace: 'pre-wrap' }}>{v.contenido}</pre>}
      {v.estado === 'EN_REVISION' && vigente && d.aprobar && (
        <div className="mt-2">
          {esAutor && <Alerta tono="aviso" className="mb-2">Usted elaboró este borrador: debe revisarlo otra persona.</Alerta>}
          <div className="d-flex flex-wrap gap-2 align-items-end">
            <Boton disabled={esAutor} cargando={accion.cargando} onClick={() => accion.ejecutar(() => reunionesApi.accionActa(r.id, v.id, 'aprobar'), 'Acta aprobada')}>Aprobar acta</Boton>
            <div style={{ minWidth: 260 }}><Campo etiqueta="Motivo (devolver o anular)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={1000} /></div>
            <Boton variante="secundario" disabled={esAutor} onClick={() => pedirMotivo((m) => reunionesApi.accionActa(r.id, v.id, 'devolver', { motivo: m }), 'Acta devuelta')}>Devolver</Boton>
            <Boton variante="peligro" onClick={() => pedirMotivo((m) => reunionesApi.accionActa(r.id, v.id, 'anular', { motivo: m }), 'Acta anulada')}>Anular</Boton>
          </div>
        </div>
      )}
      {v.firmas.length > 0 && (
        <Table responsive size="sm" className="mt-3 align-middle" aria-label="Firmas del acta">
          <thead><tr><th>Firmante</th><th>Cargo</th><th>Firma</th></tr></thead>
          <tbody>{v.firmas.map((f) => <tr key={f.id}><td>{f.nombre}</td><td>{f.cargo}</td><td>{f.firmadoEn ? <>Firmó el {fechaHora(f.firmadoEn)} <code title={f.huella ?? ''}>{f.huella?.slice(0, 10)}…</code></> : <Etiqueta tono="aviso">Pendiente de firma</Etiqueta>}</td></tr>)}</tbody>
        </Table>
      )}
      {v.estado === 'APROBADA' && vigente && (
        <div className="d-flex flex-wrap gap-2 mt-2">
          {pendiente && <Boton cargando={accion.cargando} onClick={() => accion.ejecutar(() => reunionesApi.accionActa(r.id, v.id, 'firmar'), 'Firma registrada')}>Firmar el acta</Boton>}
          {d.aprobar && <Boton disabled={firmadas < v.firmas.length} cargando={accion.cargando} onClick={() => accion.ejecutar(() => reunionesApi.accionActa(r.id, v.id, 'publicar'), 'Acta publicada')}>Publicar acta oficial</Boton>}
          {d.aprobar && <Boton variante="peligro" onClick={() => pedirMotivo((m) => reunionesApi.accionActa(r.id, v.id, 'anular', { motivo: m }), 'Acta anulada')}>Anular</Boton>}
          {d.aprobar && <div style={{ minWidth: 260 }}><Campo etiqueta="Motivo para anular" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={1000} /></div>}
          {firmadas < v.firmas.length && <p className="w-100 mb-0 small text-body-secondary">Se publica cuando todos los firmantes hayan firmado ({firmadas} de {v.firmas.length}).</p>}
        </div>
      )}
      {['APROBADA', 'PUBLICADA'].includes(v.estado) && d.exportar && (
        <div className="d-flex gap-2 mt-2"><Boton variante="secundario" onClick={() => bajar('pdf')}>Descargar PDF</Boton><Boton variante="secundario" onClick={() => bajar('word')}>Descargar Word</Boton></div>
      )}
      {v.aprobadoPor && <p className="small text-body-secondary mt-2 mb-0">Aprobada por {v.aprobadoPor} el {fechaHora(v.aprobadoEn)} · huella <code>{v.huella?.slice(0, 16)}…</code></p>}
    </article>
  );
}

export function ActaPanel({ r, derechos, yoId, accion }: { r: ReunionDetalle; derechos: Derechos; yoId: string; accion: Accion }) {
  const versiones = r.acta?.versiones ?? [];
  const actual = versiones[0];
  const abierta = actual && ['EN_REVISION', 'APROBADA'].includes(actual.estado);
  return (
    <>
      <Alerta className="mb-3">El borrador se arma solo con los datos validados y la transcripción; lo que falta queda como «[PENDIENTE: …]». Un acta solo es oficial cuando está revisada por otra persona, firmada y publicada.</Alerta>
      {derechos.crear && r.estado !== 'CANCELADA' && !abierta && (
        <div className="d-flex flex-wrap gap-2 mb-3">
          <Boton cargando={accion.cargando} onClick={() => accion.ejecutar(() => reunionesApi.generarActa(r.id, 'PLANTILLA'), 'Borrador generado')}>{actual?.estado === 'BORRADOR' ? 'Regenerar borrador con plantilla' : actual ? 'Nueva versión con plantilla' : 'Generar borrador con plantilla'}</Boton>
          <Boton variante="secundario" cargando={accion.cargando} onClick={() => accion.ejecutar(() => reunionesApi.generarActa(r.id, 'IA'), 'Borrador generado')}>Generar borrador con IA</Boton>
        </div>
      )}
      {!versiones.length && <Alerta>Todavía no hay borradores del acta.</Alerta>}
      {versiones.map((v, i) => <Version key={`${v.id}:${v.estado}:${v.contenido.length}`} r={r} v={v} vigente={i === 0} d={derechos} yoId={yoId} accion={accion} />)}
    </>
  );
}
