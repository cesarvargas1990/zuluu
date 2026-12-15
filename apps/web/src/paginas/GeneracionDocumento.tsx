import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AREA_TIPO_DOCUMENTO, diferenciaLineas, permisosPorDefecto } from '@zulu/shared';
import { useState, type FormEvent } from 'react';
import Alert from 'react-bootstrap/Alert';
import Badge from 'react-bootstrap/Badge';
import Button from 'react-bootstrap/Button';
import Card from 'react-bootstrap/Card';
import Form from 'react-bootstrap/Form';
import Table from 'react-bootstrap/Table';
import { Link, useParams } from 'react-router';
import { generacionApi } from '@/api/generacion';
import { propietariosApi } from '@/api/propietarios';
import { Editor } from '@/componentes/editor/Editor';
import { DialogoConfirmacion } from '@/componentes/Dialogo';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { ETIQUETA_ACCION_DOC, ETIQUETA_ESTADO_DOC, VARIANTE_ESTADO_DOC } from './generacionEtiquetas';
import { mensajeError } from './juridicoEtiquetas';
import { fecha } from './recaudos/formato';

const guardar = (blob: Blob, nombre: string) => {
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = nombre; a.click(); URL.revokeObjectURL(url);
};

/** Detalle de un documento generado: edición, revisión, aprobación, descarga y envío por correo. */
export function GeneracionDocumento() {
  const { id = '' } = useParams();
  useTitulo('Documento generado');
  const { condominioActivo } = useSesion();
  const qc = useQueryClient();
  const rol = condominioActivo?.rol;
  const doc = useQuery({ queryKey: ['generacion', 'doc', id], queryFn: () => generacionApi.documento(id) });
  const d = doc.data;
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [asunto, setAsunto] = useState<string | null>(null);
  const [contenido, setContenido] = useState<string | null>(null);
  const [motivo, setMotivo] = useState<{ tipo: 'devolver' | 'anular'; texto: string } | null>(null);
  const [correo, setCorreo] = useState(false);
  const [comparar, setComparar] = useState<number | null>(null);
  const alErrar = (e: unknown) => { setAviso(''); setError(mensajeError(e)); };
  const refrescar = () => Promise.all([qc.invalidateQueries({ queryKey: ['generacion', 'doc', id] }), qc.invalidateQueries({ queryKey: ['generacion', 'docs'] })]);
  const puede = (accion: string) => !!d && !!rol && (permisosPorDefecto(rol, AREA_TIPO_DOCUMENTO[d.tipo]) as readonly string[]).includes(accion);
  const ejecutar = useMutation({
    mutationFn: async (f: () => Promise<unknown>) => { await f(); },
    onSuccess: async () => { setError(''); setAsunto(null); setContenido(null); setMotivo(null); await refrescar(); },
    onError: alErrar,
  });
  if (!d) return <main className="container-fluid px-3 py-4">{doc.isError ? <Alert variant="danger">Documento no encontrado.</Alert> : 'Cargando…'}</main>;

  const editable = d.estado === 'BORRADOR' && puede('editar');
  const asuntoActual = asunto ?? d.asunto;
  const contenidoActual = contenido ?? d.contenido;
  const cambiado = asuntoActual !== d.asunto || contenidoActual !== d.contenido;
  const descargar = async (formato: 'pdf' | 'word') => {
    try { guardar(await generacionApi.exportar(id, formato), `${d.codigo}.${formato === 'pdf' ? 'pdf' : 'docx'}`); await refrescar(); } catch (e) { alErrar(e); }
  };
  const anterior = comparar !== null ? d.versiones.find((v) => v.numero === comparar) : undefined;
  const actual = d.versiones.find((v) => v.numero === d.version);
  const diff = anterior && actual ? diferenciaLineas(`${anterior.asunto}\n${anterior.contenido}`, `${actual.asunto}\n${actual.contenido}`) : [];

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo={`${d.codigo} · ${d.titulo}`}
        descripcion={`${d.tipoEtiqueta} · versión ${d.version} · elaborado por ${d.creadoPor ?? '—'}`}
        acciones={<Link to="/generacion" className="btn btn-outline-secondary">Volver</Link>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}
      <div className="mb-3 d-flex flex-wrap gap-2 align-items-center">
        <Badge bg={VARIANTE_ESTADO_DOC[d.estado]}>{ETIQUETA_ESTADO_DOC[d.estado]}</Badge>
        {d.estado !== 'APROBADO' && d.estado !== 'ANULADO' && <Badge bg="warning" text="dark">Borrador generado: requiere revisión humana</Badge>}
        {d.firmado && <Badge bg="success">Firmado</Badge>}
        {d.pendientes.length > 0 && <Badge bg="danger">{d.pendientes.length} dato(s) pendiente(s) de verificar</Badge>}
      </div>
      {d.pendientes.length > 0 && (
        <Alert variant="warning">
          <strong>Datos pendientes de verificación:</strong> {d.pendientes.join('; ')}. Complete o corrija el texto en las marcas «[PENDIENTE: …]» antes de aprobar.
        </Alert>
      )}
      {d.motivoDecision && <Alert variant="secondary">Último motivo: {d.motivoDecision}</Alert>}

      <Card className="mb-3"><Card.Body>
        <Form onSubmit={(e: FormEvent) => e.preventDefault()} aria-label="Contenido del documento">
          <Form.Label htmlFor="d-asunto">Asunto</Form.Label>
          <Form.Control id="d-asunto" value={asuntoActual} readOnly={!editable} onChange={(e) => setAsunto(e.target.value)} />
          <div id="d-contenido-rotulo" className="form-label mt-2">Contenido</div>
          <Editor id="d-contenido" rotulo="d-contenido-rotulo" valor={contenidoActual} soloLectura={!editable} alCambiar={setContenido} />
          {editable && <Button className="mt-2" disabled={!cambiado || ejecutar.isPending} onClick={() => ejecutar.mutate(() => generacionApi.editar(id, { asunto: asuntoActual, contenido: contenidoActual }))}>Guardar cambios (nueva versión)</Button>}
        </Form>
      </Card.Body></Card>

      <div className="d-flex flex-wrap gap-2 mb-4">
        {d.estado === 'BORRADOR' && puede('crear') && <Button disabled={cambiado} onClick={() => ejecutar.mutate(() => generacionApi.enviarRevision(id))}>Enviar a revisión</Button>}
        {d.estado === 'EN_REVISION' && puede('aprobar') && <Button variant="success" disabled={d.pendientes.length > 0} onClick={() => ejecutar.mutate(async () => { await generacionApi.aprobar(id, true); setAviso('Documento aprobado.'); })}>Aprobar</Button>}
        {d.estado === 'EN_REVISION' && puede('aprobar') && <Button variant="outline-secondary" onClick={() => setMotivo({ tipo: 'devolver', texto: '' })}>Devolver</Button>}
        {d.estado !== 'ANULADO' && puede('aprobar') && <Button variant="outline-danger" onClick={() => setMotivo({ tipo: 'anular', texto: '' })}>Anular</Button>}
        {d.estado === 'APROBADO' && puede('exportar') && <>
          <Button variant="outline-primary" onClick={() => void descargar('pdf')}>Descargar PDF</Button>
          <Button variant="outline-primary" onClick={() => void descargar('word')}>Descargar Word</Button>
        </>}
        {d.estado === 'APROBADO' && puede('exportar') && <Button variant="outline-primary" onClick={() => setCorreo(true)}>Enviar por correo</Button>}
      </div>

      <h2 className="h5">Versiones</h2>
      <Table responsive size="sm" aria-label="Versiones">
        <thead><tr><th>Versión</th><th>Origen</th><th>Autor</th><th>Fecha</th><th /></tr></thead>
        <tbody>{d.versiones.map((v) => (
          <tr key={v.numero}><td>{v.numero}{v.numero === d.versionAprobada ? ' (aprobada)' : ''}</td><td>{v.origen === 'GENERADA' ? 'Generada' : 'Edición'}</td><td>{v.autor ?? '—'}</td><td>{fecha(v.creadoEn)}</td>
            <td>{v.numero !== d.version && <Button size="sm" variant="link" onClick={() => setComparar(comparar === v.numero ? null : v.numero)}>{comparar === v.numero ? 'Ocultar diferencias' : 'Comparar con la actual'}</Button>}</td></tr>
        ))}</tbody>
      </Table>
      {comparar !== null && (
        <Card className="mb-3"><Card.Body>
          <pre className="mb-0" style={{ whiteSpace: 'pre-wrap' }} aria-label="Diferencias">{diff.map((l, i) => (
            <div key={i} className={l.tipo === 'agregada' ? 'text-success' : l.tipo === 'eliminada' ? 'text-danger' : ''}>{l.tipo === 'agregada' ? '+ ' : l.tipo === 'eliminada' ? '− ' : '  '}{l.texto}</div>
          ))}</pre>
        </Card.Body></Card>
      )}

      <h2 className="h5 mt-3">Historial</h2>
      <Table responsive size="sm" aria-label="Historial">
        <thead><tr><th>Acción</th><th>Persona</th><th>Fecha</th><th>Motivo</th></tr></thead>
        <tbody>{d.eventos.map((e) => <tr key={e.id}><td>{ETIQUETA_ACCION_DOC[e.accion] ?? e.accion}</td><td>{e.actor ?? '—'}</td><td>{fecha(e.creadoEn)}</td><td>{e.motivo ?? ''}</td></tr>)}</tbody>
      </Table>
      {d.exportaciones.length > 0 && <>
        <h2 className="h5 mt-3">Descargas</h2>
        <Table responsive size="sm" aria-label="Descargas"><thead><tr><th>Formato</th><th>Versión</th><th>Huella SHA-256</th><th>Persona</th><th>Fecha</th></tr></thead>
          <tbody>{d.exportaciones.map((x) => <tr key={x.id}><td>{x.formato}</td><td>{x.version}</td><td><code>{x.sha256.slice(0, 16)}…</code></td><td>{x.usuario ?? '—'}</td><td>{fecha(x.creadoEn)}</td></tr>)}</tbody></Table>
      </>}
      {d.envios.length > 0 && <>
        <h2 className="h5 mt-3">Envíos por correo</h2>
        <Table responsive size="sm" aria-label="Envíos"><thead><tr><th>Destinatario</th><th>Versión</th><th>Estado</th><th>Fecha</th></tr></thead>
          <tbody>{d.envios.map((x) => <tr key={x.id}><td>{x.destinatario}</td><td>{x.version}</td><td>{x.estado === 'ENVIADO' ? 'Enviado' : x.estado === 'FALLIDO' ? `Fallido${x.error ? `: ${x.error}` : ''}` : 'Pendiente'}</td><td>{x.enviadoEn ? fecha(x.enviadoEn) : '—'}</td></tr>)}</tbody></Table>
      </>}

      <DialogoConfirmacion abierto={!!motivo} titulo={motivo?.tipo === 'devolver' ? 'Devolver a borrador' : 'Anular documento'} textoConfirmar={motivo?.tipo === 'devolver' ? 'Devolver' : 'Anular'} peligro={motivo?.tipo === 'anular'} cargando={ejecutar.isPending}
        onCerrar={() => setMotivo(null)}
        onConfirmar={() => { if (!motivo || motivo.texto.trim().length < 3) return setError('Indique el motivo.'); const m = motivo; ejecutar.mutate(() => (m.tipo === 'devolver' ? generacionApi.devolver(id, m.texto.trim()) : generacionApi.anular(id, m.texto.trim()))); }}>
        <Form.Label htmlFor="d-motivo">Motivo</Form.Label>
        <Form.Control id="d-motivo" as="textarea" rows={3} value={motivo?.texto ?? ''} onChange={(e) => setMotivo(motivo && { ...motivo, texto: e.target.value })} />
      </DialogoConfirmacion>
      {correo && <EnvioCorreo documentoId={id} onCerrar={() => setCorreo(false)} onListo={async (m) => { setCorreo(false); setAviso(m); await refrescar(); }} onError={alErrar} />}
    </main>
  );
}

