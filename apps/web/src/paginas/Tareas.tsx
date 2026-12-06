import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CATEGORIAS_TAREA, ESTADOS_TAREA, FRECUENCIAS_SERIE, ORIGENES_TAREA, permisosPorDefecto, PRIORIDADES_TAREA } from '@zulu/shared';
import { useState } from 'react';
import Alert from 'react-bootstrap/Alert';
import Badge from 'react-bootstrap/Badge';
import Button from 'react-bootstrap/Button';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import ProgressBar from 'react-bootstrap/ProgressBar';
import Row from 'react-bootstrap/Row';
import Tab from 'react-bootstrap/Tab';
import Table from 'react-bootstrap/Table';
import Tabs from 'react-bootstrap/Tabs';
import { Link, useNavigate } from 'react-router';
import { documentosApi } from '@/api/documentos';
import { tareasApi, type FiltrosTareas } from '@/api/tareas';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { datosDeFormulario, guardarArchivo, mensajeError } from './juridicoEtiquetas';
import {
  ETIQUETA_ALERTA_TAREA, ETIQUETA_CATEGORIA_TAREA, ETIQUETA_ESTADO_TAREA, ETIQUETA_FRECUENCIA_SERIE, ETIQUETA_ORIGEN_TAREA, ETIQUETA_PRIORIDAD_TAREA,
} from './tareasEtiquetas';
import { EstadoTareaBadge, SemaforoTarea } from './tareasUi';

const hoyIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function Tareas() {
  useTitulo('Tareas y alertas');
  const { condominioActivo } = useSesion();
  const navegar = useNavigate();
  const queryClient = useQueryClient();
  const clave = ['tareas', condominioActivo?.condominioId] as const;
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '01') : [];
  const [filtros, setFiltros] = useState<FiltrosTareas>({});
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [nueva, setNueva] = useState(false);
  const desde = hoyIso();
  const hasta = sumarDias(desde, 30);

  const tablero = useQuery({ queryKey: [...clave, 'tablero'], queryFn: tareasApi.tablero });
  const lista = useQuery({ queryKey: [...clave, 'lista', filtros], queryFn: () => tareasApi.listar(filtros) });
  const calendario = useQuery({ queryKey: [...clave, 'calendario', desde], queryFn: () => tareasApi.calendario(desde, hasta) });
  const alertas = useQuery({ queryKey: [...clave, 'alertas'], queryFn: tareasApi.alertas });
  const series = useQuery({ queryKey: [...clave, 'series'], queryFn: tareasApi.series, enabled: perms.includes('leer') });
  const catalogos = useQuery({ queryKey: [...clave, 'catalogos'], queryFn: documentosApi.catalogos, enabled: nueva || perms.includes('crear') });
  const mutacion = useMutation({
    mutationFn: async (x: { fn: () => Promise<unknown>; ok?: string }) => { await x.fn(); return x.ok; },
    onSuccess: async (ok) => { setError(''); if (ok) setAviso(ok); await queryClient.invalidateQueries({ queryKey: clave }); },
    onError: (e) => setError(mensajeError(e)),
  });

  const t = tablero.data;
  const alta = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const dto = { ...datosDeFormulario(e.currentTarget), requiereEvidencia: f.get('requiereEvidencia') === 'on', requiereValidacion: f.get('requiereValidacion') === 'on' };
    tareasApi.crear(dto).then(async (r) => { await queryClient.invalidateQueries({ queryKey: clave }); navegar(`/tareas/${r.id}`); }).catch((err: unknown) => setError(mensajeError(err)));
  };
  const altaSerie = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = e.currentTarget;
    const d = datosDeFormulario(f);
    mutacion.mutate({ fn: () => tareasApi.crearSerie(d), ok: 'Serie registrada' });
    f.reset();
  };
  const guardarConfig = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    mutacion.mutate({ fn: () => tareasApi.actualizarConfig({
      umbralSemaforo: Number(f.get('umbralSemaforo')), diasEscalamiento: Number(f.get('diasEscalamiento')),
      requiereValidacion: f.get('requiereValidacion') === 'on', requiereEvidencia: f.get('requiereEvidencia') === 'on',
    }), ok: 'Configuración guardada' });
  };
  const exportar = async () => { try { guardarArchivo(await tareasApi.excel(filtros), 'tareas.xlsx'); } catch (err) { setError(mensajeError(err)); } };
  const procesar = async () => {
    try { const r = await tareasApi.procesarAlertas(); setAviso(`Alertas procesadas: ${r.enviadas} enviadas, ${r.fallidas} fallidas, ${r.sinDestino} sin destinatario.`); await queryClient.invalidateQueries({ queryKey: clave }); } catch (err) { setError(mensajeError(err)); }
  };
  const responsables = catalogos.data?.responsables ?? [];

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo="Tareas y alertas"
        descripcion="Compromisos con responsable, fecha límite y semáforo; alertas, seguimiento y evidencias."
        acciones={<>
          <Button variant="outline-primary" onClick={() => void exportar()} disabled={!perms.includes('exportar')}><i className="bi bi-file-earmark-excel me-2" aria-hidden="true" />Exportar</Button>
          <Button onClick={() => setNueva(!nueva)} disabled={!perms.includes('crear')}><i className="bi bi-plus-circle me-2" aria-hidden="true" />Nueva tarea</Button>
        </>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}

      <Row className="g-3 mb-4">
        <Col sm={6} xl={3}><KpiCard etiqueta="Vencidas" valor={t?.semaforos.ROJO ?? '—'} icono="bi-exclamation-octagon" detalle="Fecha límite superada" /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Por vencer" valor={t?.semaforos.AMARILLO ?? '—'} icono="bi-exclamation-triangle" detalle={t ? `Hasta ${t.config.umbralSemaforo} días` : undefined} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Mis tareas abiertas" valor={t?.mias ?? '—'} icono="bi-person-check" detalle={t ? `${t.total} en total` : undefined} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Cierre oportuno" valor={t?.cierreOportuno == null ? '—' : `${t.cierreOportuno} %`} icono="bi-graph-up" detalle={t ? `${t.finalizadas} finalizada(s)` : undefined} /></Col>
      </Row>

      {nueva && (
        <Card className="mb-4"><Card.Body>
          <h2 className="h5">Nueva tarea</h2>
          <Form onSubmit={alta} aria-label="Nueva tarea"><Row className="g-3">
            <Col md={8}><Form.Label htmlFor="t-titulo">Título</Form.Label><Form.Control id="t-titulo" name="titulo" required minLength={3} maxLength={240} /></Col>
            <Col md={4}><Form.Label htmlFor="t-resp">Responsable</Form.Label><Form.Select id="t-resp" name="responsableId" required defaultValue=""><option value="" disabled>Seleccione</option>{responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</Form.Select></Col>
            <Col md={12}><Form.Label htmlFor="t-desc">Descripción</Form.Label><Form.Control id="t-desc" name="descripcion" as="textarea" rows={2} maxLength={4000} /></Col>
            <Col md={3}><Form.Label htmlFor="t-cat">Categoría</Form.Label><Form.Select id="t-cat" name="categoria" required defaultValue="ADMINISTRATIVA">{CATEGORIAS_TAREA.map((x) => <option key={x} value={x}>{ETIQUETA_CATEGORIA_TAREA[x]}</option>)}</Form.Select></Col>
            <Col md={3}><Form.Label htmlFor="t-pri">Prioridad</Form.Label><Form.Select id="t-pri" name="prioridad" required defaultValue="MEDIA">{PRIORIDADES_TAREA.map((x) => <option key={x} value={x}>{ETIQUETA_PRIORIDAD_TAREA[x]}</option>)}</Form.Select></Col>
            <Col md={3}><Form.Label htmlFor="t-sup">Supervisor</Form.Label><Form.Select id="t-sup" name="supervisorId" defaultValue=""><option value="">Sin supervisor</option>{responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</Form.Select></Col>
            <Col md={3}><Form.Label htmlFor="t-venc">Fecha límite</Form.Label><Form.Control id="t-venc" name="vencimiento" type="date" required /></Col>
            <Col md={3}><Form.Label htmlFor="t-ini">Inicio</Form.Label><Form.Control id="t-ini" name="inicio" type="date" /></Col>
            <Col md={9} className="d-flex gap-4 align-items-end"><Form.Check name="requiereEvidencia" label="Exige evidencia para cerrar" /><Form.Check name="requiereValidacion" label="Exige validación del supervisor" /></Col>
            <Col md={12}><Button type="submit">Asignar tarea</Button> <Button variant="link" onClick={() => setNueva(false)}>Cancelar</Button></Col>
          </Row></Form>
        </Card.Body></Card>
      )}

      <Tabs defaultActiveKey="bandeja" className="mb-3">
        <Tab eventKey="bandeja" title="Bandeja de tareas">
          <Form className="row g-2 mb-3" role="search" aria-label="Filtrar tareas" onSubmit={(e) => e.preventDefault()}>
            <Col md={4}><Form.Control aria-label="Buscar tarea" placeholder="Buscar por código o título…" value={filtros.buscar ?? ''} onChange={(e) => setFiltros({ ...filtros, buscar: e.target.value })} /></Col>
            <Col md={2}><Form.Select aria-label="Filtrar por estado" value={filtros.estado ?? ''} onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })}><option value="">Todos los estados</option>{ESTADOS_TAREA.map((x) => <option key={x} value={x}>{ETIQUETA_ESTADO_TAREA[x]}</option>)}</Form.Select></Col>
            <Col md={2}><Form.Select aria-label="Filtrar por origen" value={filtros.origen ?? ''} onChange={(e) => setFiltros({ ...filtros, origen: e.target.value })}><option value="">Todos los orígenes</option>{ORIGENES_TAREA.map((x) => <option key={x} value={x}>{ETIQUETA_ORIGEN_TAREA[x]}</option>)}</Form.Select></Col>
            <Col md={2}><Form.Control aria-label="Vence desde" type="date" value={filtros.desde ?? ''} onChange={(e) => setFiltros({ ...filtros, desde: e.target.value })} /></Col>
            <Col md={2}><Form.Control aria-label="Vence hasta" type="date" value={filtros.hasta ?? ''} onChange={(e) => setFiltros({ ...filtros, hasta: e.target.value })} /></Col>
          </Form>
          {lista.isError && <Alert variant="danger">{mensajeError(lista.error)}</Alert>}
          {lista.data && !lista.data.length ? <EstadoVacio icono="bi-check2-square" titulo="Sin tareas">No hay tareas para los filtros elegidos.</EstadoVacio> : (
            <Table responsive hover className="align-middle"><thead><tr><th>Código</th><th>Tarea</th><th>Responsable</th><th>Vence</th><th>Avance</th><th>Estado</th><th>Semáforo</th></tr></thead><tbody>
              {lista.data?.map((x) => (
                <tr key={x.id}>
                  <td><Link to={`/tareas/${x.id}`}>{x.codigo}</Link></td>
                  <td>{x.titulo}<div className="small text-body-secondary">{ETIQUETA_ORIGEN_TAREA[x.origen] ?? x.origen} · {ETIQUETA_PRIORIDAD_TAREA[x.prioridad]}</div></td>
                  <td>{x.responsable ?? '—'}</td>
                  <td>{x.vencimiento}{x.reprogramada && <div className="small text-body-secondary">Original {x.vencimientoOriginal}</div>}</td>
                  <td style={{ minWidth: 110 }}><ProgressBar now={x.avance} label={`${x.avance} %`} visuallyHidden={false} aria-label={`Avance ${x.avance} %`} /></td>
                  <td><EstadoTareaBadge estado={x.estado} /></td>
                  <td><SemaforoTarea valor={x.semaforo} /></td>
                </tr>
              ))}
            </tbody></Table>
          )}
        </Tab>

        <Tab eventKey="calendario" title="Calendario">
          <p className="text-body-secondary">Vencimientos de los próximos 30 días.</p>
          {calendario.data && !calendario.data.dias.length ? <EstadoVacio icono="bi-calendar-check" titulo="Sin vencimientos">No hay tareas con fecha límite en los próximos 30 días.</EstadoVacio> : (
            calendario.data?.dias.map((d) => (
              <Card key={d.fecha} className="mb-2"><Card.Body className="py-2">
                <strong>{d.fecha}</strong>
                <ul className="list-unstyled mb-0 mt-1">{d.tareas.map((x) => <li key={x.id} className="d-flex gap-2 align-items-center"><SemaforoTarea valor={x.semaforo} /><Link to={`/tareas/${x.id}`}>{x.codigo}</Link><span>{x.titulo}</span><span className="text-body-secondary small">{x.responsable}</span></li>)}</ul>
              </Card.Body></Card>
            ))
          )}
        </Tab>

        <Tab eventKey="alertas" title="Centro de alertas">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <p className="mb-0 text-body-secondary">Asignación, próximas a vencer, vencimiento, vencidas y escalamiento. Sin duplicados por tarea, tipo y destinatario.</p>
            <Button variant="outline-primary" size="sm" onClick={() => void procesar()} disabled={!perms.includes('aprobar')}>Procesar alertas</Button>
          </div>
          {alertas.data && !alertas.data.length ? <EstadoVacio icono="bi-bell" titulo="Sin alertas">Las alertas aparecen al asignar o al acercarse el vencimiento.</EstadoVacio> : (
            <Table responsive className="align-middle"><thead><tr><th>Tipo</th><th>Tarea</th><th>Destinatario</th><th>Vence</th><th>Envío</th></tr></thead><tbody>
              {alertas.data?.map((a) => (
                <tr key={a.id}><td>{ETIQUETA_ALERTA_TAREA[a.tipo] ?? a.tipo}</td><td><Link to={`/tareas/${a.tareaId}`}>{a.codigo}</Link> {a.titulo}</td><td>{a.destinatario ?? '—'}</td><td>{a.vencimiento}</td>
                  <td>{a.estado === 'ENVIADA' ? <Badge bg="success">Enviada</Badge> : a.estado === 'FALLIDA' ? <Badge bg="danger">Fallida ({a.intentos})</Badge> : <Badge bg="secondary">Pendiente</Badge>}</td></tr>
              ))}
            </tbody></Table>
          )}
        </Tab>

        {perms.includes('leer') && (
          <Tab eventKey="series" title="Recurrencias">
            {perms.includes('crear') && (
              <Card className="mb-3"><Card.Body>
                <h2 className="h5">Nueva serie recurrente</h2>
                <Form onSubmit={altaSerie} aria-label="Nueva serie"><Row className="g-2">
                  <Col md={4}><Form.Control aria-label="Título de la serie" name="titulo" required minLength={3} placeholder="Título" /></Col>
                  <Col md={2}><Form.Select aria-label="Frecuencia" name="frecuencia" required defaultValue="MENSUAL">{FRECUENCIAS_SERIE.map((x) => <option key={x} value={x}>{ETIQUETA_FRECUENCIA_SERIE[x]}</option>)}</Form.Select></Col>
                  <Col md={2}><Form.Control aria-label="Primera fecha" name="inicio" type="date" required /></Col>
                  <Col md={2}><Form.Select aria-label="Categoría de la serie" name="categoria" defaultValue="ADMINISTRATIVA">{CATEGORIAS_TAREA.map((x) => <option key={x} value={x}>{ETIQUETA_CATEGORIA_TAREA[x]}</option>)}</Form.Select></Col>
                  <Col md={2}><Form.Select aria-label="Prioridad de la serie" name="prioridad" defaultValue="MEDIA">{PRIORIDADES_TAREA.map((x) => <option key={x} value={x}>{ETIQUETA_PRIORIDAD_TAREA[x]}</option>)}</Form.Select></Col>
                  <Col md={4}><Form.Select aria-label="Responsable de la serie" name="responsableId" required defaultValue=""><option value="" disabled>Responsable</option>{responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</Form.Select></Col>
                  <Col md={2}><Button type="submit" disabled={mutacion.isPending}>Crear serie</Button></Col>
                </Row></Form>
              </Card.Body></Card>
            )}
            {series.data && !series.data.length ? <EstadoVacio icono="bi-arrow-repeat" titulo="Sin series">Las series generan una tarea independiente por ocurrencia.</EstadoVacio> : (
              <Table responsive className="align-middle"><thead><tr><th>Serie</th><th>Frecuencia</th><th>Inicio</th><th>Responsable</th><th>Instancias</th><th /></tr></thead><tbody>
                {series.data?.map((s) => (
                  <tr key={s.id}><td>{s.titulo}</td><td>{ETIQUETA_FRECUENCIA_SERIE[s.frecuencia]}</td><td>{s.inicio}</td><td>{s.responsable ?? '—'}</td><td>{s.instancias}</td>
                    <td>{perms.includes('crear') && <Button size="sm" variant="outline-primary" onClick={() => mutacion.mutate({ fn: async () => { const r = await tareasApi.generarSerie(s.id); setAviso(`Instancias nuevas: ${r.creadas}; ya existentes: ${r.existentes} (hasta ${r.hasta}).`); } })}>Generar 60 días</Button>}</td></tr>
                ))}
              </tbody></Table>
            )}
          </Tab>
        )}

        <Tab eventKey="config" title="Configuración">
          {t && (
            <Form key={`${t.config.umbralSemaforo}-${t.config.diasEscalamiento}`} onSubmit={guardarConfig} aria-label="Configuración de tareas" className="col-lg-6">
              <Form.Group className="mb-3"><Form.Label htmlFor="c-umbral">Días de anticipación del semáforo amarillo</Form.Label><Form.Control id="c-umbral" name="umbralSemaforo" type="number" min={0} max={30} defaultValue={t.config.umbralSemaforo} disabled={!perms.includes('aprobar')} /></Form.Group>
              <Form.Group className="mb-3"><Form.Label htmlFor="c-esc">Días de mora para escalar al supervisor</Form.Label><Form.Control id="c-esc" name="diasEscalamiento" type="number" min={1} max={30} defaultValue={t.config.diasEscalamiento} disabled={!perms.includes('aprobar')} /></Form.Group>
              <Form.Check className="mb-2" name="requiereValidacion" label="Las tareas nuevas exigen validación del supervisor" defaultChecked={t.config.requiereValidacion} disabled={!perms.includes('aprobar')} />
              <Form.Check className="mb-3" name="requiereEvidencia" label="Las tareas nuevas exigen evidencia para cerrar" defaultChecked={t.config.requiereEvidencia} disabled={!perms.includes('aprobar')} />
              <Button type="submit" disabled={!perms.includes('aprobar') || mutacion.isPending}>Guardar configuración</Button>
              <p className="small text-body-secondary mt-2">Valores propuestos por la especificación; ZULU debe validarlos.</p>
            </Form>
          )}
        </Tab>
      </Tabs>
    </main>
  );
}
