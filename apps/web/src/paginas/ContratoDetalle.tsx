import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FRECUENCIAS_OBLIGACION, PARTES_OBLIGACION, permisosPorDefecto } from '@zulu/shared';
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
import { contratosApi } from '@/api/contratos';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/SesionProvider';
import { ETIQUETA_APROBACION, ETIQUETA_FRECUENCIA, ETIQUETA_NOVEDAD, ETIQUETA_OCURRENCIA, ETIQUETA_PARTE, pesos } from './contratosEtiquetas';
import { EstadoContratoBadge, VencimientoContratoEtiqueta } from './contratosUi';
import { datosDeFormulario, mensajeError } from './juridicoEtiquetas';

export function ContratoDetalle() {
  const { contratoId = '' } = useParams();
  useTitulo('Contrato');
  const { condominioActivo } = useSesion();
  const queryClient = useQueryClient();
  const clave = ['contratos', condominioActivo?.condominioId] as const;
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '03') : [];
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [evidencias, setEvidencias] = useState<Record<string, string>>({});

  const q = useQuery({ queryKey: [...clave, 'contrato', contratoId], queryFn: () => contratosApi.detalle(contratoId) });
  const mutacion = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: async () => { setError(''); setAviso('Cambio guardado.'); await queryClient.invalidateQueries({ queryKey: clave }); },
    onError: (e) => { setAviso(''); setError(mensajeError(e)); },
  });

  if (q.isError) return <main className="container-fluid px-3 px-xl-4 py-4"><Alert variant="danger">{mensajeError(q.error)}</Alert></main>;
  const c = q.data;
  if (!c) return <main className="container-fluid px-3 px-xl-4 py-4" aria-busy="true">Cargando contrato…</main>;
  const abierto = c.estado === 'VIGENTE' || c.estado === 'SUSPENDIDO';
  const firmado = c.documentos.some((d) => d.categoria === 'Contrato firmado' && d.versiones > 0);
  const enviar = (fn: (d: Record<string, unknown>) => Promise<unknown>) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = datosDeFormulario(form);
    mutacion.mutate(() => fn(d));
    form.reset();
  };
  const pendientes = c.obligaciones.flatMap((o) => o.ocurrencias).filter((x) => x.estado !== 'CUMPLIDA').length;

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo={`${c.numero} · ${c.proveedor.nombre}`}
        descripcion={c.objeto}
        acciones={<>
          <Link className="btn btn-outline-secondary" to="/contratos">Volver a contratos</Link>
          {c.estado === 'BORRADOR' && perms.includes('aprobar') && <Button onClick={() => mutacion.mutate(() => contratosApi.activar(c.id))} disabled={mutacion.isPending}>Activar contrato</Button>}
        </>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}
      {c.estado === 'BORRADOR' && !firmado && <Alert variant="warning">Adjunte contrato firmado en «Soportes» para poder activar el contrato.</Alert>}

      <Card className="mb-4"><Card.Body>
        <div className="d-flex flex-wrap gap-2 mb-3"><EstadoContratoBadge estado={c.estadoEfectivo} /><Badge bg="light" text="dark">Versión {c.version}</Badge></div>
        <Row>
          <Col md={6}><dl className="row mb-0">
            <dt className="col-sm-5">Valor</dt><dd className="col-sm-7">{pesos(c.valor)}</dd>
            <dt className="col-sm-5">Vigencia</dt><dd className="col-sm-7">{c.fechaInicio} a {c.fechaFin}</dd>
            <dt className="col-sm-5">Preaviso</dt><dd className="col-sm-7">{c.fechaPreaviso ?? 'No definido'}</dd>
          </dl></Col>
          <Col md={6}><dl className="row mb-0">
            <dt className="col-sm-5">Supervisor</dt><dd className="col-sm-7">{c.supervisor?.nombre ?? 'Sin asignar'}</dd>
            <dt className="col-sm-5">Pago</dt><dd className="col-sm-7">{c.condicionesPago ?? '—'}</dd>
            <dt className="col-sm-5">Alertas</dt><dd className="col-sm-7">{c.anticipaciones.join(', ')} días antes</dd>
          </dl></Col>
        </Row>
      </Card.Body></Card>

      <Tabs defaultActiveKey="obligaciones" className="mb-3">
        <Tab eventKey="obligaciones" title="Obligaciones">
          {c.obligaciones.length === 0 && <p className="text-body-secondary">Aún no hay obligaciones registradas.</p>}
          {c.obligaciones.map((o) => (
            <Card key={o.id} className="mb-3"><Card.Body>
              <h3 className="h6">{o.descripcion} <Badge bg="secondary">{ETIQUETA_PARTE[o.parte]}</Badge> <Badge bg="light" text="dark">{ETIQUETA_FRECUENCIA[o.frecuencia]}</Badge></h3>
              <Table size="sm" responsive className="align-middle mb-0"><thead><tr><th>Fecha límite</th><th>Estado</th><th>Evidencia</th><th>Acción</th></tr></thead><tbody>
                {o.ocurrencias.map((x) => (
                  <tr key={x.id}>
                    <td>{x.fechaLimite} {x.estado !== 'CUMPLIDA' && <VencimientoContratoEtiqueta estado={x.vencimiento} />}</td>
                    <td>{ETIQUETA_OCURRENCIA[x.estado]}</td>
                    <td>{x.evidencia ?? '—'}</td>
                    <td>
                      {x.estado !== 'CUMPLIDA' && perms.includes('editar') && (
                        <div className="d-flex gap-2">
                          <Form.Control size="sm" aria-label={`Evidencia ${x.fechaLimite}`} placeholder="Evidencia" value={evidencias[x.id] ?? ''} onChange={(e) => setEvidencias({ ...evidencias, [x.id]: e.target.value })} />
                          <Button size="sm" variant="outline-primary" disabled={(evidencias[x.id] ?? '').trim().length < 5} onClick={() => mutacion.mutate(() => contratosApi.evidencia(x.id, evidencias[x.id]!.trim()))}>Registrar evidencia</Button>
                        </div>
                      )}
                      {x.estado === 'EVIDENCIADA' && <Button size="sm" className="mt-1" disabled={!perms.includes('aprobar')} title={perms.includes('aprobar') ? undefined : 'No tiene permisos para aprobar'} onClick={() => mutacion.mutate(() => contratosApi.aprobarOcurrencia(x.id))}>Aprobar cumplimiento</Button>}
                    </td>
                  </tr>
                ))}
              </tbody></Table>
            </Card.Body></Card>
          ))}
          {abierto && perms.includes('crear') && (
            <Card><Card.Body>
              <h2 className="h5">Agregar obligación</h2>
              <Form onSubmit={enviar((d) => contratosApi.crearObligacion(c.id, d))} aria-label="Agregar obligación"><Row className="g-2">
                <Col md={3}><Form.Select aria-label="Parte responsable" name="parte" defaultValue="PROVEEDOR">{PARTES_OBLIGACION.map((x) => <option key={x} value={x}>{ETIQUETA_PARTE[x]}</option>)}</Form.Select></Col>
                <Col md={4}><Form.Control aria-label="Obligación" name="descripcion" placeholder="Obligación" required minLength={3} /></Col>
                <Col md={2}><Form.Select aria-label="Frecuencia" name="frecuencia" defaultValue="UNICA">{FRECUENCIAS_OBLIGACION.map((x) => <option key={x} value={x}>{ETIQUETA_FRECUENCIA[x]}</option>)}</Form.Select></Col>
                <Col md={3}><Form.Control aria-label="Primera fecha límite" type="date" name="fechaInicio" required /></Col>
                <Col md={12}><Button type="submit" size="sm" disabled={mutacion.isPending}>Agregar obligación</Button></Col>
              </Row></Form>
            </Card.Body></Card>
          )}
        </Tab>

        <Tab eventKey="soportes" title="Soportes y garantías">
          <h2 className="h5">Documentos</h2>
          {c.documentos.length === 0 ? <p className="text-body-secondary">Sin documentos. Adjunte el contrato firmado, pólizas y actas.</p> : (
            <Table size="sm"><thead><tr><th>Documento</th><th>Categoría</th><th>Versiones</th></tr></thead><tbody>{c.documentos.map((d) => <tr key={d.id}><td>{d.nombre}</td><td>{d.categoria}</td><td>{d.versiones}</td></tr>)}</tbody></Table>
          )}
          <Link to={`/documentos?expediente=${c.expedienteDigitalId}`}>Abrir repositorio documental del contrato</Link>
          <h2 className="h5 mt-4">Pólizas y garantías</h2>
          {c.garantias.length === 0 ? <p className="text-body-secondary">Sin garantías registradas.</p> : (
            <Table size="sm" responsive className="align-middle"><thead><tr><th>Tipo</th><th>Número</th><th>Entidad</th><th>Vigencia</th><th>Estado</th><th /></tr></thead><tbody>
              {c.garantias.map((g) => (
                <tr key={g.id}><td>{g.tipo === 'POLIZA' ? 'Póliza' : 'Garantía'}</td><td>{g.numero}</td><td>{g.entidad ?? '—'}</td><td>{g.fechaInicio} a {g.fechaFin}</td>
                  <td><VencimientoContratoEtiqueta estado={g.vencimiento} /> {g.revisada && <Badge bg="success">Revisada</Badge>}</td>
                  <td>{!g.revisada && perms.includes('editar') && <Button size="sm" variant="link" onClick={() => mutacion.mutate(() => contratosApi.revisarGarantia(g.id))}>Marcar revisada</Button>}</td></tr>
              ))}
            </tbody></Table>
          )}
          {c.estado !== 'ARCHIVADO' && perms.includes('crear') && (
            <Form onSubmit={enviar((d) => contratosApi.crearGarantia(c.id, d))} aria-label="Registrar garantía"><Row className="g-2">
              <Col md={2}><Form.Select aria-label="Tipo de garantía" name="tipo" defaultValue="POLIZA"><option value="POLIZA">Póliza</option><option value="GARANTIA">Garantía</option></Form.Select></Col>
              <Col md={2}><Form.Control aria-label="Número de garantía" name="numero" placeholder="Número" required minLength={2} /></Col>
              <Col md={3}><Form.Control aria-label="Entidad" name="entidad" placeholder="Aseguradora o entidad" /></Col>
              <Col md={2}><Form.Control aria-label="Inicio de vigencia" type="date" name="fechaInicio" required /></Col>
              <Col md={2}><Form.Control aria-label="Fin de vigencia" type="date" name="fechaFin" required /></Col>
              <Col md={1}><Button type="submit" size="sm">Registrar</Button></Col>
            </Row></Form>
          )}
        </Tab>

        <Tab eventKey="novedades" title="Novedades y cierre">
          {c.novedades.length === 0 ? <p className="text-body-secondary">Sin novedades registradas.</p> : (
            <Table size="sm" responsive className="align-middle"><thead><tr><th>Fecha</th><th>Tipo</th><th>Motivo</th><th>Aprobación</th><th /></tr></thead><tbody>
              {c.novedades.map((n) => (
                <tr key={n.id}><td>{n.fecha}</td><td>{ETIQUETA_NOVEDAD[n.tipo] ?? n.tipo}</td><td>{n.motivo}</td>
                  <td>{ETIQUETA_APROBACION[n.estadoAprobacion]}{n.versionResultante ? ` · versión ${n.versionResultante}` : ''}</td>
                  <td>{n.estadoAprobacion === 'PENDIENTE' && <>
                    <Button size="sm" disabled={!perms.includes('aprobar')} title={perms.includes('aprobar') ? undefined : 'No tiene permisos para aprobar'} onClick={() => mutacion.mutate(() => contratosApi.aprobarNovedad(n.id))}>Aprobar otrosí</Button>{' '}
                    {perms.includes('aprobar') && <Button size="sm" variant="outline-danger" onClick={() => mutacion.mutate(() => contratosApi.rechazarNovedad(n.id, 'Rechazado por la administración'))}>Rechazar</Button>}
                  </>}</td></tr>
              ))}
            </tbody></Table>
          )}
          {c.estado !== 'ARCHIVADO' && c.estado !== 'BORRADOR' && perms.includes('editar') && (
            <Card className="mb-3"><Card.Body>
              <h2 className="h5">Registrar novedad u otrosí</h2>
              <Form onSubmit={enviar((d) => contratosApi.crearNovedad(c.id, { tipo: d.tipo, motivo: d.motivo, ...(d.tipo === 'OTROSI' ? { cambios: { ...(d.fechaFin ? { fechaFin: d.fechaFin } : {}), ...(d.valor ? { valor: d.valor } : {}) } } : {}) }))} aria-label="Registrar novedad"><Row className="g-2">
                <Col md={3}><Form.Select aria-label="Tipo de novedad" name="tipo" defaultValue="NOVEDAD"><option value="NOVEDAD">Novedad</option><option value="INCUMPLIMIENTO">Incumplimiento</option><option value="OTROSI">Otrosí</option></Form.Select></Col>
                <Col md={3}><Form.Control aria-label="Nueva fecha final (otrosí)" type="date" name="fechaFin" /></Col>
                <Col md={3}><Form.Control aria-label="Nuevo valor (otrosí)" name="valor" placeholder="Nuevo valor" /></Col>
                <Col md={12}><Form.Control aria-label="Motivo o soporte de aprobación" as="textarea" rows={2} name="motivo" required minLength={3} placeholder="Motivo o soporte de aprobación" /></Col>
                <Col md={12}><Button type="submit" size="sm" disabled={mutacion.isPending}>Registrar</Button></Col>
              </Row></Form>
            </Card.Body></Card>
          )}
          {abierto && perms.includes('editar') && (
            <div className="mb-3 d-flex gap-2">
              <Button size="sm" variant="outline-warning" onClick={() => mutacion.mutate(() => contratosApi.estado(c.id, { estado: c.estado === 'VIGENTE' ? 'SUSPENDIDO' : 'VIGENTE', motivo: c.estado === 'VIGENTE' ? 'Suspensión registrada desde la ficha' : 'Reanudación registrada desde la ficha' }))}>{c.estado === 'VIGENTE' ? 'Suspender contrato' : 'Reanudar contrato'}</Button>
            </div>
          )}
          {abierto && perms.includes('aprobar') && (
            <Card className="mb-3"><Card.Body>
              <h2 className="h5">Terminar contrato</h2>
              {pendientes > 0 && <Alert variant="warning">Existen obligaciones pendientes ({pendientes}). Para terminar, registre una excepción motivada.</Alert>}
              <Form onSubmit={enviar((d) => contratosApi.terminar(c.id, d))} aria-label="Terminar contrato"><Row className="g-2">
                <Col md={12}><Form.Control aria-label="Acta o justificación de terminación" name="acta" placeholder="Acta o justificación" required minLength={3} /></Col>
                <Col md={12}><Form.Control aria-label="Excepción motivada" name="excepcion" placeholder="Excepción motivada (solo si hay pendientes)" /></Col>
                <Col md={12}><Button type="submit" variant="outline-danger" size="sm" disabled={mutacion.isPending}>Terminar contrato</Button></Col>
              </Row></Form>
            </Card.Body></Card>
          )}
          {c.estado === 'TERMINADO' && perms.includes('aprobar') && <Button variant="outline-secondary" size="sm" onClick={() => mutacion.mutate(() => contratosApi.archivar(c.id, 'Archivo tras la liquidación'))}>Archivar contrato</Button>}
          {c.actaCierre && <p className="mt-3"><strong>Acta de cierre:</strong> {c.actaCierre}{c.excepcionCierre ? ` · Excepción: ${c.excepcionCierre}` : ''}</p>}
        </Tab>

        <Tab eventKey="historial" title="Historial y alertas">
          <h2 className="h5">Versiones del contrato</h2>
          {c.versiones.length === 0 ? <p className="text-body-secondary">La versión 1 se congela al activar el contrato.</p> : (
            <Table size="sm" responsive><thead><tr><th>Versión</th><th>Valor</th><th>Vigencia</th><th>Preaviso</th></tr></thead><tbody>
              {c.versiones.map((v) => <tr key={v.version}><td>{v.version}</td><td>{pesos(v.valor)}</td><td>{v.fechaInicio} a {v.fechaFin}</td><td>{v.fechaPreaviso ?? '—'}</td></tr>)}
            </tbody></Table>
          )}
          <h2 className="h5 mt-4">Alertas enviadas</h2>
          {c.alertas.length === 0 ? <p className="text-body-secondary">Aún no se han generado alertas.</p> : (
            <Table size="sm" responsive><thead><tr><th>Tipo</th><th>Anticipación</th><th>Resultado</th></tr></thead><tbody>
              {c.alertas.map((a) => <tr key={a.id}><td>{a.tipo}</td><td>{a.diasAntes} días</td><td>{a.estado === 'ENVIADA' ? 'Enviada' : 'Fallida'}{a.detalle ? ` · ${a.detalle}` : ''}</td></tr>)}
            </tbody></Table>
          )}
        </Tab>
      </Tabs>
    </main>
  );
}