function EnvioCorreo({ documentoId, onCerrar, onListo, onError }: { documentoId: string; onCerrar: () => void; onListo: (m: string) => Promise<void>; onError: (e: unknown) => void }) {
  const propietarios = useQuery({ queryKey: ['generacion', 'ctx', 'propietarios'], queryFn: () => propietariosApi.listarPropietarios('', 'todos') });
  const [todos, setTodos] = useState(false);
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [otros, setOtros] = useState('');
  const [mensaje, setMensaje] = useState('');
  const correos = otros.split(/[\s,;]+/).filter(Boolean);
  const enviar = useMutation({
    mutationFn: () => generacionApi.enviarCorreo(documentoId, { propietarioIds: elegidos, correos, todosPropietarios: todos, ...(mensaje.trim() ? { mensaje: mensaje.trim() } : {}) }),
    onSuccess: (r) => onListo(`Enviados: ${r.enviados}. Fallidos: ${r.fallidos}. Ya enviados antes: ${r.yaEnviados}.${r.sinCorreo.length ? ` Sin correo: ${r.sinCorreo.join(', ')}.` : ''}`),
    onError,
  });
  const alternar = (pid: string) => setElegidos((x) => (x.includes(pid) ? x.filter((i) => i !== pid) : [...x, pid]));
  return (
    <DialogoConfirmacion abierto titulo="Enviar por correo" textoConfirmar="Enviar" cargando={enviar.isPending} onCerrar={onCerrar} onConfirmar={() => enviar.mutate()}>
      <p>Se adjunta el PDF aprobado. Cada destinatario recibe el documento una sola vez por versión.</p>
      <Form.Check id="e-todos" type="checkbox" label="Todos los propietarios activos" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
      {!todos && (
        <div className="border rounded p-2 my-2" style={{ maxHeight: 180, overflow: 'auto' }} role="group" aria-label="Propietarios">
          {(propietarios.data ?? []).map((p) => <Form.Check key={p.id} id={`e-${p.id}`} type="checkbox" label={p.nombre} checked={elegidos.includes(p.id)} onChange={() => alternar(p.id)} />)}
        </div>
      )}
      <Form.Label htmlFor="e-otros" className="mt-2">Otros correos (separados por coma)</Form.Label>
      <Form.Control id="e-otros" value={otros} onChange={(e) => setOtros(e.target.value)} />
      <Form.Label htmlFor="e-msg" className="mt-2">Mensaje (opcional)</Form.Label>
      <Form.Control id="e-msg" as="textarea" rows={2} value={mensaje} onChange={(e) => setMensaje(e.target.value)} />
    </DialogoConfirmacion>
  );
}
