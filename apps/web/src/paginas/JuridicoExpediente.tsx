import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CATEGORIAS_DOCUMENTO_JURIDICO, ESTADOS_EXPEDIENTE_JURIDICO, PRIORIDADES_JURIDICAS, TIPOS_ACTUACION_MANUAL, evaluarTransicion, permisosPorDefecto } from '@zulu/shared';
import { useState } from 'react';
import Alert from 'react-bootstrap/Alert';
import Badge from 'react-bootstrap/Badge';
import Button from 'react-bootstrap/Button';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Row from 'react-bootstrap/Row';
import Tab from 'react-bootstrap/Tab';
import Table from 'react-bootstrap/Table';
import Tabs from 'react-bootstrap/Tabs';
import { Link, useParams } from 'react-router';
import { Combo } from '@/componentes/Combo';
import { documentosApi } from '@/api/documentos';
import { BotonVer } from '@/componentes/VisorArchivo';
import { juridicoApi, type DetalleJuridico, type ObligacionJuridica } from '@/api/juridico';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { datosDeFormulario, ETIQUETA_ACTUACION, ETIQUETA_ESTADO, ETIQUETA_OBLIGACION, ETIQUETA_PRIORIDAD, ETIQUETA_TIPO, guardarArchivo, mensajeError } from './juridicoEtiquetas';
import { EstadoExpediente, Vencimiento } from './juridicoUi';

type Ejecutar = (fn: () => Promise<unknown>) => void;

export function JuridicoExpediente() {
  const { expedienteId = '' } = useParams();
  const { condominioActivo } = useSesion();
  const queryClient = useQueryClient();
  const clave = ['juridico', condominioActivo?.condominioId] as const;
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '04') : [];
  const [error, setError] = useState('');
  const detalle = useQuery({ queryKey: [...clave, 'detalle', expedienteId], queryFn: () => juridicoApi.detalle(expedienteId), enabled: !!expedienteId });
  const mutacion = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => { setError(''); await queryClient.invalidateQueries({ queryKey: clave }); },
    onError: (e) => setError(mensajeError(e)),
  });
  const ejecutar: Ejecutar = (fn) => mutacion.mutate(fn);
  useTitulo(detalle.data ? `${detalle.data.expediente.codigo} · Jurídica` : 'Expediente jurídico');

  if (detalle.isError) {
    return <main className="container-fluid px-3 px-xl-4 py-4"><Alert variant="danger">{mensajeError(detalle.error)}</Alert><Link to="/juridico">Volver a gestión jurídica</Link></main>;
  }
  if (!detalle.data) return <main className="container-fluid px-3 px-xl-4 py-4"><p role="status">Cargando expediente…</p></main>;
  const d = detalle.data;
  const e = d.expediente;
  const cerrado = e.estado === 'CERRADO' || e.estado === 'ARCHIVADO';

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader titulo={`${e.codigo} · ${e.asunto}`} descripcion={<><EstadoExpediente estado={e.estado} /> <span className="ms-2">{ETIQUETA_TIPO[e.tipo]} · Prioridad {ETIQUETA_PRIORIDAD[e.prioridad] ?? e.prioridad}</span></>} acciones={<Link className="btn btn-outline-secondary" to="/juridico"><i className="bi bi-arrow-left me-2" aria-hidden="true" />Volver</Link>} />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}

      <Card className="mb-3"><Card.Body>
        <Row className="g-3 small">
          <Col md={3}><div className="text-body-secondary">Apertura</div>{e.fechaApertura}</Col>
          <Col md={3}><div className="text-body-secondary">Unidad</div>{e.unidad?.codigo ?? '—'}</Col>
          <Col md={3}><div className="text-body-secondary">Propietario</div>{e.propietario?.nombre ?? '—'}</Col>
          <Col md={3}><div className="text-body-secondary">Responsable</div>{e.responsable?.nombre ?? '—'}</Col>
          <Col md={3}><div className="text-body-secondary">Autoridad</div>{e.autoridad ?? '—'}</Col>
          <Col md={3}><div className="text-body-secondary">Radicado externo</div>{e.radicado ?? 'Pendiente'}</Col>
          <Col md={6}><div className="text-body-secondary">Cartera vinculada (solo referencia)</div>{d.cartera ? `${d.cartera.numeroVisible} · ${d.cartera.concepto} · ${d.cartera.periodo} · $${Number(d.cartera.valor).toLocaleString('es-CO')}` : 'Sin vínculo'}</Col>
          {e.descripcion && <Col md={12}><div className="text-body-secondary">Descripción</div>{e.descripcion}</Col>}
          {cerrado && e.resultadoCierre && <Col md={12}><div className="text-body-secondary">Cierre ({e.fechaCierre})</div>{e.resultadoCierre}</Col>}
        </Row>
      </Card.Body></Card>

      <Tabs defaultActiveKey="actuaciones" className="mb-3" mountOnEnter>
        <Tab eventKey="actuaciones" title={`Actuaciones (${d.actuaciones.length})`}><Actuaciones d={d} puedeCrear={perms.includes('crear')} ejecutar={ejecutar} cargando={mutacion.isPending} /></Tab>
        <Tab eventKey="compromisos" title={`Compromisos (${d.obligaciones.length})`}><Compromisos d={d} cerrado={cerrado} puedeCrear={perms.includes('crear')} puedeEditar={perms.includes('editar')} ejecutar={ejecutar} cargando={mutacion.isPending} /></Tab>
        <Tab eventKey="documentos" title="Documentos"><Documentos digitalId={e.expedienteDigitalId} puedeCrear={perms.includes('crear')} onError={setError} /></Tab>
        <Tab eventKey="gestion" title="Asignación y estado"><Gestion d={d} puedeEditar={perms.includes('editar')} puedeAprobar={perms.includes('aprobar')} ejecutar={ejecutar} cargando={mutacion.isPending} /></Tab>
      </Tabs>
    </main>
  );
}

