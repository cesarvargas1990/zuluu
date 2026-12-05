import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ESTADOS_EXPEDIENTE_JURIDICO, PRIORIDADES_JURIDICAS, TIPOS_EXPEDIENTE_JURIDICO, permisosPorDefecto } from '@zulu/shared';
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
import { Link } from 'react-router';
import { documentosApi } from '@/api/documentos';
import { juridicoApi, type Filtros } from '@/api/juridico';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/SesionProvider';
import { datosDeFormulario, ETIQUETA_ESTADO, ETIQUETA_PRIORIDAD, ETIQUETA_TIPO, guardarArchivo, mensajeError } from './juridicoEtiquetas';
import { EstadoExpediente, Vencimiento } from './juridicoUi';

export function Juridico() {
  useTitulo('Gestión jurídica');
  const { condominioActivo } = useSesion();
  const queryClient = useQueryClient();
  const clave = ['juridico', condominioActivo?.condominioId] as const;
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '04') : [];
  const [filtros, setFiltros] = useState<Filtros>({});
  const [error, setError] = useState('');
  const [nuevo, setNuevo] = useState(false);

  const tablero = useQuery({ queryKey: [...clave, 'tablero'], queryFn: juridicoApi.tablero });
  const agenda = useQuery({ queryKey: [...clave, 'agenda'], queryFn: () => juridicoApi.agenda() });
  const lista = useQuery({ queryKey: [...clave, 'lista', filtros], queryFn: () => juridicoApi.listar(filtros) });
  const abogados = useQuery({ queryKey: [...clave, 'abogados'], queryFn: juridicoApi.abogados });
  const catalogos = useQuery({ queryKey: [...clave, 'catalogos'], queryFn: documentosApi.catalogos, enabled: nuevo });

  const mutacion = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => { setError(''); setNuevo(false); await queryClient.invalidateQueries({ queryKey: clave }); },
    onError: (e) => setError(mensajeError(e)),
  });

  const exportar = async () => {
    try { guardarArchivo(await juridicoApi.listadoExcel(filtros), 'expedientes-juridicos.xlsx'); } catch (e) { setError(mensajeError(e)); }
  };
  const alta = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dto = datosDeFormulario(e.currentTarget);
    mutacion.mutate(() => juridicoApi.crearExpediente(dto));
  };
  const altaAbogado = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dto = datosDeFormulario(e.currentTarget);
    mutacion.mutate(() => juridicoApi.crearAbogado(dto));
    e.currentTarget.reset();
  };

  const t = tablero.data;
  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo="Gestión jurídica"
        descripcion="Expedientes, abogados, actuaciones y vencimientos de la copropiedad."
        acciones={<>
          <Button variant="outline-primary" onClick={() => void exportar()} disabled={!perms.includes('exportar')}><i className="bi bi-file-earmark-excel me-2" aria-hidden="true" />Exportar listado</Button>
          <Button onClick={() => setNuevo(!nuevo)} disabled={!perms.includes('crear')}><i className="bi bi-folder-plus me-2" aria-hidden="true" />Nuevo expediente</Button>
        </>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}

      {nuevo && (
        <Card className="mb-4"><Card.Body>
          <h2 className="h5">Nuevo expediente jurídico</h2>
          <Form onSubmit={alta} aria-label="Nuevo expediente jurídico">
            <Row className="g-3">
              <Col md={3}><Form.Label htmlFor="j-tipo">Tipo</Form.Label><Form.Select id="j-tipo" name="tipo" required defaultValue="">{<option value="" disabled>Seleccione</option>}{TIPOS_EXPEDIENTE_JURIDICO.map((x) => <option key={x} value={x}>{ETIQUETA_TIPO[x]}</option>)}</Form.Select></Col>
              <Col md={6}><Form.Label htmlFor="j-asunto">Asunto</Form.Label><Form.Control id="j-asunto" name="asunto" required minLength={3} maxLength={240} /></Col>
              <Col md={3}><Form.Label htmlFor="j-prioridad">Prioridad</Form.Label><Form.Select id="j-prioridad" name="prioridad" defaultValue="MEDIA">{PRIORIDADES_JURIDICAS.map((x) => <option key={x} value={x}>{ETIQUETA_PRIORIDAD[x]}</option>)}</Form.Select></Col>
              <Col md={12}><Form.Label htmlFor="j-desc">Descripción</Form.Label><Form.Control id="j-desc" as="textarea" rows={2} name="descripcion" maxLength={4000} /></Col>
              <Col md={4}><Form.Label htmlFor="j-unidad">Unidad</Form.Label><Form.Select id="j-unidad" name="unidadId" defaultValue=""><option value="">Sin unidad</option>{catalogos.data?.unidades.map((u) => <option key={u.id} value={u.id}>{u.codigo}</option>)}</Form.Select></Col>
              <Col md={4}><Form.Label htmlFor="j-prop">Propietario</Form.Label><Form.Select id="j-prop" name="propietarioId" defaultValue=""><option value="">Sin propietario</option>{catalogos.data?.propietarios.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</Form.Select></Col>
              <Col md={4}><Form.Label htmlFor="j-resp">Responsable</Form.Label><Form.Select id="j-resp" name="responsableId" defaultValue=""><option value="">Sin responsable</option>{catalogos.data?.responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</Form.Select></Col>
              <Col md={4}><Form.Label htmlFor="j-abogado">Abogado</Form.Label><Form.Select id="j-abogado" name="abogadoId" defaultValue=""><option value="">Sin asignar</option>{abogados.data?.filter((a) => a.activo).map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</Form.Select><Form.Text>Si es abogado interno, se le asigna automáticamente.</Form.Text></Col>
              <Col md={4}><Form.Label htmlFor="j-autoridad">Autoridad</Form.Label><Form.Control id="j-autoridad" name="autoridad" maxLength={160} /></Col>
              <Col md={4}><Form.Label htmlFor="j-radicado">Radicado externo</Form.Label><Form.Control id="j-radicado" name="radicado" maxLength={120} /><Form.Text>Opcional hasta que se obtenga.</Form.Text></Col>
            </Row>
            <div className="mt-3 d-flex gap-2"><Button type="submit" disabled={mutacion.isPending}>Crear expediente</Button><Button variant="outline-secondary" onClick={() => setNuevo(false)}>Cancelar</Button></div>
          </Form>
        </Card.Body></Card>
      )}

      <Tabs defaultActiveKey="resumen" className="mb-3" mountOnEnter>
        <Tab eventKey="resumen" title="Resumen">
          <Row className="g-3 mb-4">
            <Col sm={6} xl={3}><KpiCard etiqueta="Expedientes" valor={t?.total ?? '—'} icono="bi-folder2-open" detalle={t ? `${t.porEstado['EN_GESTION'] ?? 0} en gestión` : undefined} /></Col>
            <Col sm={6} xl={3}><KpiCard etiqueta="Abiertos" valor={t?.porEstado['ABIERTO'] ?? '—'} icono="bi-folder-plus" /></Col>
            <Col sm={6} xl={3}><KpiCard etiqueta="Compromisos vencidos" valor={t?.vencidas ?? '—'} icono="bi-exclamation-octagon" /></Col>
            <Col sm={6} xl={3}><KpiCard etiqueta="Vencen en 7 días" valor={t?.proximas ?? '—'} icono="bi-alarm" /></Col>
          </Row>
          <Row className="g-3">
            <Col lg={7}>
              <Card><Card.Body>
                <h2 className="h5">Agenda de vencimientos</h2>
                {!agenda.data?.length ? <EstadoVacio icono="bi-calendar-check" titulo="Sin vencimientos próximos">No hay compromisos vencidos ni por vencer en los próximos 7 días.</EstadoVacio> : (
                  <Table responsive hover size="sm" className="align-middle mb-0"><thead><tr><th>Fecha</th><th>Compromiso</th><th>Expediente</th><th>Estado</th></tr></thead><tbody>
                    {agenda.data.map((a) => <tr key={a.id}><td>{a.fechaLimite}</td><td>{a.titulo}{!a.confirmada && <div className="small text-body-secondary">Fecha por confirmar</div>}</td><td><Link to={`/juridico/${a.expedienteId}`}>{a.codigo}</Link></td><td><Vencimiento estado={a.estadoVencimiento} /></td></tr>)}
                  </tbody></Table>
                )}
              </Card.Body></Card>
            </Col>
            <Col lg={5}>
              <Card><Card.Body>
                <h2 className="h5">Expedientes por abogado</h2>
                {!t?.porAbogado.length ? <p className="text-body-secondary mb-0">Aún no hay expedientes asignados.</p> : (
                  <ul className="list-unstyled mb-0">{t.porAbogado.map((a) => <li key={a.abogadoId} className="d-flex justify-content-between border-bottom py-2"><span>{a.nombre}</span><Badge bg="secondary">{a.activos} activo(s)</Badge></li>)}</ul>
                )}
              </Card.Body></Card>
            </Col>
          </Row>
        </Tab>

        <Tab eventKey="expedientes" title="Expedientes">
          <Form className="row g-2 mb-3" role="search" aria-label="Filtrar expedientes" onSubmit={(e) => e.preventDefault()}>
            <Col md={4}><Form.Control aria-label="Buscar expediente" placeholder="Buscar por asunto, código, radicado, unidad…" value={filtros.buscar ?? ''} onChange={(e) => setFiltros({ ...filtros, buscar: e.target.value })} /></Col>
            <Col md={2}><Form.Select aria-label="Filtrar por estado" value={filtros.estado ?? ''} onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })}><option value="">Todos los estados</option>{ESTADOS_EXPEDIENTE_JURIDICO.map((x) => <option key={x} value={x}>{ETIQUETA_ESTADO[x]}</option>)}</Form.Select></Col>
            <Col md={2}><Form.Select aria-label="Filtrar por tipo" value={filtros.tipo ?? ''} onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}><option value="">Todos los tipos</option>{TIPOS_EXPEDIENTE_JURIDICO.map((x) => <option key={x} value={x}>{ETIQUETA_TIPO[x]}</option>)}</Form.Select></Col>
            <Col md={2}><Form.Select aria-label="Filtrar por prioridad" value={filtros.prioridad ?? ''} onChange={(e) => setFiltros({ ...filtros, prioridad: e.target.value })}><option value="">Toda prioridad</option>{PRIORIDADES_JURIDICAS.map((x) => <option key={x} value={x}>{ETIQUETA_PRIORIDAD[x]}</option>)}</Form.Select></Col>
            <Col md={2}><Form.Select aria-label="Filtrar por abogado" value={filtros.abogadoId ?? ''} onChange={(e) => setFiltros({ ...filtros, abogadoId: e.target.value })}><option value="">Todos los abogados</option>{abogados.data?.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</Form.Select></Col>
          </Form>
          {lista.isError && <Alert variant="danger">{mensajeError(lista.error)}</Alert>}
          {lista.data && !lista.data.length ? <EstadoVacio icono="bi-folder" titulo="No hay expedientes">Ningún expediente coincide con los filtros o aún no se ha creado ninguno.</EstadoVacio> : (
            <Table responsive hover className="align-middle"><thead><tr><th>Código</th><th>Asunto</th><th>Tipo</th><th>Estado</th><th>Prioridad</th><th>Abogado</th><th>Compromisos</th></tr></thead><tbody>
              {lista.data?.map((x) => (
                <tr key={x.id}>
                  <td><Link to={`/juridico/${x.id}`}>{x.codigo}</Link></td><td>{x.asunto}{x.unidad && <div className="small text-body-secondary">{x.unidad}</div>}</td>
                  <td>{ETIQUETA_TIPO[x.tipo]}</td><td><EstadoExpediente estado={x.estado} /></td><td>{ETIQUETA_PRIORIDAD[x.prioridad] ?? x.prioridad}</td>
                  <td>{x.abogadoVigente?.nombre ?? <span className="text-body-secondary">Sin asignar</span>}</td>
                  <td>{x.obligacionesAbiertas}{x.obligacionesVencidas > 0 && <Badge bg="danger" className="ms-2">{x.obligacionesVencidas} vencido(s)</Badge>}</td>
                </tr>
              ))}
            </tbody></Table>
          )}
        </Tab>

        <Tab eventKey="abogados" title="Abogados">
          {perms.includes('aprobar') && (
            <Card className="mb-3"><Card.Body>
              <h2 className="h5">Registrar abogado</h2>
              <Form onSubmit={altaAbogado} aria-label="Registrar abogado"><Row className="g-2">
                <Col md={3}><Form.Control aria-label="Nombre del abogado" name="nombre" placeholder="Nombre completo" required minLength={3} /></Col>
                <Col md={2}><Form.Control aria-label="Identificación" name="identificacion" placeholder="Identificación" required minLength={3} /></Col>
                <Col md={2}><Form.Control aria-label="Tarjeta profesional" name="tarjetaProfesional" placeholder="Tarjeta profesional" /></Col>
                <Col md={2}><Form.Select aria-label="Tipo de abogado" name="tipo" defaultValue="EXTERNO"><option value="INTERNO">Interno</option><option value="EXTERNO">Externo</option></Form.Select></Col>
                <Col md={3}><Form.Control aria-label="Correo" type="email" name="correo" placeholder="Correo" /></Col>
                <Col md={12}><Button type="submit" size="sm" disabled={mutacion.isPending}>Registrar abogado</Button></Col>
              </Row></Form>
            </Card.Body></Card>
          )}
          {abogados.data && !abogados.data.length ? <EstadoVacio icono="bi-person-badge" titulo="Sin abogados registrados">Registre un abogado para poder asignarle expedientes.</EstadoVacio> : (
            <Table responsive className="align-middle"><thead><tr><th>Nombre</th><th>Identificación</th><th>Tarjeta profesional</th><th>Tipo</th><th>Contacto</th><th>Expedientes</th><th>Estado</th></tr></thead><tbody>
              {abogados.data?.map((a) => (
                <tr key={a.id}><td>{a.nombre}</td><td>{a.identificacion}</td><td>{a.tarjetaProfesional ?? '—'}</td><td>{a.tipo === 'INTERNO' ? 'Interno' : 'Externo'}</td><td>{a.correo ?? a.telefono ?? '—'}</td><td>{a.asignacionesVigentes}</td>
                  <td>{a.activo ? <Badge bg="success">Activo</Badge> : <Badge bg="secondary">Inactivo</Badge>}{perms.includes('aprobar') && <Button size="sm" variant="link" onClick={() => mutacion.mutate(() => juridicoApi.actualizarAbogado(a.id, { activo: !a.activo }))}>{a.activo ? 'Desactivar' : 'Activar'}</Button>}</td></tr>
              ))}
            </tbody></Table>
          )}
        </Tab>
      </Tabs>
    </main>
  );
}
