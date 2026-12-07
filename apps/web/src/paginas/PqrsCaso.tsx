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
import { Link, useParams } from 'react-router';
import { Combo } from '@/componentes/Combo';
import { documentosApi } from '@/api/documentos';
import { pqrsApi } from '@/api/pqrs';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { datosDeFormulario, mensajeError } from './juridicoEtiquetas';
import { ETIQUETA_CANAL, ETIQUETA_CANAL_RESPUESTA, ETIQUETA_PRIORIDAD_PQRS, ETIQUETA_TIPO_PQRS } from './pqrsEtiquetas';
import { EstadoPqrsBadge, VencimientoPqrsEtiqueta } from './pqrsUi';

export function PqrsCaso() {
  const { casoId = '' } = useParams();
  useTitulo('Solicitud PQRS');
  const { condominioActivo } = useSesion();
  const queryClient = useQueryClient();
  const clave = ['pqrs', condominioActivo?.condominioId] as const;
  const perms = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '08') : [];
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const caso = useQuery({ queryKey: [...clave, 'caso', casoId], queryFn: () => pqrsApi.detalle(casoId) });
  const catalogos = useQuery({ queryKey: [...clave, 'catalogos'], queryFn: documentosApi.catalogos, enabled: perms.includes('aprobar') });

  const mutacion = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: async (r) => {
      setError('');
      const res = r as { estado?: string; mensaje?: string } | undefined;
      setAviso(res?.estado === 'FALLIDA' ? '' : 'Cambio guardado.');
      if (res?.estado === 'FALLIDA') setError(res.mensaje ?? 'No se pudo enviar la respuesta');
      await queryClient.invalidateQueries({ queryKey: clave });
    },
    onError: (e) => { setAviso(''); setError(mensajeError(e)); },
  });

  if (caso.isError) return <main className="container-fluid px-3 px-xl-4 py-4"><Alert variant="danger">{mensajeError(caso.error)}</Alert></main>;
  const c = caso.data;
  if (!c) return <main className="container-fluid px-3 px-xl-4 py-4" aria-busy="true">Cargando solicitud…</main>;
  const abierta = c.estado !== 'CERRADA' && c.estado !== 'ANULADA';
  const enviar = (fn: (d: Record<string, unknown>) => Promise<unknown>) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const datos = datosDeFormulario(form);
    mutacion.mutate(() => fn(datos));
    form.reset();
  };

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader titulo={`${c.codigo} · ${c.asunto}`} descripcion={`${ETIQUETA_TIPO_PQRS[c.tipo]} recibida por ${ETIQUETA_CANAL[c.canal] ?? c.canal}`} acciones={<Link className="btn btn-outline-secondary" to="/pqrs">Volver a PQRS</Link>} />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}
      {abierta && c.vencimiento === 'PROXIMO' && <Alert variant="warning">La solicitud está próxima a vencer.</Alert>}

      <Row className="g-4">
        <Col lg={7}>
          <Card className="mb-4"><Card.Body>
            <div className="d-flex flex-wrap gap-2 mb-3"><EstadoPqrsBadge estado={c.estado} /><VencimientoPqrsEtiqueta estado={c.vencimiento} /><Badge bg="light" text="dark">Prioridad {ETIQUETA_PRIORIDAD_PQRS[c.prioridad] ?? c.prioridad}</Badge></div>
            <p>{c.descripcion}</p>
            <dl className="row mb-0">
              <dt className="col-sm-4">Solicitante</dt><dd className="col-sm-8">{c.solicitanteNombre}{c.solicitanteCorreo ? ` · ${c.solicitanteCorreo}` : ''}</dd>
              <dt className="col-sm-4">Unidad</dt><dd className="col-sm-8">{c.unidad ?? '—'}</dd>
              <dt className="col-sm-4">Radicación</dt><dd className="col-sm-8">{c.fechaRadicacion}</dd>
              <dt className="col-sm-4">Vence</dt><dd className="col-sm-8">{c.fechaVencimiento ?? 'Sin plazo definido'}</dd>
              <dt className="col-sm-4">Responsable</dt><dd className="col-sm-8">{c.responsable ?? 'Sin asignar'}</dd>
              {c.evidenciaCierre && <><dt className="col-sm-4">Evidencia de cierre</dt><dd className="col-sm-8">{c.evidenciaCierre}</dd></>}
            </dl>
            <Link to={`/documentos?expediente=${c.expedienteDigitalId}`}>Documentos de la solicitud</Link>
          </Card.Body></Card>

          <h2 className="h5">Respuestas</h2>
          {!c.respuestas.length ? <p className="text-body-secondary">Aún no hay respuestas registradas.</p> : c.respuestas.map((r) => (
            <Card key={r.id} className="mb-2"><Card.Body>
              <div className="d-flex justify-content-between"><strong>Versión {r.version} · {ETIQUETA_CANAL_RESPUESTA[r.canal] ?? r.canal}</strong>
                <Badge bg={r.estado === 'FALLIDA' ? 'danger' : 'success'}>{r.estado === 'FALLIDA' ? 'Fallida' : r.estado === 'ENVIADA' ? 'Enviada' : 'Registrada'}</Badge></div>
              <p className="mb-1 mt-2">{r.contenido}</p>
              {r.evidencia && <p className="small text-body-secondary mb-0">Evidencia: {r.evidencia}</p>}
              {r.detalle && <p className="small text-danger mb-0">{r.detalle}</p>}
            </Card.Body></Card>
          ))}

          <h2 className="h5 mt-4">Historial</h2>
          <ul className="list-unstyled">
            {c.actuaciones.map((a) => <li key={a.id} className="mb-2"><span className="small text-body-secondary">{a.createdAt.slice(0, 16).replace('T', ' ')}</span> · {a.descripcion}</li>)}
          </ul>
        </Col>

        <Col lg={5}>
          {abierta && perms.includes('aprobar') && (
            <Card className="mb-3"><Card.Body>
              <h2 className="h5">Asignar responsable</h2>
              <Form onSubmit={enviar((d) => pqrsApi.asignar(casoId, d))} aria-label="Asignar responsable">
                <Form.Label htmlFor="p-resp">Responsable</Form.Label>
                <Combo id="p-resp" name="responsableId" required defaultValue=""><option value="" disabled>Seleccione un responsable</option>{catalogos.data?.responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</Combo>
                <Form.Label htmlFor="p-motivo" className="mt-2">Motivo</Form.Label>
                <Form.Control id="p-motivo" name="motivo" required minLength={3} />
                <Button type="submit" className="mt-2" disabled={mutacion.isPending}>Asignar</Button>
                <Form.Text className="d-block">Reasignar no reinicia el plazo.</Form.Text>
              </Form>
            </Card.Body></Card>
          )}
          {abierta && perms.includes('editar') && (
            <>
              <Card className="mb-3"><Card.Body>
                <h2 className="h5">Responder</h2>
                <Form onSubmit={enviar((d) => pqrsApi.responder(casoId, d))} aria-label="Responder solicitud">
                  <Form.Label htmlFor="r-canal">Canal de respuesta</Form.Label>
                  <Combo id="r-canal" name="canal" defaultValue="CORREO"><option value="CORREO">Correo electrónico</option><option value="FISICO">Carta física</option><option value="PRESENCIAL">Presencial</option></Combo>
                  <Form.Label htmlFor="r-contenido" className="mt-2">Respuesta</Form.Label>
                  <Form.Control id="r-contenido" as="textarea" rows={4} name="contenido" required minLength={5} />
                  <Form.Label htmlFor="r-evidencia" className="mt-2">Evidencia (obligatoria si no es correo)</Form.Label>
                  <Form.Control id="r-evidencia" name="evidencia" />
                  <Button type="submit" className="mt-2" disabled={mutacion.isPending}>Enviar respuesta</Button>
                </Form>
              </Card.Body></Card>
              <Card className="mb-3"><Card.Body>
                <h2 className="h5">Registrar nota</h2>
                <Form onSubmit={enviar((d) => pqrsApi.actuacion(casoId, String(d.descripcion)))} aria-label="Registrar nota">
                  <Form.Control aria-label="Nota" as="textarea" rows={2} name="descripcion" required minLength={2} />
                  <Button type="submit" size="sm" className="mt-2" disabled={mutacion.isPending}>Guardar nota</Button>
                </Form>
              </Card.Body></Card>
              {c.estado === 'RESPONDIDA' && (
                <Card className="mb-3"><Card.Body>
                  <h2 className="h5">Cerrar solicitud</h2>
                  <Form onSubmit={enviar((d) => pqrsApi.cerrar(casoId, String(d.evidencia ?? '')))} aria-label="Cerrar solicitud">
                    <Form.Label htmlFor="c-evidencia">Evidencia de comunicación</Form.Label>
                    <Form.Control id="c-evidencia" name="evidencia" required minLength={3} />
                    <Form.Text>Registre la evidencia de comunicación antes de cerrar.</Form.Text><br />
                    <Button type="submit" className="mt-2" disabled={mutacion.isPending}>Cerrar solicitud</Button>
                  </Form>
                </Card.Body></Card>
              )}
            </>
          )}
          {abierta && perms.includes('aprobar') && c.estado !== 'RESPONDIDA' && (
            <Card className="mb-3"><Card.Body>
              <h2 className="h5">Anular</h2>
              <Form onSubmit={enviar((d) => pqrsApi.anular(casoId, String(d.motivo)))} aria-label="Anular solicitud">
                <Form.Control aria-label="Motivo de anulación" name="motivo" required minLength={3} placeholder="Motivo" />
                <Button type="submit" variant="outline-danger" size="sm" className="mt-2" disabled={mutacion.isPending}>Anular solicitud</Button>
              </Form>
            </Card.Body></Card>
          )}
        </Col>
      </Row>
    </main>
  );
}