function Actuaciones({ d, puedeCrear, ejecutar, cargando }: { d: DetalleJuridico; puedeCrear: boolean; ejecutar: Ejecutar; cargando: boolean }) {
  const alta = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const dto = datosDeFormulario(ev.currentTarget);
    ejecutar(() => juridicoApi.actuacion(d.expediente.id, dto));
    ev.currentTarget.reset();
  };
  return (
    <>
      {puedeCrear && (
        <Card className="mb-3"><Card.Body>
          <Form onSubmit={alta} aria-label="Registrar actuación"><Row className="g-2">
            <Col md={3}><Combo aria-label="Tipo de actuación" name="tipo" defaultValue="ACTUACION">{TIPOS_ACTUACION_MANUAL.map((t) => <option key={t} value={t}>{ETIQUETA_ACTUACION[t]}</option>)}</Combo></Col>
            <Col md={2}><Form.Control aria-label="Fecha de la actuación" type="date" name="fecha" required /></Col>
            <Col md={4}><Form.Control aria-label="Descripción de la actuación" name="descripcion" placeholder="Descripción" required minLength={2} /></Col>
            <Col md={3}><Form.Control aria-label="Radicado" name="radicado" placeholder="Radicado (opcional)" /></Col>
            <Col md={12}><Button type="submit" size="sm" disabled={cargando}>Registrar actuación</Button></Col>
          </Row></Form>
        </Card.Body></Card>
      )}
      {!d.actuaciones.length ? <EstadoVacio icono="bi-clock-history" titulo="Sin actuaciones">Registre demandas, notificaciones, audiencias y comunicaciones en orden cronológico.</EstadoVacio> : (
        <Table responsive className="align-middle"><thead><tr><th>Fecha</th><th>Tipo</th><th>Descripción</th><th>Radicado</th><th>Registró</th></tr></thead><tbody>
          {d.actuaciones.map((a) => <tr key={a.id}><td>{a.fecha}</td><td><Badge bg="secondary">{ETIQUETA_ACTUACION[a.tipo] ?? a.tipo}</Badge></td><td>{a.descripcion}</td><td>{a.radicado ?? '—'}</td><td>{a.autor ?? '—'}</td></tr>)}
        </tbody></Table>
      )}
      <p className="small text-body-secondary">Las actuaciones no se editan ni se eliminan: cualquier corrección se registra como una actuación nueva.</p>
    </>
  );
}

