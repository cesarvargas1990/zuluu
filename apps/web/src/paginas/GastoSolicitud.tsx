import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { permisosPorDefecto } from '@zulu/shared';
import { useState } from 'react';
import Alert from 'react-bootstrap/Alert';
import Badge from 'react-bootstrap/Badge';
import Button from 'react-bootstrap/Button';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Row from 'react-bootstrap/Row';
import Table from 'react-bootstrap/Table';
import { Link, useParams } from 'react-router';
import { gastosApi } from '@/api/gastos';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { ETIQUETA_MOVIMIENTO, ETIQUETA_ROL, pesos } from './gastosEtiquetas';
import { EstadoSolicitudBadge } from './gastosUi';
import { datosDeFormulario, mensajeError } from './juridicoEtiquetas';

type Motivo = { tipo: 'rechazar' } | { tipo: 'cancelar' } | { tipo: 'reversar'; movimientoId: string };

export function GastoSolicitud() {
  const { solicitudId = '' } = useParams();
  useTitulo('Solicitud de gasto');
  const { condominioActivo, estado } = useSesion();
  const miId = 'yo' in estado ? estado.yo.id : undefined;
  const queryClient = useQueryClient();
  const clave = ['gastos', condominioActivo?.condominioId] as const;
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '02') : [];
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [motivo, setMotivo] = useState<Motivo | null>(null);

  const q = useQuery({ queryKey: [...clave, 'solicitud', solicitudId], queryFn: () => gastosApi.solicitud(solicitudId) });
  const mutacion = useMutation({
    mutationFn: async (x: { fn: () => Promise<unknown>; ok: string }) => { await x.fn(); return x.ok; },
    onSuccess: async (ok) => { setError(''); setAviso(ok); setMotivo(null); await queryClient.invalidateQueries({ queryKey: clave }); },
    onError: (e) => { setAviso(''); setError(mensajeError(e)); },
  });
  const s = q.data;
  if (q.isError) return <main className="container-fluid px-3 py-4"><Alert variant="danger">{mensajeError(q.error)}</Alert></main>;
  if (!s) return <main className="container-fluid px-3 py-4" aria-busy="true">Cargando solicitud…</main>;

  const propia = miId === s.solicitanteId;
  const enCurso = s.estado === 'APROBADO' || s.estado === 'PARCIALMENTE_EJECUTADO';
  const confirmarMotivo = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const texto = String(datosDeFormulario(e.currentTarget).motivo ?? '');
    if (!motivo) return;
    if (motivo.tipo === 'rechazar') mutacion.mutate({ fn: () => gastosApi.decidir(s.id, { decision: 'RECHAZADO', motivo: texto }), ok: 'Solicitud rechazada' });
    else if (motivo.tipo === 'cancelar') mutacion.mutate({ fn: () => gastosApi.cancelar(s.id, texto), ok: 'Solicitud cancelada' });
    else mutacion.mutate({ fn: () => gastosApi.reversar(motivo.movimientoId, texto), ok: 'Reverso registrado' });
  };

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo={`${s.codigo} · ${s.concepto}`}
        descripcion={`Rubro ${s.rubro.codigo} · ${s.rubro.nombre}${s.proveedor ? ` · ${s.proveedor}` : ''}${s.contrato ? ` · contrato ${s.contrato}` : ''}`}
        acciones={<><EstadoSolicitudBadge estado={s.estado} /><Link to="/gastos" className="btn btn-outline-secondary">Volver a gastos</Link></>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}

      <Row className="g-3 mb-4">
        <Col sm={6} xl={3}><KpiCard etiqueta="Importe solicitado" valor={pesos(s.monto)} icono="bi-receipt" detalle={`Solicita ${s.solicitante ?? '—'}`} /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Compromiso pendiente" valor={pesos(s.pendiente)} icono="bi-hourglass-split" /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Ejecutado" valor={pesos(s.ejecutado)} icono="bi-check2-square" /></Col>
        <Col sm={6} xl={3}><KpiCard etiqueta="Disponible del rubro" valor={pesos(s.disponibleRubro)} icono="bi-piggy-bank" detalle="Para decidir con información" /></Col>
      </Row>

      <Card className="mb-4"><Card.Body>
        <h2 className="h5">Acciones</h2>
        <div className="d-flex flex-wrap gap-2">
          {s.estado === 'BORRADOR' && <>
            <Link to={`/documentos?expediente=${s.expedienteDigitalId}`} className="btn btn-outline-primary">Adjuntar soporte ({s.soportes})</Link>
            <Button onClick={() => mutacion.mutate({ fn: () => gastosApi.enviar(s.id), ok: 'Solicitud enviada a aprobación' })} disabled={!perms.includes('crear')}>Enviar a aprobación</Button>
          </>}
          {s.estado === 'PENDIENTE' && <>
            <Button variant="success" onClick={() => mutacion.mutate({ fn: () => gastosApi.decidir(s.id, { decision: 'APROBADO' }), ok: 'Decisión registrada' })} disabled={!perms.includes('aprobar') || propia}>Aprobar</Button>
            <Button variant="outline-danger" onClick={() => setMotivo({ tipo: 'rechazar' })} disabled={!perms.includes('aprobar') || propia}>Rechazar</Button>
            {propia && <span className="align-self-center text-body-secondary small">No puede aprobar su propia solicitud.</span>}
          </>}
          {(s.estado === 'BORRADOR' || s.estado === 'PENDIENTE' || enCurso) && <Button variant="outline-secondary" onClick={() => setMotivo({ tipo: 'cancelar' })} disabled={!perms.includes('editar')}>Cancelar solicitud</Button>}
        </div>
        {enCurso && perms.includes('editar') && (
          <Form className="row g-2 mt-2" aria-label="Registrar ejecución" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; const d = datosDeFormulario(f); mutacion.mutate({ fn: () => gastosApi.ejecutar(s.id, d), ok: 'Ejecución registrada' }); f.reset(); }}>
            <Col md={3}><Form.Control aria-label="Importe a ejecutar" name="importe" required inputMode="decimal" placeholder={`Hasta ${pesos(s.pendiente)}`} /></Col>
            <Col md={4}><Form.Control aria-label="Referencia (factura, comprobante)" name="referencia" maxLength={120} placeholder="Referencia: factura o comprobante" /></Col>
            <Col md={3}><Button type="submit" disabled={mutacion.isPending}>Registrar ejecución</Button></Col>
          </Form>
        )}
        {motivo && (
          <Form className="row g-2 mt-2" aria-label="Indicar motivo" onSubmit={confirmarMotivo}>
            <Col md={8}><Form.Control aria-label="Motivo" name="motivo" required minLength={3} maxLength={1000} placeholder="Motivo" /></Col>
            <Col md={4}><Button type="submit" variant="danger" disabled={mutacion.isPending}>Confirmar</Button> <Button variant="link" onClick={() => setMotivo(null)}>Cancelar</Button></Col>
          </Form>
        )}
      </Card.Body></Card>

      <Row className="g-4">
        <Col lg={5}>
          <h2 className="h5">Autorización</h2>
          {s.niveles.length === 0 ? <p className="text-body-secondary">Aún no se envía a aprobación.</p> : (
            <Table size="sm"><thead><tr><th>Nivel</th><th>Quién aprueba</th><th>Estado</th></tr></thead><tbody>
              {s.niveles.map((n) => <tr key={n.orden}><td>{n.orden}</td><td>{n.rol ? ETIQUETA_ROL[n.rol] ?? n.rol : 'Quien tenga permiso de aprobar'}</td><td>{n.estado === 'APROBADO' ? 'Aprobado' : n.estado === 'ACTUAL' ? 'Esperando decisión' : 'Pendiente'}</td></tr>)}
            </tbody></Table>
          )}
          {s.autorizaciones.length > 0 && <ul className="list-unstyled small">{s.autorizaciones.map((a) => <li key={a.id}><Badge bg={a.decision === 'APROBADO' ? 'success' : 'danger'}>{a.decision === 'APROBADO' ? 'Aprobó' : 'Rechazó'}</Badge> {a.actor ?? '—'}{a.motivo ? ` — ${a.motivo}` : ''}</li>)}</ul>}
          <p className="small"><Link to={`/documentos?expediente=${s.expedienteDigitalId}`}>Abrir soportes de la solicitud ({s.soportes})</Link></p>
        </Col>
        <Col lg={7}>
          <h2 className="h5">Movimientos</h2>
          {s.movimientos.length === 0 ? <p className="text-body-secondary">Sin movimientos: una solicitud pendiente no reserva saldo.</p> : (
            <Table size="sm" responsive><thead><tr><th>Fecha</th><th>Tipo</th><th className="text-end">Importe</th><th>Referencia</th><th /></tr></thead><tbody>
              {s.movimientos.map((m) => (
                <tr key={m.id}><td>{m.fecha}</td><td>{ETIQUETA_MOVIMIENTO[m.tipo]}</td><td className="text-end">{pesos(m.importe)}</td><td>{m.referencia ?? m.motivo ?? '—'}</td>
                  <td>{m.tipo === 'EJECUCION' && !m.reversada && perms.includes('aprobar') && <Button size="sm" variant="link" onClick={() => setMotivo({ tipo: 'reversar', movimientoId: m.id })}>Reversar</Button>}{m.reversada && <span className="small text-body-secondary">Reversada</span>}</td></tr>
              ))}
            </tbody></Table>
          )}
        </Col>
      </Row>
    </main>
  );
}
