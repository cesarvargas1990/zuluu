import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import Alert from 'react-bootstrap/Alert';
import Button from 'react-bootstrap/Button';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import ProgressBar from 'react-bootstrap/ProgressBar';
import Row from 'react-bootstrap/Row';
import Table from 'react-bootstrap/Table';
import { Link, useParams } from 'react-router';
import { Combo } from '@/componentes/Combo';
import { documentosApi } from '@/api/documentos';
import { tareasApi } from '@/api/tareas';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { datosDeFormulario, mensajeError } from './juridicoEtiquetas';
import { ETIQUETA_ALERTA_TAREA, ETIQUETA_EVENTO_TAREA, ETIQUETA_ORIGEN_TAREA, ETIQUETA_PRIORIDAD_TAREA } from './tareasEtiquetas';
import { EstadoTareaBadge, SemaforoTarea } from './tareasUi';

type Motivo = 'reasignar' | 'reprogramar' | 'reabrir' | 'cancelar' | 'bloquear';

export function TareaDetalle() {
  const { tareaId = '' } = useParams();
  useTitulo('Tarea');
  const { condominioActivo } = useSesion();
  const queryClient = useQueryClient();
  const clave = ['tareas', condominioActivo?.condominioId] as const;
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [motivo, setMotivo] = useState<Motivo | null>(null);

  const q = useQuery({ queryKey: [...clave, 'detalle', tareaId], queryFn: () => tareasApi.detalle(tareaId) });
  const catalogos = useQuery({ queryKey: [...clave, 'catalogos'], queryFn: documentosApi.catalogos, enabled: motivo === 'reasignar' });
  const mutacion = useMutation({
    mutationFn: async (x: { fn: () => Promise<unknown>; ok: string }) => { await x.fn(); return x.ok; },
    onSuccess: async (ok) => { setError(''); setAviso(ok); setMotivo(null); await queryClient.invalidateQueries({ queryKey: clave }); },
    onError: (e) => { setAviso(''); setError(mensajeError(e)); },
  });
  const t = q.data;
  if (q.isError) return <main className="container-fluid px-3 py-4"><Alert variant="danger">{mensajeError(q.error)}</Alert></main>;
  if (!t) return <main className="container-fluid px-3 py-4" aria-busy="true">Cargando tarea…</main>;
  const cerrada = t.estado === 'FINALIZADA' || t.estado === 'CANCELADA';
  const ejecutar = (fn: () => Promise<unknown>, ok: string) => mutacion.mutate({ fn, ok });

  const confirmar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = datosDeFormulario(e.currentTarget);
    const m = String(d.motivo ?? '');
    if (motivo === 'reasignar') ejecutar(() => tareasApi.reasignar(t.id, { responsableId: d.responsableId, motivo: m }), 'Tarea reasignada');
    else if (motivo === 'reprogramar') ejecutar(() => tareasApi.reprogramar(t.id, { vencimiento: d.vencimiento, motivo: m }), 'Tarea reprogramada');
    else if (motivo === 'reabrir') ejecutar(() => tareasApi.reabrir(t.id, m), 'Tarea reabierta');
    else if (motivo === 'cancelar') ejecutar(() => tareasApi.cancelar(t.id, m), 'Tarea cancelada');
    else if (motivo === 'bloquear') ejecutar(() => tareasApi.estado(t.id, { estado: 'BLOQUEADA', motivo: m }), 'Tarea bloqueada');
  };

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo={`${t.codigo} · ${t.titulo}`}
        descripcion={`${ETIQUETA_ORIGEN_TAREA[t.origen] ?? t.origen}${t.referencia ? ` · ${t.referencia}` : ''} · prioridad ${ETIQUETA_PRIORIDAD_TAREA[t.prioridad]}`}
        acciones={<><EstadoTareaBadge estado={t.estado} /><SemaforoTarea valor={t.semaforo} /><Link to="/tareas" className="btn btn-outline-secondary">Volver a tareas</Link></>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}
      {t.descripcion && <p>{t.descripcion}</p>}

      <Row className="g-3 mb-4">
        <Col sm={6} xl={3}><KpiCard etiqueta="Responsable" valor={t.responsable ?? '—'} icono="bi-person" detalle={t.supervisor ? `Supervisa ${t.supervisor}` : 'Sin supervisor'} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Fecha límite" valor={t.vencimiento} icono="bi-calendar-event" detalle={t.reprogramada ? `Original ${t.vencimientoOriginal}` : undefined} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Avance" valor={`${t.avance} %`} icono="bi-bar-chart" /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Evidencias" valor={t.evidencias} icono="bi-paperclip" detalle={t.requiereEvidencia ? 'Obligatoria para cerrar' : 'Opcional'} /></Col>
      </Row>

      <Card className="mb-4"><Card.Body>
        <h2 className="h5">Seguimiento</h2>
        <ProgressBar now={t.avance} label={`${t.avance} %`} visuallyHidden={false} aria-label={`Avance ${t.avance} %`} className="mb-3" />
        {t.puede.actualizar && (
          <Form className="row g-2 mb-3" aria-label="Registrar avance" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); ejecutar(() => tareasApi.avance(t.id, { avance: Number(f.get('avance')), comentario: String(f.get('comentario') ?? '') || undefined }), 'Avance registrado'); }}>
            <Col md={2}><Form.Control aria-label="Porcentaje de avance" name="avance" type="number" min={0} max={100} required defaultValue={t.avance} /></Col>
            <Col md={6}><Form.Control aria-label="Comentario del avance" name="comentario" maxLength={1000} placeholder="Comentario (opcional)" /></Col>
            <Col md={4}><Button type="submit" disabled={mutacion.isPending}>Registrar avance</Button></Col>
          </Form>
        )}
        <div className="d-flex flex-wrap gap-2">
          <Link to={`/documentos?expediente=${t.expedienteDigitalId}`} className="btn btn-outline-primary">Evidencias ({t.evidencias})</Link>
          {t.puede.actualizar && t.estado !== 'BLOQUEADA' && <Button variant="outline-warning" onClick={() => setMotivo('bloquear')}>Bloquear</Button>}
          {t.puede.actualizar && t.estado === 'BLOQUEADA' && <Button variant="outline-primary" onClick={() => ejecutar(() => tareasApi.estado(t.id, { estado: 'EN_CURSO' }), 'Tarea en curso')}>Reanudar</Button>}
          {t.puede.actualizar && t.requiereValidacion && t.estado !== 'EN_REVISION' && <Button variant="outline-info" onClick={() => ejecutar(() => tareasApi.revision(t.id), 'Tarea enviada a revisión')}>Enviar a revisión</Button>}
          {!cerrada && t.puede.cerrar && <Button variant="success" onClick={() => ejecutar(() => tareasApi.cerrar(t.id), 'Tarea finalizada')}>Finalizar tarea</Button>}
          {t.puede.reasignar && <Button variant="outline-secondary" onClick={() => setMotivo('reasignar')}>Reasignar</Button>}
          {t.puede.reasignar && <Button variant="outline-secondary" onClick={() => setMotivo('reprogramar')}>Reprogramar</Button>}
          {t.puede.reabrir && <Button variant="outline-secondary" onClick={() => setMotivo('reabrir')}>Reabrir</Button>}
          {t.puede.reasignar && <Button variant="outline-danger" onClick={() => setMotivo('cancelar')}>Cancelar tarea</Button>}
        </div>
        {motivo && (
          <Form className="row g-2 mt-2" aria-label="Indicar motivo del cambio" onSubmit={confirmar}>
            {motivo === 'reasignar' && <Col md={3}><Combo aria-label="Nuevo responsable" name="responsableId" required defaultValue=""><option value="" disabled>Nuevo responsable</option>{catalogos.data?.responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</Combo></Col>}
            {motivo === 'reprogramar' && <Col md={3}><Form.Control aria-label="Nueva fecha límite" name="vencimiento" type="date" required /></Col>}
            <Col md={6}><Form.Control aria-label="Motivo del cambio" name="motivo" required minLength={3} maxLength={1000} placeholder="Indique motivo del cambio" /></Col>
            <Col md={3}><Button type="submit" disabled={mutacion.isPending}>Confirmar</Button> <Button variant="link" onClick={() => setMotivo(null)}>Cancelar</Button></Col>
          </Form>
        )}
        <Form className="row g-2 mt-3" aria-label="Agregar comentario" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; const texto = String(new FormData(f).get('texto') ?? ''); ejecutar(() => tareasApi.comentar(t.id, texto), 'Comentario registrado'); f.reset(); }}>
          <Col md={9}><Form.Control aria-label="Comentario" name="texto" required maxLength={2000} placeholder="Escribir un comentario…" /></Col>
          <Col md={3}><Button type="submit" variant="outline-primary">Comentar</Button></Col>
        </Form>
      </Card.Body></Card>

      <Row className="g-4">
        <Col lg={7}>
          <h2 className="h5">Historial</h2>
          <Table size="sm" responsive><thead><tr><th>Fecha</th><th>Acción</th><th>Quién</th><th>Detalle</th></tr></thead><tbody>
            {t.eventos.map((e) => (
              <tr key={e.id}><td>{e.fecha.slice(0, 10)}</td><td>{ETIQUETA_EVENTO_TAREA[e.accion] ?? e.accion}</td><td>{e.actor ?? '—'}</td>
                <td>{e.motivo}{e.anterior && e.nuevo && <div className="small text-body-secondary">{JSON.stringify(e.anterior)} → {JSON.stringify(e.nuevo)}</div>}</td></tr>
            ))}
          </tbody></Table>
        </Col>
        <Col lg={5}>
          <h2 className="h5">Alertas</h2>
          {t.alertas.length === 0 ? <p className="text-body-secondary">Sin alertas emitidas.</p> : (
            <Table size="sm"><thead><tr><th>Tipo</th><th>Destinatario</th><th>Estado</th></tr></thead><tbody>
              {t.alertas.map((a) => <tr key={a.id}><td>{ETIQUETA_ALERTA_TAREA[a.tipo] ?? a.tipo}</td><td>{a.destinatario ?? '—'}</td><td>{a.estado === 'ENVIADA' ? 'Enviada' : a.estado === 'FALLIDA' ? `Fallida (${a.intentos})` : 'Pendiente'}</td></tr>)}
            </tbody></Table>
          )}
        </Col>
      </Row>
    </main>
  );
}