function Compromisos({ d, cerrado, puedeCrear, puedeEditar, ejecutar, cargando }: { d: DetalleJuridico; cerrado: boolean; puedeCrear: boolean; puedeEditar: boolean; ejecutar: Ejecutar; cargando: boolean }) {
  const [resolviendo, setResolviendo] = useState<string | null>(null);
  const alta = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const dto: Record<string, unknown> = datosDeFormulario(ev.currentTarget);
    dto.confirmada = new FormData(ev.currentTarget).get('confirmada') === 'on';
    ejecutar(() => juridicoApi.crearObligacion(d.expediente.id, dto));
    ev.currentTarget.reset();
  };
  const [evidencia, setEvidencia] = useState('');
  const resolver = (o: ObligacionJuridica, estado: 'CUMPLIDA' | 'CANCELADA') => {
    ejecutar(() => juridicoApi.actualizarObligacion(d.expediente.id, o.id, { estado, evidenciaCumplimiento: evidencia }));
    setResolviendo(null);
    setEvidencia('');
  };
  return (
    <>
      {puedeCrear && !cerrado && (
        <Card className="mb-3"><Card.Body>
          <Form onSubmit={alta} aria-label="Nuevo compromiso"><Row className="g-2 align-items-end">
            <Col md={4}><Form.Control aria-label="Título del compromiso" name="titulo" placeholder="Compromiso o término" required minLength={2} /></Col>
            <Col md={2}><Form.Control aria-label="Fecha límite" type="date" name="fechaLimite" /></Col>
            <Col md={2}><Combo aria-label="Prioridad del compromiso" name="prioridad" defaultValue="MEDIA">{PRIORIDADES_JURIDICAS.map((p) => <option key={p} value={p}>{ETIQUETA_PRIORIDAD[p]}</option>)}</Combo></Col>
            <Col md={3}><Form.Check type="checkbox" id="c-confirmada" name="confirmada" label="La fecha está confirmada" /></Col>
            <Col md={1}><Button type="submit" size="sm" disabled={cargando}>Agregar</Button></Col>
          </Row></Form>
          <Form.Text>El sistema no calcula términos legales: la fecha la escribe y confirma una persona.</Form.Text>
        </Card.Body></Card>
      )}
      {!d.obligaciones.length ? <EstadoVacio icono="bi-calendar-check" titulo="Sin compromisos">Programe fechas importantes, términos y actividades pendientes del expediente.</EstadoVacio> : (
        <Table responsive className="align-middle"><thead><tr><th>Fecha límite</th><th>Compromiso</th><th>Estado</th><th>Vencimiento</th><th>Acciones</th></tr></thead><tbody>
          {d.obligaciones.map((o) => {
            const abierta = o.estado === 'ABIERTA' || o.estado === 'EN_CURSO';
            return (
              <tr key={o.id}>
                <td>{o.fechaLimite ?? '—'}{o.fechaLimite && !o.confirmada && <div className="small text-body-secondary">Por confirmar</div>}</td>
                <td>{o.titulo}{o.evidenciaCumplimiento && <div className="small text-body-secondary">Evidencia: {o.evidenciaCumplimiento}</div>}</td>
                <td>{ETIQUETA_OBLIGACION[o.estado]}</td>
                <td>{abierta ? <Vencimiento estado={o.estadoVencimiento} /> : '—'}</td>
                <td>
                  {abierta && puedeEditar && resolviendo !== o.id && <>
                    {o.fechaLimite && !o.confirmada && <Button size="sm" variant="outline-primary" className="me-2" onClick={() => ejecutar(() => juridicoApi.actualizarObligacion(d.expediente.id, o.id, { confirmada: true }))}>Confirmar fecha</Button>}
                    <Button size="sm" variant="outline-success" onClick={() => setResolviendo(o.id)}>Resolver…</Button>
                  </>}
                  {resolviendo === o.id && (
                    <div role="group" aria-label={`Resolver ${o.titulo}`}>
                      <Form.Control size="sm" aria-label="Evidencia o justificación" placeholder="Evidencia o justificación (obligatoria)" className="mb-2" value={evidencia} onChange={(ev) => setEvidencia(ev.target.value)} />
                      <Button size="sm" variant="success" className="me-2" onClick={() => resolver(o, 'CUMPLIDA')}>Marcar cumplida</Button>
                      <Button size="sm" variant="outline-danger" className="me-2" onClick={() => resolver(o, 'CANCELADA')}>Cancelar</Button>
                      <Button size="sm" variant="link" onClick={() => setResolviendo(null)}>Volver</Button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody></Table>
      )}
    </>
  );
}

function Documentos({ digitalId, puedeCrear, onError }: { digitalId: string; puedeCrear: boolean; onError: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [archivo, setArchivo] = useState<File | null>(null);
  const q = useQuery({ queryKey: ['juridico-docs', digitalId], queryFn: () => documentosApi.detalle(digitalId) });
  const subir = useMutation({
    mutationFn: (f: FormData) => documentosApi.subir(digitalId, f),
    onSuccess: async () => { onError(''); setArchivo(null); await queryClient.invalidateQueries({ queryKey: ['juridico-docs', digitalId] }); },
    onError: (e) => onError(mensajeError(e)),
  });
  const alta = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!archivo) return;
    const f = new FormData(ev.currentTarget);
    f.set('archivo', archivo);
    subir.mutate(f);
    ev.currentTarget.reset();
  };
  const descargar = async (docId: string, versionId: string, nombre: string) => {
    try { guardarArchivo(await documentosApi.descargar(digitalId, docId, versionId), nombre); } catch (e) { onError(mensajeError(e)); }
  };
  return (
    <>
      {puedeCrear && (
        <Card className="mb-3"><Card.Body>
          <Form onSubmit={alta} aria-label="Adjuntar documento"><Row className="g-2">
            <Col md={3}><Form.Control aria-label="Nombre del documento" name="nombre" placeholder="Nombre del documento" required minLength={2} /></Col>
            <Col md={2}><Combo aria-label="Categoría del documento" name="categoria" defaultValue="Poder">{CATEGORIAS_DOCUMENTO_JURIDICO.map((c) => <option key={c} value={c}>{c}</option>)}</Combo></Col>
            <Col md={2}><Form.Control aria-label="Radicado del documento" name="radicado" placeholder="Radicado" /></Col>
            <Col md={3}><Form.Control aria-label="Archivo" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp" onChange={(ev) => setArchivo((ev.target as HTMLInputElement).files?.[0] ?? null)} /></Col>
            <Col md={2}><Button type="submit" size="sm" disabled={!archivo || subir.isPending}>Adjuntar</Button></Col>
          </Row></Form>
        </Card.Body></Card>
      )}
      {q.isError && <Alert variant="danger">{mensajeError(q.error)}</Alert>}
      {q.data && !q.data.documentos.length ? <EstadoVacio icono="bi-file-earmark" titulo="Sin documentos">Adjunte poderes, contratos, requerimientos, notificaciones y decisiones. Cada cambio crea una versión y conserva la anterior.</EstadoVacio> : (
        <Table responsive className="align-middle"><thead><tr><th>Documento</th><th>Categoría</th><th>Versiones</th></tr></thead><tbody>
          {q.data?.documentos.map((doc) => (
            <tr key={doc.id}><td>{doc.nombre}{doc.radicado && <div className="small text-body-secondary">Radicado {doc.radicado}</div>}</td><td>{doc.categoria}</td>
              <td>{doc.versiones.map((v) => <div key={v.id}>v{v.numero} · {v.nombreArchivo} <BotonVer nombre={v.nombreArchivo} cargar={() => documentosApi.descargar(digitalId, doc.id, v.id)} className="me-1" /><Button size="sm" variant="link" onClick={() => void descargar(doc.id, v.id, v.nombreArchivo)}>Descargar</Button></div>)}</td></tr>
          ))}
        </tbody></Table>
      )}
      <p className="small text-body-secondary mb-0">Los documentos viven en <Link to={`/documentos?expediente=${digitalId}`}>Gestión documental</Link>, con versiones y descargas auditadas.</p>
    </>
  );
}

function Gestion({ d, puedeEditar, puedeAprobar, ejecutar, cargando }: { d: DetalleJuridico; puedeEditar: boolean; puedeAprobar: boolean; ejecutar: Ejecutar; cargando: boolean }) {
  const abogados = useQuery({ queryKey: ['juridico-abogados-activos'], queryFn: juridicoApi.abogados, enabled: puedeAprobar });
  const [destino, setDestino] = useState('');
  const e = d.expediente;
  const siguientes = ESTADOS_EXPEDIENTE_JURIDICO.filter((s) => { const t = evaluarTransicion(e.estado, s); return t.permitida && (!t.requiereAprobar || puedeAprobar); });
  const hayAbiertas = d.obligaciones.some((o) => o.estado === 'ABIERTA' || o.estado === 'EN_CURSO');
  const cambiar = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const dto = datosDeFormulario(ev.currentTarget);
    ejecutar(() => juridicoApi.cambiarEstado(e.id, dto));
    setDestino('');
    ev.currentTarget.reset();
  };
  const reasignar = (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const dto = datosDeFormulario(ev.currentTarget);
    ejecutar(() => juridicoApi.asignar(e.id, dto));
    ev.currentTarget.reset();
  };
  return (
    <Row className="g-3">
      <Col lg={6}>
        <Card><Card.Body>
          <h2 className="h5">Cambiar estado</h2>
          {!siguientes.length ? <p className="text-body-secondary mb-0">No hay transiciones disponibles desde «{ETIQUETA_ESTADO[e.estado]}».</p> : (
            <Form onSubmit={cambiar} aria-label="Cambiar estado">
              <Form.Label htmlFor="g-estado">Nuevo estado</Form.Label>
              <Combo id="g-estado" name="estado" required value={destino} onChange={(ev) => setDestino(ev.target.value)}><option value="" disabled>Seleccione</option>{siguientes.map((s) => <option key={s} value={s}>{ETIQUETA_ESTADO[s]}</option>)}</Combo>
              <Form.Label htmlFor="g-motivo" className="mt-2">Motivo</Form.Label>
              <Form.Control id="g-motivo" name="motivo" required minLength={3} maxLength={1000} />
              {destino === 'CERRADO' && <>
                <Form.Label htmlFor="g-resultado" className="mt-2">Resultado del cierre</Form.Label>
                <Form.Control id="g-resultado" name="resultado" required minLength={3} maxLength={2000} />
                {hayAbiertas && <><Form.Label htmlFor="g-pend" className="mt-2">Tratamiento de pendientes</Form.Label><Form.Control id="g-pend" name="tratamientoPendientes" required minLength={3} maxLength={1000} /><Form.Text>Existen compromisos abiertos: se cancelarán con esta justificación. El cierre no modifica la cartera.</Form.Text></>}
              </>}
              <div className="mt-3"><Button type="submit" disabled={!puedeEditar || cargando}>Aplicar</Button></div>
            </Form>
          )}
        </Card.Body></Card>
      </Col>
      <Col lg={6}>
        <Card><Card.Body>
          <h2 className="h5">Asignación de abogado</h2>
          {!d.asignaciones.length ? <p className="text-body-secondary">Sin abogado asignado.</p> : (
            <Table size="sm" responsive><thead><tr><th>Abogado</th><th>Desde</th><th>Hasta</th><th>Motivo</th></tr></thead><tbody>
              {d.asignaciones.map((a) => <tr key={a.id}><td>{a.abogado.nombre}</td><td>{a.inicio}</td><td>{a.fin ?? <Badge bg="success">Vigente</Badge>}</td><td>{a.motivo}</td></tr>)}
            </tbody></Table>
          )}
          {puedeAprobar && (
            <Form onSubmit={reasignar} aria-label="Asignar abogado">
              <Form.Label htmlFor="g-abogado">Asignar a</Form.Label>
              <Combo id="g-abogado" name="abogadoId" required defaultValue=""><option value="" disabled>Seleccione</option>{abogados.data?.filter((a) => a.activo).map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</Combo>
              <Form.Label htmlFor="g-motivo-as" className="mt-2">Motivo</Form.Label>
              <Form.Control id="g-motivo-as" name="motivo" required minLength={3} maxLength={500} />
              <Form.Text>Reasignar conserva el historial y retira el acceso al abogado anterior.</Form.Text>
              <div className="mt-3"><Button type="submit" disabled={cargando}>Asignar</Button></div>
            </Form>
          )}
        </Card.Body></Card>
      </Col>
    </Row>
  );
}
