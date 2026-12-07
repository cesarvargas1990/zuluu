import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ESTADOS_CONTRATO, permisosPorDefecto } from '@zulu/shared';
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
import { Link, useNavigate } from 'react-router';
import { Combo } from '@/componentes/Combo';
import { contratosApi, type FiltrosContratos } from '@/api/contratos';
import { documentosApi } from '@/api/documentos';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { ETIQUETA_AGENDA, ETIQUETA_ESTADO_CONTRATO, pesos } from './contratosEtiquetas';
import { EstadoContratoBadge, VencimientoContratoEtiqueta } from './contratosUi';
import { datosDeFormulario, guardarArchivo, mensajeError } from './juridicoEtiquetas';

export function Contratos() {
  useTitulo('Contratos de proveedores');
  const { condominioActivo } = useSesion();
  const navegar = useNavigate();
  const queryClient = useQueryClient();
  const clave = ['contratos', condominioActivo?.condominioId] as const;
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '03') : [];
  const [filtros, setFiltros] = useState<FiltrosContratos>({});
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [nuevo, setNuevo] = useState(false);

  const tablero = useQuery({ queryKey: [...clave, 'tablero'], queryFn: contratosApi.tablero });
  const agenda = useQuery({ queryKey: [...clave, 'agenda'], queryFn: contratosApi.agenda });
  const lista = useQuery({ queryKey: [...clave, 'lista', filtros], queryFn: () => contratosApi.listar(filtros) });
  const proveedores = useQuery({ queryKey: [...clave, 'proveedores'], queryFn: contratosApi.proveedores });
  const catalogos = useQuery({ queryKey: [...clave, 'catalogos'], queryFn: documentosApi.catalogos, enabled: nuevo });

  const mutacion = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => { setError(''); await queryClient.invalidateQueries({ queryKey: clave }); },
    onError: (e) => setError(mensajeError(e)),
  });

  const alta = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dto = datosDeFormulario(e.currentTarget);
    contratosApi.crear(dto).then(async (r) => {
      await queryClient.invalidateQueries({ queryKey: clave });
      navegar(`/contratos/${r.id}`);
    }).catch((err: unknown) => setError(mensajeError(err)));
  };
  const altaProveedor = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dto = datosDeFormulario(e.currentTarget);
    mutacion.mutate(() => contratosApi.crearProveedor(dto));
    e.currentTarget.reset();
  };
  const exportar = async () => {
    try { guardarArchivo(await contratosApi.listadoExcel(filtros), 'contratos.xlsx'); } catch (err) { setError(mensajeError(err)); }
  };
  const alertas = async () => {
    try { const r = await contratosApi.procesarAlertas(); setAviso(`Alertas procesadas: ${r.enviadas} enviadas, ${r.fallidas} fallidas, ${r.omitidas} ya enviadas.`); await queryClient.invalidateQueries({ queryKey: clave }); } catch (err) { setError(mensajeError(err)); }
  };

  const t = tablero.data;
  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo="Contratos de proveedores"
        descripcion="Contratos, obligaciones, vencimientos, garantías y soportes de la copropiedad."
        acciones={<>
          <Button variant="outline-primary" onClick={() => void exportar()} disabled={!perms.includes('exportar')}><i className="bi bi-file-earmark-excel me-2" aria-hidden="true" />Exportar listado</Button>
          <Button onClick={() => setNuevo(!nuevo)} disabled={!perms.includes('crear')}><i className="bi bi-file-earmark-plus me-2" aria-hidden="true" />Nuevo contrato</Button>
        </>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}

      <Row className="g-3 mb-4">
        <Col sm={6} xl={3}><KpiCard etiqueta="Contratos vigentes" valor={t?.vigentes ?? '—'} icono="bi-file-earmark-check" detalle={t ? `Valor vigente ${pesos(t.valorVigente)}` : undefined} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Vencimientos ≤ 30 días" valor={t?.porVencer ?? '—'} icono="bi-hourglass-split" detalle={t ? `${t.vencidos} vencido(s)` : undefined} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Obligaciones pendientes" valor={t?.obligacionesPendientes ?? '—'} icono="bi-list-check" detalle={t ? `${t.obligacionesVencidas} vencida(s)` : undefined} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Cumplimiento" valor={t?.cumplimiento == null ? '—' : `${t.cumplimiento} %`} icono="bi-graph-up" /></Col>
      </Row>

      {nuevo && (
        <Card className="mb-4"><Card.Body>
          <h2 className="h5">Registrar contrato</h2>
          <Form onSubmit={alta} aria-label="Registrar contrato">
            <Row className="g-3">
              <Col md={3}><Form.Label htmlFor="c-numero">Número contractual</Form.Label><Form.Control id="c-numero" name="numero" required minLength={2} maxLength={40} /></Col>
              <Col md={5}><Form.Label htmlFor="c-prov">Proveedor</Form.Label><Combo id="c-prov" name="proveedorId" required defaultValue=""><option value="" disabled>Seleccione un proveedor</option>{proveedores.data?.filter((p) => p.activo).map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.nit}</option>)}</Combo></Col>
              <Col md={4}><Form.Label htmlFor="c-sup">Supervisor</Form.Label><Combo id="c-sup" name="supervisorId" defaultValue=""><option value="">Sin supervisor</option>{catalogos.data?.responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</Combo></Col>
              <Col md={12}><Form.Label htmlFor="c-objeto">Objeto</Form.Label><Form.Control id="c-objeto" name="objeto" required minLength={3} maxLength={1000} /></Col>
              <Col md={3}><Form.Label htmlFor="c-valor">Valor (COP)</Form.Label><Form.Control id="c-valor" name="valor" required inputMode="decimal" placeholder="48.000.000" /></Col>
              <Col md={3}><Form.Label htmlFor="c-inicio">Inicio</Form.Label><Form.Control id="c-inicio" name="fechaInicio" type="date" required /></Col>
              <Col md={3}><Form.Label htmlFor="c-fin">Fin</Form.Label><Form.Control id="c-fin" name="fechaFin" type="date" required /></Col>
              <Col md={3}><Form.Label htmlFor="c-pre">Fecha límite de preaviso</Form.Label><Form.Control id="c-pre" name="fechaPreaviso" type="date" /></Col>
              <Col md={12}><Form.Label htmlFor="c-pago">Condiciones de pago</Form.Label><Form.Control id="c-pago" name="condicionesPago" maxLength={1000} /></Col>
              <Col md={12}><Button type="submit">Guardar borrador</Button> <Button variant="link" onClick={() => setNuevo(false)}>Cancelar</Button></Col>
            </Row>
          </Form>
        </Card.Body></Card>
      )}

      <Tabs defaultActiveKey="contratos" className="mb-3">
        <Tab eventKey="contratos" title="Contratos">
          <Form className="row g-2 mb-3" role="search" aria-label="Filtrar contratos" onSubmit={(e) => e.preventDefault()}>
            <Col md={8}><Form.Control aria-label="Buscar contrato" placeholder="Buscar por número, proveedor u objeto…" value={filtros.buscar ?? ''} onChange={(e) => setFiltros({ ...filtros, buscar: e.target.value })} /></Col>
            <Col md={4}><Combo aria-label="Filtrar por estado" value={filtros.estado ?? ''} onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })}><option value="">Todos los estados</option>{ESTADOS_CONTRATO.map((x) => <option key={x} value={x}>{ETIQUETA_ESTADO_CONTRATO[x]}</option>)}</Combo></Col>
          </Form>
          {lista.isError && <Alert variant="danger">{mensajeError(lista.error)}</Alert>}
          {lista.data && !lista.data.length ? <EstadoVacio icono="bi-file-earmark-text" titulo="No hay contratos">Ningún contrato coincide con los filtros o aún no se ha registrado ninguno.</EstadoVacio> : (
            <Table responsive hover className="align-middle"><thead><tr><th>Número</th><th>Proveedor / objeto</th><th>Valor</th><th>Fin</th><th>Estado</th><th>Vencimiento</th></tr></thead><tbody>
              {lista.data?.map((c) => (
                <tr key={c.id}>
                  <td><Link to={`/contratos/${c.id}`}>{c.numero}</Link></td>
                  <td>{c.proveedor}<div className="small text-body-secondary">{c.objeto}</div></td>
                  <td>{pesos(c.valor)}</td><td>{c.fechaFin}</td>
                  <td><EstadoContratoBadge estado={c.estadoEfectivo} /></td>
                  <td>{c.estado === 'VIGENTE' || c.estado === 'SUSPENDIDO' ? <VencimientoContratoEtiqueta estado={c.vencimiento} /> : '—'}</td>
                </tr>
              ))}
            </tbody></Table>
          )}
        </Tab>

        <Tab eventKey="agenda" title="Agenda de vencimientos">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <p className="mb-0 text-body-secondary">Vencidos y próximos a vencer (30 días). Las alertas avisan al supervisor; nunca renuevan un contrato.</p>
            <Button variant="outline-primary" size="sm" onClick={() => void alertas()} disabled={!perms.includes('aprobar')}>Procesar alertas</Button>
          </div>
          {agenda.data && !agenda.data.length ? <EstadoVacio icono="bi-calendar-check" titulo="Sin vencimientos próximos">No hay contratos, garantías ni obligaciones por vencer.</EstadoVacio> : (
            <Table responsive className="align-middle"><thead><tr><th>Fecha</th><th>Tipo</th><th>Contrato</th><th>Detalle</th><th>Vencimiento</th></tr></thead><tbody>
              {agenda.data?.map((x) => (
                <tr key={`${x.tipo}-${x.referenciaId}`}><td>{x.fecha}</td><td>{ETIQUETA_AGENDA[x.tipo]}</td><td><Link to={`/contratos/${x.contratoId}`}>{x.numero}</Link></td><td>{x.descripcion}</td><td><VencimientoContratoEtiqueta estado={x.vencimiento} /></td></tr>
              ))}
            </tbody></Table>
          )}
        </Tab>

        <Tab eventKey="proveedores" title="Proveedores">
          {perms.includes('crear') && (
            <Card className="mb-3"><Card.Body>
              <h2 className="h5">Registrar proveedor</h2>
              <Form onSubmit={altaProveedor} aria-label="Registrar proveedor"><Row className="g-2">
                <Col md={4}><Form.Control aria-label="Nombre del proveedor" name="nombre" placeholder="Nombre o razón social" required minLength={2} /></Col>
                <Col md={3}><Form.Control aria-label="NIT" name="nit" placeholder="NIT" required minLength={5} /></Col>
                <Col md={3}><Form.Control aria-label="Correo del proveedor" type="email" name="correo" placeholder="Correo" /></Col>
                <Col md={2}><Button type="submit" disabled={mutacion.isPending}>Registrar proveedor</Button></Col>
              </Row></Form>
            </Card.Body></Card>
          )}
          {proveedores.data && !proveedores.data.length ? <EstadoVacio icono="bi-building" titulo="Sin proveedores">Registre un proveedor para poder crear contratos.</EstadoVacio> : (
            <Table responsive className="align-middle"><thead><tr><th>Nombre</th><th>NIT</th><th>Contacto</th><th>Contratos</th><th>Estado</th></tr></thead><tbody>
              {proveedores.data?.map((p) => (
                <tr key={p.id}><td>{p.nombre}</td><td>{p.nit}</td><td>{p.correo ?? p.telefono ?? '—'}</td><td>{p.contratos}</td>
                  <td>{p.activo ? <Badge bg="success">Activo</Badge> : <Badge bg="secondary">Inactivo</Badge>}{perms.includes('editar') && <Button size="sm" variant="link" onClick={() => mutacion.mutate(() => contratosApi.actualizarProveedor(p.id, { activo: !p.activo }))}>{p.activo ? 'Desactivar' : 'Activar'}</Button>}</td></tr>
              ))}
            </tbody></Table>
          )}
        </Tab>
      </Tabs>
    </main>
  );
}
