import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ESTADOS_PQRS, PRIORIDADES_PQRS, CANALES_PQRS, TIPOS_PQRS, permisosPorDefecto } from '@zulu/shared';
import { useState } from 'react';
import Alert from 'react-bootstrap/Alert';
import Button from 'react-bootstrap/Button';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Row from 'react-bootstrap/Row';
import Tab from 'react-bootstrap/Tab';
import Table from 'react-bootstrap/Table';
import Tabs from 'react-bootstrap/Tabs';
import { Link } from 'react-router';
import { documentosApi } from '@/api/documentos';
import { pqrsApi, type FiltrosPqrs } from '@/api/pqrs';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/SesionProvider';
import { datosDeFormulario, guardarArchivo, mensajeError } from './juridicoEtiquetas';
import { ETIQUETA_CANAL, ETIQUETA_ESTADO_PQRS, ETIQUETA_PRIORIDAD_PQRS, ETIQUETA_TIPO_PQRS } from './pqrsEtiquetas';
import { EstadoPqrsBadge, VencimientoPqrsEtiqueta } from './pqrsUi';

export function Pqrs() {
  useTitulo('PQRS');
  const { condominioActivo } = useSesion();
  const queryClient = useQueryClient();
  const clave = ['pqrs', condominioActivo?.condominioId] as const;
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '08') : [];
  const [filtros, setFiltros] = useState<FiltrosPqrs>({});
  const [error, setError] = useState('');
  const [nuevo, setNuevo] = useState(false);
  const [claveIdem, setClaveIdem] = useState(() => crypto.randomUUID());
  const [radicada, setRadicada] = useState<{ codigo: string; codigoSeguimiento?: string; mensaje: string } | null>(null);

  const tablero = useQuery({ queryKey: [...clave, 'tablero'], queryFn: pqrsApi.tablero });
  const lista = useQuery({ queryKey: [...clave, 'lista', filtros], queryFn: () => pqrsApi.listar(filtros) });
  const plazos = useQuery({ queryKey: [...clave, 'plazos'], queryFn: pqrsApi.plazos });
  const festivos = useQuery({ queryKey: [...clave, 'festivos'], queryFn: pqrsApi.festivos });
  const catalogos = useQuery({ queryKey: [...clave, 'catalogos'], queryFn: documentosApi.catalogos, enabled: nuevo });

  const mutacion = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => { setError(''); await queryClient.invalidateQueries({ queryKey: clave }); },
    onError: (e) => setError(mensajeError(e)),
  });

  const radicar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dto = { ...datosDeFormulario(e.currentTarget), claveIdempotencia: claveIdem };
    pqrsApi.radicar(dto).then(async (r) => {
      setRadicada(r); setNuevo(false); setError(''); setClaveIdem(crypto.randomUUID());
      await queryClient.invalidateQueries({ queryKey: clave });
    }).catch((err: unknown) => setError(mensajeError(err)));
  };
  const exportar = async () => {
    try { guardarArchivo(await pqrsApi.listadoExcel(filtros), 'pqrs.xlsx'); } catch (err) { setError(mensajeError(err)); }
  };
  const altaPlazo = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = datosDeFormulario(e.currentTarget);
    mutacion.mutate(() => pqrsApi.configurarPlazo({ tipo: d.tipo, dias: Number(d.dias), diasHabiles: d.tipoDias !== 'CALENDARIO' }));
  };
  const altaFestivo = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dto = datosDeFormulario(e.currentTarget);
    mutacion.mutate(() => pqrsApi.crearFestivo(dto));
    e.currentTarget.reset();
  };

  const t = tablero.data;
  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo="PQRS"
        descripcion="Peticiones, quejas, reclamos y sugerencias: radicación, responsable, plazo y respuesta."
        acciones={<>
          <Button variant="outline-primary" onClick={() => void exportar()} disabled={!perms.includes('exportar')}><i className="bi bi-file-earmark-excel me-2" aria-hidden="true" />Exportar listado</Button>
          <Button onClick={() => { setNuevo(!nuevo); setRadicada(null); }} disabled={!perms.includes('crear')}><i className="bi bi-plus-circle me-2" aria-hidden="true" />Nueva solicitud</Button>
        </>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {radicada && (
        <Alert variant="success" dismissible onClose={() => setRadicada(null)}>
          <strong>{radicada.mensaje}.</strong> Radicado {radicada.codigo}.{' '}
          {radicada.codigoSeguimiento && <>Código de seguimiento para el solicitante: <strong>{radicada.codigoSeguimiento}</strong> (se muestra una sola vez).</>}
        </Alert>
      )}

      <Row className="g-3 mb-4">
        <Col sm={6} xl={3}><KpiCard etiqueta="Solicitudes" valor={t?.total ?? '—'} icono="bi-chat-left-text" /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Vencidas" valor={t?.vencimientos.VENCIDO ?? '—'} icono="bi-exclamation-octagon" detalle="Abiertas con plazo cumplido" /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Próximas a vencer" valor={t?.vencimientos.PROXIMO ?? '—'} icono="bi-hourglass-split" detalle="En los próximos 3 días hábiles" /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Sin responsable" valor={t?.sinResponsable ?? '—'} icono="bi-person-x" /></Col>
      </Row>

      {nuevo && (
        <Card className="mb-4"><Card.Body>
          <h2 className="h5">Nueva solicitud</h2>
          <Form onSubmit={radicar} aria-label="Nueva solicitud PQRS">
            <Row className="g-3">
              <Col md={3}><Form.Label htmlFor="q-tipo">Tipo</Form.Label><Form.Select id="q-tipo" name="tipo" required defaultValue=""><option value="" disabled>Seleccione</option>{TIPOS_PQRS.map((x) => <option key={x} value={x}>{ETIQUETA_TIPO_PQRS[x]}</option>)}</Form.Select></Col>
              <Col md={3}><Form.Label htmlFor="q-canal">Canal de recepción</Form.Label><Form.Select id="q-canal" name="canal" defaultValue="WEB">{CANALES_PQRS.map((x) => <option key={x} value={x}>{ETIQUETA_CANAL[x]}</option>)}</Form.Select></Col>
              <Col md={3}><Form.Label htmlFor="q-prio">Prioridad</Form.Label><Form.Select id="q-prio" name="prioridad" defaultValue="MEDIA">{PRIORIDADES_PQRS.map((x) => <option key={x} value={x}>{ETIQUETA_PRIORIDAD_PQRS[x]}</option>)}</Form.Select></Col>
              <Col md={3}><Form.Label htmlFor="q-unidad">Unidad (opcional)</Form.Label><Form.Select id="q-unidad" name="unidadId" defaultValue=""><option value="">Sin unidad</option>{catalogos.data?.unidades.map((u) => <option key={u.id} value={u.id}>{u.codigo}</option>)}</Form.Select></Col>
              <Col md={6}><Form.Label htmlFor="q-nombre">Nombre del solicitante</Form.Label><Form.Control id="q-nombre" name="solicitanteNombre" required minLength={2} /></Col>
              <Col md={3}><Form.Label htmlFor="q-correo">Correo</Form.Label><Form.Control id="q-correo" name="solicitanteCorreo" type="email" /></Col>
              <Col md={3}><Form.Label htmlFor="q-tel">Teléfono</Form.Label><Form.Control id="q-tel" name="solicitanteTelefono" /></Col>
              <Col md={12}><Form.Label htmlFor="q-asunto">Asunto</Form.Label><Form.Control id="q-asunto" name="asunto" required minLength={3} maxLength={240} /></Col>
              <Col md={12}><Form.Label htmlFor="q-desc">Descripción</Form.Label><Form.Control id="q-desc" as="textarea" rows={3} name="descripcion" required minLength={3} maxLength={4000} /></Col>
              <Col md={12}><Button type="submit">Radicar solicitud</Button> <Button variant="link" onClick={() => setNuevo(false)}>Cancelar</Button></Col>
            </Row>
          </Form>
        </Card.Body></Card>
      )}

      <Tabs defaultActiveKey="solicitudes" className="mb-3">
        <Tab eventKey="solicitudes" title="Solicitudes">
          <Form className="row g-2 mb-3" role="search" aria-label="Filtrar solicitudes" onSubmit={(e) => e.preventDefault()}>
            <Col md={6}><Form.Control aria-label="Buscar solicitud" placeholder="Buscar por asunto, solicitante o radicado (PQRS-0001)…" value={filtros.buscar ?? ''} onChange={(e) => setFiltros({ ...filtros, buscar: e.target.value })} /></Col>
            <Col md={3}><Form.Select aria-label="Filtrar por estado" value={filtros.estado ?? ''} onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })}><option value="">Todos los estados</option>{ESTADOS_PQRS.map((x) => <option key={x} value={x}>{ETIQUETA_ESTADO_PQRS[x]}</option>)}</Form.Select></Col>
            <Col md={3}><Form.Select aria-label="Filtrar por tipo" value={filtros.tipo ?? ''} onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}><option value="">Todos los tipos</option>{TIPOS_PQRS.map((x) => <option key={x} value={x}>{ETIQUETA_TIPO_PQRS[x]}</option>)}</Form.Select></Col>
          </Form>
          {lista.isError && <Alert variant="danger">{mensajeError(lista.error)}</Alert>}
          {lista.data && !lista.data.length ? <EstadoVacio icono="bi-chat-left-text" titulo="No hay solicitudes">Ninguna solicitud coincide con los filtros o aún no se ha radicado ninguna.</EstadoVacio> : (
            <Table responsive hover className="align-middle"><thead><tr><th>Radicado</th><th>Asunto</th><th>Tipo</th><th>Estado</th><th>Plazo</th><th>Responsable</th></tr></thead><tbody>
              {lista.data?.map((x) => (
                <tr key={x.id}>
                  <td><Link to={`/pqrs/${x.id}`}>{x.codigo}</Link></td>
                  <td>{x.asunto}<div className="small text-body-secondary">{x.solicitante}{x.unidad ? ` · ${x.unidad}` : ''}</div></td>
                  <td>{ETIQUETA_TIPO_PQRS[x.tipo]}</td><td><EstadoPqrsBadge estado={x.estado} /></td>
                  <td><VencimientoPqrsEtiqueta estado={x.vencimiento} />{x.fechaVencimiento && <div className="small text-body-secondary">{x.fechaVencimiento}</div>}</td>
                  <td>{x.responsable ?? <span className="text-body-secondary">Sin asignar</span>}</td>
                </tr>
              ))}
            </tbody></Table>
          )}
        </Tab>

        <Tab eventKey="plazos" title="Plazos y festivos">
          <Alert variant="info">Los plazos solo se aplican cuando una persona autorizada los aprueba aquí. Sin configuración, la solicitud queda como «Sin plazo definido».</Alert>
          <Row className="g-4">
            <Col lg={6}>
              <h2 className="h5">Plazo por tipo</h2>
              {perms.includes('aprobar') && (
                <Form onSubmit={altaPlazo} aria-label="Configurar plazo" className="row g-2 mb-3">
                  <Col sm={4}><Form.Select aria-label="Tipo de solicitud" name="tipo" required defaultValue=""><option value="" disabled>Tipo</option>{TIPOS_PQRS.map((x) => <option key={x} value={x}>{ETIQUETA_TIPO_PQRS[x]}</option>)}</Form.Select></Col>
                  <Col sm={3}><Form.Control aria-label="Días" name="dias" type="number" min={1} max={365} placeholder="Días" required /></Col>
                  <Col sm={3}><Form.Select aria-label="Tipo de días" name="tipoDias" defaultValue="HABILES"><option value="HABILES">Hábiles</option><option value="CALENDARIO">Calendario</option></Form.Select></Col>
                  <Col sm={2}><Button type="submit" disabled={mutacion.isPending}>Guardar</Button></Col>
                </Form>
              )}
              {plazos.data && !plazos.data.length ? <EstadoVacio icono="bi-clock" titulo="Sin plazos aprobados">Ningún tipo tiene plazo configurado.</EstadoVacio> : (
                <Table size="sm"><thead><tr><th>Tipo</th><th>Plazo</th></tr></thead><tbody>{plazos.data?.map((p) => <tr key={p.id}><td>{ETIQUETA_TIPO_PQRS[p.tipo]}</td><td>{p.dias} días {p.diasHabiles ? 'hábiles' : 'calendario'}</td></tr>)}</tbody></Table>
              )}
            </Col>
            <Col lg={6}>
              <h2 className="h5">Festivos</h2>
              {perms.includes('aprobar') && (
                <Form onSubmit={altaFestivo} aria-label="Registrar festivo" className="row g-2 mb-3">
                  <Col sm={4}><Form.Control aria-label="Fecha del festivo" name="fecha" type="date" required /></Col>
                  <Col sm={5}><Form.Control aria-label="Nombre del festivo" name="nombre" placeholder="Nombre" required minLength={2} /></Col>
                  <Col sm={3}><Button type="submit" disabled={mutacion.isPending}>Agregar</Button></Col>
                </Form>
              )}
              {festivos.data && !festivos.data.length ? <EstadoVacio icono="bi-calendar-x" titulo="Sin festivos">Solo se excluyen sábados y domingos.</EstadoVacio> : (
                <Table size="sm"><thead><tr><th>Fecha</th><th>Nombre</th></tr></thead><tbody>{festivos.data?.map((f) => <tr key={f.id}><td>{f.fecha}</td><td>{f.nombre}</td></tr>)}</tbody></Table>
              )}
            </Col>
          </Row>
        </Tab>
      </Tabs>
    </main>
  );
}
