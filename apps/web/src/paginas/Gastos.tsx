import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ESTADOS_SOLICITUD_GASTO, permisosPorDefecto, ROLES, TIPOS_MODIFICACION } from '@zulu/shared';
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
import { gastosApi } from '@/api/gastos';
import { contratosApi } from '@/api/contratos';
import { documentosApi } from '@/api/documentos';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import {
  ETIQUETA_ESTADO_MODIFICACION, ETIQUETA_ESTADO_PRESUPUESTO, ETIQUETA_ESTADO_SOLICITUD, ETIQUETA_MOVIMIENTO, ETIQUETA_ROL, ETIQUETA_TIPO_MODIFICACION, pesos,
} from './gastosEtiquetas';
import { AlertaPresupuestal, EstadoSolicitudBadge } from './gastosUi';
import { datosDeFormulario, guardarArchivo, mensajeError } from './juridicoEtiquetas';

export function Gastos() {
  useTitulo('Gastos y presupuestos');
  const { condominioActivo } = useSesion();
  const navegar = useNavigate();
  const queryClient = useQueryClient();
  const clave = ['gastos', condominioActivo?.condominioId] as const;
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '02') : [];
  const [elegido, setElegido] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [nueva, setNueva] = useState(false);
  const [rechazando, setRechazando] = useState<string | null>(null);
  const [proveedorId, setProveedorId] = useState('');
  const [pestana, setPestana] = useState('presupuesto');

  const presupuestos = useQuery({ queryKey: [...clave, 'presupuestos'], queryFn: gastosApi.presupuestos });
  const actualId = elegido || presupuestos.data?.[0]?.id || '';
  const actual = presupuestos.data?.find((p) => p.id === actualId);
  const tablero = useQuery({ queryKey: [...clave, 'tablero', actualId], queryFn: () => gastosApi.tablero(actualId || undefined), enabled: presupuestos.isSuccess });
  const matriz = useQuery({ queryKey: [...clave, 'matriz', actualId], queryFn: () => gastosApi.matriz(actualId), enabled: !!actualId });
  const solicitudes = useQuery({ queryKey: [...clave, 'solicitudes', actualId, filtroEstado], queryFn: () => gastosApi.solicitudes({ presupuestoId: actualId, estado: filtroEstado }), enabled: !!actualId });
  const modificaciones = useQuery({ queryKey: [...clave, 'modificaciones', actualId], queryFn: () => gastosApi.modificaciones(actualId), enabled: !!actualId });
  const niveles = useQuery({ queryKey: [...clave, 'niveles'], queryFn: gastosApi.niveles });
  const catalogos = useQuery({ queryKey: [...clave, 'catalogos'], queryFn: documentosApi.catalogos, enabled: nueva });
  const proveedores = useQuery({ queryKey: [...clave, 'proveedores'], queryFn: contratosApi.proveedores, enabled: nueva });
  const contratos = useQuery({ queryKey: [...clave, 'contratos', proveedorId], queryFn: () => contratosApi.listar({ proveedorId }), enabled: nueva && !!proveedorId });
  const movimientos = useQuery({ queryKey: [...clave, 'movimientos', actualId], queryFn: () => gastosApi.movimientos(actualId), enabled: !!actualId && pestana === 'historial' });
  const conciliacion = useQuery({ queryKey: [...clave, 'conciliacion', actualId], queryFn: () => gastosApi.conciliacion(actualId), enabled: !!actualId && actual?.estado === 'APROBADO' && perms.includes('aprobar') });

  const mutacion = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => { setError(''); await queryClient.invalidateQueries({ queryKey: clave }); },
    onError: (e) => setError(mensajeError(e)),
  });
  const accion = (fn: () => Promise<unknown>, ok?: string) => mutacion.mutate(async () => { await fn(); if (ok) setAviso(ok); });

  const t = tablero.data;
  const abierto = actual?.estado === 'APROBADO';
  const hojas = matriz.data?.rubros.filter((r) => r.esHoja) ?? [];

  const altaPresupuesto = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = datosDeFormulario(e.currentTarget);
    accion(async () => {
      const nuevo = (await gastosApi.crearPresupuesto({ vigencia: Number(d.vigencia), nombre: d.nombre })) as { id: string };
      setElegido(nuevo.id);
    }, 'Presupuesto registrado');
    e.currentTarget.reset();
  };
  const altaRubro = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = datosDeFormulario(e.currentTarget);
    accion(() => gastosApi.crearRubro(actualId, d), 'Rubro registrado');
    e.currentTarget.reset();
  };
  const altaSolicitud = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dto = { ...datosDeFormulario(e.currentTarget), presupuestoId: actualId };
    gastosApi.crearSolicitud(dto).then(async (r) => {
      await queryClient.invalidateQueries({ queryKey: clave });
      navegar(`/gastos/solicitudes/${r.id}`);
    }).catch((err: unknown) => setError(mensajeError(err)));
  };
  const altaModificacion = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = datosDeFormulario(e.currentTarget);
    accion(() => gastosApi.solicitarModificacion(actualId, d), 'Modificación registrada');
    e.currentTarget.reset();
  };
  const altaNivel = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = datosDeFormulario(e.currentTarget);
    accion(() => gastosApi.crearNivel({ ...d, orden: Number(d.orden) }), 'Nivel registrado');
    e.currentTarget.reset();
  };
  const exportar = async () => {
    try { guardarArchivo(await gastosApi.matrizExcel(actualId), 'matriz-presupuestal.xlsx'); } catch (err) { setError(mensajeError(err)); }
  };
  const cerrar = () => accion(() => gastosApi.cerrarPresupuesto(actualId, { conciliado: true, tratamientoCompromisos: 'LIBERAR' }), 'Vigencia cerrada');

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo="Gastos y presupuestos"
        descripcion="Presupuesto por vigencia y rubro, solicitudes de gasto, autorizaciones y ejecución."
        acciones={<>
          <Form.Select aria-label="Vigencia" value={actualId} onChange={(e) => setElegido(e.target.value)} className="w-auto">
            {presupuestos.data?.map((p) => <option key={p.id} value={p.id}>Vigencia {p.vigencia} · {ETIQUETA_ESTADO_PRESUPUESTO[p.estado]}</option>)}
          </Form.Select>
          <Button variant="outline-primary" onClick={() => void exportar()} disabled={!perms.includes('exportar') || !actualId}><i className="bi bi-file-earmark-excel me-2" aria-hidden="true" />Exportar matriz</Button>
          <Button onClick={() => setNueva(!nueva)} disabled={!perms.includes('crear') || !abierto}><i className="bi bi-plus-circle me-2" aria-hidden="true" />Nueva solicitud</Button>
        </>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}

      <Row className="g-3 mb-4">
        <Col sm={6} xl={3}><KpiCard etiqueta="Presupuesto vigente" valor={t?.total ? pesos(t.total.vigente) : '—'} icono="bi-wallet2" detalle={actual ? `Vigencia ${actual.vigencia}` : undefined} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Compromisos pendientes" valor={t?.total ? pesos(t.total.pendiente) : '—'} icono="bi-hourglass-split" detalle={t ? `${t.pendientesAprobacion ?? 0} solicitud(es) por aprobar` : undefined} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Ejecutado" valor={t?.total ? pesos(t.total.ejecutado) : '—'} icono="bi-check2-square" detalle={t?.total ? `${t.total.porcentajeUsado} % usado` : undefined} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Disponible" valor={t?.total ? pesos(t.total.disponible) : '—'} icono="bi-piggy-bank" detalle={t?.alertas?.length ? `${t.alertas.length} rubro(s) en alerta` : 'Sin alertas'} /></Col>
      </Row>

      {nueva && abierto && (
        <Card className="mb-4"><Card.Body>
          <h2 className="h5">Nueva solicitud de gasto</h2>
          <Form onSubmit={altaSolicitud} aria-label="Nueva solicitud de gasto"><Row className="g-3">
            <Col md={4}><Form.Label htmlFor="s-rubro">Rubro</Form.Label><Form.Select id="s-rubro" name="rubroId" required defaultValue=""><option value="" disabled>Seleccione un rubro</option>{hojas.map((r) => <option key={r.id} value={r.id}>{r.codigo} · {r.nombre}</option>)}</Form.Select></Col>
            <Col md={4}><Form.Label htmlFor="s-monto">Importe (COP)</Form.Label><Form.Control id="s-monto" name="monto" required inputMode="decimal" placeholder="1.500.000" /></Col>
            <Col md={4}><Form.Label htmlFor="s-resp">Responsable</Form.Label><Form.Select id="s-resp" name="responsableId" required defaultValue=""><option value="" disabled>Seleccione</option>{catalogos.data?.responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</Form.Select></Col>
            <Col md={12}><Form.Label htmlFor="s-concepto">Concepto</Form.Label><Form.Control id="s-concepto" name="concepto" required minLength={3} maxLength={500} /></Col>
            <Col md={6}><Form.Label htmlFor="s-prov">Proveedor (opcional)</Form.Label><Form.Select id="s-prov" name="proveedorId" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}><option value="">Sin proveedor</option>{proveedores.data?.filter((p) => p.activo).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</Form.Select></Col>
            <Col md={6}><Form.Label htmlFor="s-contrato">Contrato (opcional)</Form.Label><Form.Select id="s-contrato" name="contratoId" defaultValue="" disabled={!proveedorId}><option value="">Sin contrato</option>{proveedorId && contratos.data?.filter((c) => c.estadoEfectivo === 'VIGENTE').map((c) => <option key={c.id} value={c.id}>{c.numero}</option>)}</Form.Select></Col>
            <Col md={12}><Button type="submit">Guardar borrador</Button> <Button variant="link" onClick={() => setNueva(false)}>Cancelar</Button><span className="ms-2 text-body-secondary small">Después adjunte el soporte y envíe a aprobación.</span></Col>
          </Row></Form>
        </Card.Body></Card>
      )}

      <Tabs activeKey={pestana} onSelect={(k) => setPestana(k ?? 'presupuesto')} className="mb-3">
        <Tab eventKey="presupuesto" title="Presupuesto y rubros">
          {!presupuestos.data?.length && <EstadoVacio icono="bi-wallet2" titulo="Aún no hay presupuesto">Cree la vigencia y sus rubros para empezar a controlar el gasto.</EstadoVacio>}
          {actual && (
            <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
              <Badge bg={actual.estado === 'APROBADO' ? 'success' : actual.estado === 'CERRADO' ? 'dark' : 'secondary'}>{ETIQUETA_ESTADO_PRESUPUESTO[actual.estado]}</Badge>
              {actual.estado === 'BORRADOR' && <Button size="sm" onClick={() => accion(() => gastosApi.aprobarPresupuesto(actualId), 'Presupuesto aprobado')} disabled={!perms.includes('aprobar')}>Aprobar presupuesto inicial</Button>}
              {abierto && <Button size="sm" variant="outline-danger" onClick={cerrar} disabled={!perms.includes('aprobar') || conciliacion.data?.cuadra === false}>Cerrar vigencia</Button>}
              {abierto && conciliacion.data && (conciliacion.data.cuadra
                ? <span className="text-success small"><i className="bi bi-check-circle me-1" aria-hidden="true" />Conciliación cuadrada</span>
                : <span className="text-danger small"><i className="bi bi-exclamation-octagon me-1" aria-hidden="true" />La conciliación tiene {conciliacion.data.diferencias.length} diferencia(s)</span>)}
            </div>
          )}
          {perms.includes('editar') && (
            <Card className="mb-3"><Card.Body>
              <h2 className="h5">Nueva vigencia</h2>
              <Form onSubmit={altaPresupuesto} aria-label="Nueva vigencia"><Row className="g-2">
                <Col md={3}><Form.Control aria-label="Año de la vigencia" name="vigencia" type="number" min={2000} max={2100} required placeholder="2027" /></Col>
                <Col md={6}><Form.Control aria-label="Nombre del presupuesto" name="nombre" required minLength={3} placeholder="Presupuesto 2027" /></Col>
                <Col md={3}><Button type="submit" disabled={mutacion.isPending}>Crear vigencia</Button></Col>
              </Row></Form>
            </Card.Body></Card>
          )}
          {perms.includes('editar') && actual?.estado === 'BORRADOR' && (
            <Card className="mb-3"><Card.Body>
              <h2 className="h5">Agregar rubro</h2>
              <Form onSubmit={altaRubro} aria-label="Agregar rubro"><Row className="g-2">
                <Col md={2}><Form.Control aria-label="Código del rubro" name="codigo" required placeholder="1.1" /></Col>
                <Col md={4}><Form.Control aria-label="Nombre del rubro" name="nombre" required minLength={2} placeholder="Vigilancia" /></Col>
                <Col md={3}><Form.Select aria-label="Rubro padre" name="padreId" defaultValue=""><option value="">Sin rubro padre</option>{matriz.data?.rubros.map((r) => <option key={r.id} value={r.id}>{r.codigo} · {r.nombre}</option>)}</Form.Select></Col>
                <Col md={2}><Form.Control aria-label="Presupuesto inicial" name="inicial" inputMode="decimal" placeholder="Inicial (COP)" /></Col>
                <Col md={1}><Button type="submit" disabled={mutacion.isPending}>Agregar</Button></Col>
              </Row></Form>
            </Card.Body></Card>
          )}
          {matriz.data && (
            <Table responsive hover className="align-middle"><caption className="visually-hidden">Matriz presupuestal por rubro</caption>
              <thead><tr><th>Rubro</th><th className="text-end">Inicial</th><th className="text-end">Vigente</th><th className="text-end">Comprometido</th><th className="text-end">Ejecutado</th><th className="text-end">Disponible</th><th>Uso</th></tr></thead>
              <tbody>
                {matriz.data.rubros.map((r) => (
                  <tr key={r.id} className={r.esHoja ? '' : 'table-light fw-semibold'}>
                    <td><span style={{ paddingLeft: `${(r.codigo.split('.').length - 1) * 16}px` }}>{r.codigo} · {r.nombre}</span></td>
                    <td className="text-end">{pesos(r.inicial)}</td><td className="text-end">{pesos(r.vigente)}</td><td className="text-end">{pesos(r.pendiente)}</td><td className="text-end">{pesos(r.ejecutado)}</td><td className="text-end">{pesos(r.disponible)}</td>
                    <td>{r.esHoja ? <><AlertaPresupuestal nivel={r.alerta} /> <span className="small text-body-secondary">{r.porcentajeUsado} %</span></> : <span className="small text-body-secondary">{r.porcentajeUsado} %</span>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="fw-bold"><td>Total</td><td className="text-end">{pesos(matriz.data.total.inicial)}</td><td className="text-end">{pesos(matriz.data.total.vigente)}</td><td className="text-end">{pesos(matriz.data.total.pendiente)}</td><td className="text-end">{pesos(matriz.data.total.ejecutado)}</td><td className="text-end">{pesos(matriz.data.total.disponible)}</td><td /></tr></tfoot>
            </Table>
          )}
          {conciliacion.data && !conciliacion.data.cuadra && (
            <Alert variant="warning"><strong>Diferencias de conciliación</strong><ul className="mb-0">{conciliacion.data.diferencias.map((d, i) => <li key={i}>{d.rubro} · {d.concepto}: {d.detalle}</li>)}</ul></Alert>
          )}
        </Tab>

        <Tab eventKey="solicitudes" title="Solicitudes y aprobación">
          <Form className="row g-2 mb-3" role="search" aria-label="Filtrar solicitudes" onSubmit={(e) => e.preventDefault()}>
            <Col md={4}><Form.Select aria-label="Filtrar por estado" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}><option value="">Todos los estados</option>{ESTADOS_SOLICITUD_GASTO.map((x) => <option key={x} value={x}>{ETIQUETA_ESTADO_SOLICITUD[x]}</option>)}</Form.Select></Col>
          </Form>
          {solicitudes.isError && <Alert variant="danger">{mensajeError(solicitudes.error)}</Alert>}
          {solicitudes.data && !solicitudes.data.length ? <EstadoVacio icono="bi-receipt" titulo="Sin solicitudes">No hay solicitudes para esta vigencia y filtro.</EstadoVacio> : (
            <Table responsive hover className="align-middle"><thead><tr><th>Código</th><th>Concepto</th><th>Rubro</th><th className="text-end">Importe</th><th>Solicitante</th><th>Estado</th></tr></thead><tbody>
              {solicitudes.data?.map((s) => (
                <tr key={s.id}>
                  <td><Link to={`/gastos/solicitudes/${s.id}`}>{s.codigo}</Link></td>
                  <td>{s.concepto}{s.proveedor && <div className="small text-body-secondary">{s.proveedor}{s.contrato ? ` · ${s.contrato}` : ''}</div>}</td>
                  <td>{s.rubro.codigo} · {s.rubro.nombre}</td><td className="text-end">{pesos(s.monto)}</td><td>{s.solicitante ?? '—'}</td>
                  <td><EstadoSolicitudBadge estado={s.estado} /></td>
                </tr>
              ))}
            </tbody></Table>
          )}
        </Tab>

        <Tab eventKey="modificaciones" title="Modificaciones y traslados">
          {perms.includes('editar') && abierto && (
            <Card className="mb-3"><Card.Body>
              <h2 className="h5">Solicitar modificación</h2>
              <Form onSubmit={altaModificacion} aria-label="Solicitar modificación"><Row className="g-2">
                <Col md={2}><Form.Select aria-label="Tipo de modificación" name="tipo" required defaultValue="TRASLADO">{TIPOS_MODIFICACION.map((x) => <option key={x} value={x}>{ETIQUETA_TIPO_MODIFICACION[x]}</option>)}</Form.Select></Col>
                <Col md={3}><Form.Select aria-label="Rubro de origen" name="rubroOrigenId" defaultValue=""><option value="">Rubro de origen (reducción o traslado)</option>{hojas.map((r) => <option key={r.id} value={r.id}>{r.codigo} · {r.nombre}</option>)}</Form.Select></Col>
                <Col md={3}><Form.Select aria-label="Rubro de destino" name="rubroDestinoId" defaultValue=""><option value="">Rubro de destino (adición o traslado)</option>{hojas.map((r) => <option key={r.id} value={r.id}>{r.codigo} · {r.nombre}</option>)}</Form.Select></Col>
                <Col md={2}><Form.Control aria-label="Importe de la modificación" name="importe" required inputMode="decimal" placeholder="Importe" /></Col>
                <Col md={12}><Form.Control aria-label="Motivo de la modificación" name="motivo" required minLength={3} placeholder="Motivo" /></Col>
                <Col md={12}><Button type="submit" disabled={mutacion.isPending}>Registrar modificación</Button></Col>
              </Row></Form>
            </Card.Body></Card>
          )}
          {modificaciones.data && !modificaciones.data.length ? <EstadoVacio icono="bi-arrow-left-right" titulo="Sin modificaciones">Las adiciones, reducciones y traslados aprobados quedan en este historial.</EstadoVacio> : (
            <Table responsive className="align-middle"><thead><tr><th>Tipo</th><th>Origen → destino</th><th className="text-end">Importe</th><th>Motivo</th><th>Estado</th><th /></tr></thead><tbody>
              {modificaciones.data?.map((m) => (
                <tr key={m.id}>
                  <td>{ETIQUETA_TIPO_MODIFICACION[m.tipo]}</td>
                  <td>{m.origen?.codigo ?? '—'} → {m.destino?.codigo ?? '—'}</td>
                  <td className="text-end">{pesos(m.importe)}</td>
                  <td>{m.motivo}{m.motivoDecision && <div className="small text-body-secondary">{m.motivoDecision}</div>}</td>
                  <td><Badge bg={m.estado === 'APROBADA' ? 'success' : m.estado === 'RECHAZADA' ? 'danger' : 'warning'}>{ETIQUETA_ESTADO_MODIFICACION[m.estado]}</Badge></td>
                  <td>{m.estado === 'PENDIENTE' && perms.includes('aprobar') && <>
                    <Button size="sm" variant="outline-success" className="me-1" onClick={() => accion(() => gastosApi.decidirModificacion(m.id, { decision: 'APROBADO' }), 'Modificación aprobada')}>Aprobar</Button>
                    <Button size="sm" variant="outline-danger" onClick={() => setRechazando(m.id)}>Rechazar</Button>
                  </>}</td>
                </tr>
              ))}
            </tbody></Table>
          )}
          {rechazando && (
            <Form aria-label="Rechazar modificación" className="row g-2" onSubmit={(e) => { e.preventDefault(); const motivo = String(new FormData(e.currentTarget).get('motivo') ?? '').trim(); const id = rechazando; setRechazando(null); accion(() => gastosApi.decidirModificacion(id, { decision: 'RECHAZADO', motivo }), 'Modificación rechazada'); }}>
              <Col md={8}><Form.Control aria-label="Motivo del rechazo" name="motivo" required minLength={3} placeholder="Motivo del rechazo" /></Col>
              <Col md={4}><Button type="submit" variant="danger">Confirmar rechazo</Button> <Button variant="link" onClick={() => setRechazando(null)}>Cancelar</Button></Col>
            </Form>
          )}
        </Tab>

        <Tab eventKey="historial" title="Historial">
          {movimientos.isError && <Alert variant="danger">{mensajeError(movimientos.error)}</Alert>}
          {movimientos.data && !movimientos.data.length ? <EstadoVacio icono="bi-clock-history" titulo="Sin movimientos">Los compromisos, ejecuciones, liberaciones y reversos de la vigencia aparecen aquí.</EstadoVacio> : movimientos.data && (
            <Table responsive className="align-middle"><caption className="visually-hidden">Historial de movimientos</caption>
              <thead><tr><th>Fecha</th><th>Movimiento</th><th>Rubro</th><th>Solicitud</th><th className="text-end">Importe</th><th>Referencia o motivo</th><th>Usuario</th></tr></thead>
              <tbody>{movimientos.data.map((m) => (
                <tr key={m.id}>
                  <td>{m.fecha}</td><td>{ETIQUETA_MOVIMIENTO[m.tipo] ?? m.tipo}{m.reversada && <span className="small text-body-secondary"> · reversada</span>}</td>
                  <td>{m.rubro.codigo} · {m.rubro.nombre}</td><td><Link to={`/gastos/solicitudes/${m.solicitudId}`}>{m.solicitud}</Link></td>
                  <td className="text-end">{pesos(m.importe)}</td><td>{m.referencia ?? m.motivo ?? '—'}</td><td>{m.actor ?? '—'}</td>
                </tr>
              ))}</tbody>
            </Table>
          )}
        </Tab>

        <Tab eventKey="niveles" title="Niveles de autorización">
          <p className="text-body-secondary">Quién debe aprobar según el monto. Sin niveles configurados basta una aprobación de quien tenga permiso de aprobar; nadie aprueba su propia solicitud. La matriz definitiva debe validarla ZULU.</p>
          {perms.includes('aprobar') && (
            <Card className="mb-3"><Card.Body>
              <Form onSubmit={altaNivel} aria-label="Agregar nivel"><Row className="g-2">
                <Col md={2}><Form.Control aria-label="Orden del nivel" name="orden" type="number" min={1} max={20} required placeholder="Orden" /></Col>
                <Col md={3}><Form.Control aria-label="Monto desde" name="montoDesde" required inputMode="decimal" placeholder="Monto desde (COP)" /></Col>
                <Col md={4}><Form.Select aria-label="Rol que aprueba" name="rol" required defaultValue=""><option value="" disabled>Rol que aprueba</option>{ROLES.map((r) => <option key={r} value={r}>{ETIQUETA_ROL[r]}</option>)}</Form.Select></Col>
                <Col md={3}><Button type="submit" disabled={mutacion.isPending}>Agregar nivel</Button></Col>
              </Row></Form>
            </Card.Body></Card>
          )}
          {niveles.data && !niveles.data.length ? <EstadoVacio icono="bi-diagram-3" titulo="Sin niveles configurados">Se usa una sola aprobación de quien tenga permiso.</EstadoVacio> : (
            <Table responsive className="align-middle"><thead><tr><th>Orden</th><th>Desde</th><th>Rol</th><th>Estado</th><th /></tr></thead><tbody>
              {niveles.data?.map((n) => (
                <tr key={n.id}><td>{n.orden}</td><td>{pesos(n.montoDesde)}</td><td>{ETIQUETA_ROL[n.rol] ?? n.rol}</td><td>{n.activo ? <Badge bg="success">Activo</Badge> : <Badge bg="secondary">Inactivo</Badge>}</td>
                  <td>{n.activo && perms.includes('aprobar') && <Button size="sm" variant="link" onClick={() => accion(() => gastosApi.desactivarNivel(n.id))}>Desactivar</Button>}</td></tr>
              ))}
            </tbody></Table>
          )}
        </Tab>
      </Tabs>
    </main>
  );
}
