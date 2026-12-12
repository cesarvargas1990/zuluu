import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Row from 'react-bootstrap/Row';
import Table from 'react-bootstrap/Table';
import { Link, useParams } from 'react-router';
import { ErrorApi } from '@/api/cliente';
import { portalApi } from '@/api/portal';
import { Combo } from '@/componentes/Combo';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Boton, Campo, Etiqueta, Tarjeta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { fecha } from '@/paginas/recaudos/formato';
import { SelectorUnidad, SinAcceso } from './comun';
import { useUnidadPortal } from './usePortal';
import { ESTADO_PQRS, hora, TIPO_PQRS } from './etiquetas';

export function PortalPqrs() {
  useTitulo('Mis solicitudes');
  const { yo, unidades, unidadId, setUnidadId } = useUnidadPortal('pqrs');
  const lista = useQuery({ queryKey: ['portal', 'pqrs'], queryFn: portalApi.pqrs });
  const [nueva, setNueva] = useState(false);
  if (yo.isPending) return <p role="status">Cargando…</p>;
  if (unidades.length === 0) return <SinAcceso />;
  return (
    <>
      <PageHeader
        titulo="Peticiones, quejas, reclamos y sugerencias"
        descripcion="Radique una solicitud y siga su estado y las respuestas de la Administración."
        acciones={!nueva && <Boton onClick={() => setNueva(true)}><i className="bi bi-plus-lg me-2" aria-hidden="true" />Nueva solicitud</Boton>}
      />
      {nueva && (
        <FormPqrs unidades={unidades} unidadId={unidadId} setUnidadId={setUnidadId} onCerrar={() => setNueva(false)} />
      )}
      <Card>
        {lista.isPending ? (
          <p role="status" className="p-3 mb-0 text-body-secondary">Cargando solicitudes…</p>
        ) : (lista.data ?? []).length === 0 ? (
          <EstadoVacio icono="bi-chat-left-text" titulo="Aún no ha radicado solicitudes">
            Cuando radique una, la verá aquí con su estado.
          </EstadoVacio>
        ) : (
          <Table responsive hover className="align-middle mb-0">
            <caption className="visually-hidden">Mis solicitudes</caption>
            <thead className="table-light">
              <tr>
                <th scope="col" className="ps-4">Código</th>
                <th scope="col">Tipo</th>
                <th scope="col">Asunto</th>
                <th scope="col">Radicada</th>
                <th scope="col" className="pe-4">Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.data!.map((c) => (
                <tr key={c.id}>
                  <td className="ps-4"><Link to={`/portal/pqrs/${c.id}`}>{c.codigo}</Link></td>
                  <td>{TIPO_PQRS[c.tipo] ?? c.tipo}</td>
                  <td>{c.asunto}</td>
                  <td>{fecha(c.fechaRadicacion)}</td>
                  <td className="pe-4"><Etiqueta tono={c.estado === 'CERRADA' || c.estado === 'RESPONDIDA' ? 'ok' : 'info'}>{ESTADO_PQRS[c.estado] ?? c.estado}</Etiqueta></td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

function FormPqrs({ unidades, unidadId, setUnidadId, onCerrar }: { unidades: ReturnType<typeof useUnidadPortal>['unidades']; unidadId: string; setUnidadId: (id: string) => void; onCerrar: () => void }) {
  const qc = useQueryClient();
  const [tipo, setTipo] = useState('PETICION');
  const [error, setError] = useState<ErrorApi | null>(null);
  const [radicado, setRadicado] = useState<string | null>(null);
  // La clave evita duplicar la solicitud si se reintenta el envío.
  const [clave] = useState(() => crypto.randomUUID());
  const radicar = useMutation({ mutationFn: portalApi.radicarPqrs });

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const f = new FormData(e.currentTarget);
    const datos = { unidadId, tipo, asunto: String(f.get('asunto') ?? ''), descripcion: String(f.get('descripcion') ?? ''), claveIdempotencia: clave };
    try {
      const r = await radicar.mutateAsync(datos);
      setRadicado(r.codigo);
      void qc.invalidateQueries({ queryKey: ['portal'] });
    } catch (err) {
      setError(err instanceof ErrorApi ? err : new ErrorApi(0, 'No se pudo radicar la solicitud.'));
    }
  }

  if (radicado) {
    return (
      <Alerta tono="ok" className="mb-4">
        Su solicitud quedó radicada como <strong>{radicado}</strong>. <Boton variante="secundario" onClick={onCerrar}>Cerrar</Boton>
      </Alerta>
    );
  }
  return (
    <Tarjeta className="mb-4">
      <h2 className="h5 mb-3">Nueva solicitud</h2>
      {error && !error.errores && <Alerta tono="error" className="mb-3">{error.message}</Alerta>}
      <SelectorUnidad unidades={unidades} valor={unidadId} alCambiar={setUnidadId} />
      <Form onSubmit={enviar} noValidate>
        <Row className="g-3">
          <Col md={4}>
            <Form.Group controlId="tipo-pqrs">
              <Form.Label>Tipo</Form.Label>
              <Combo value={tipo} onChange={(e) => setTipo(e.target.value)}>
                {Object.entries(TIPO_PQRS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </Combo>
            </Form.Group>
          </Col>
          <Col md={8}><Campo etiqueta="Asunto" name="asunto" required error={error?.deCampo('asunto')} /></Col>
          <Col xs={12}>
            <Form.Group controlId="descripcion-pqrs">
              <Form.Label>Descripción</Form.Label>
              <Form.Control as="textarea" name="descripcion" rows={4} required isInvalid={!!error?.deCampo('descripcion')} />
              <Form.Control.Feedback type="invalid">{error?.deCampo('descripcion')}</Form.Control.Feedback>
            </Form.Group>
          </Col>
        </Row>
        <div className="d-flex gap-2 mt-4">
          <Boton type="submit" cargando={radicar.isPending}>Radicar</Boton>
          <Boton variante="secundario" type="button" onClick={onCerrar}>Cancelar</Boton>
        </div>
      </Form>
    </Tarjeta>
  );
}

export function PortalPqrsDetalle() {
  const { casoId = '' } = useParams();
  useTitulo('Solicitud');
  const caso = useQuery({ queryKey: ['portal', 'pqrs', casoId], queryFn: () => portalApi.pqrsDetalle(casoId) });
  if (caso.isPending) return <p role="status">Cargando…</p>;
  if (caso.isError) return <Alerta tono="error">No se encontró la solicitud.</Alerta>;
  const c = caso.data;
  return (
    <>
      <PageHeader titulo={`${c.codigo} · ${c.asunto}`} descripcion={`${TIPO_PQRS[c.tipo] ?? c.tipo} · radicada el ${fecha(c.fechaRadicacion)}`} acciones={<Link to="/portal/pqrs" className="btn btn-outline-secondary">Volver</Link>} />
      <Tarjeta className="mb-4">
        <p className="mb-2"><Etiqueta tono="info">{ESTADO_PQRS[c.estado] ?? c.estado}</Etiqueta>{c.fechaVencimiento && <span className="ms-2 small text-body-secondary">Respuesta estimada: {fecha(c.fechaVencimiento)}</span>}</p>
        <p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{c.descripcion}</p>
      </Tarjeta>
      <h2 className="h5 mb-3">Respuestas de la Administración</h2>
      {c.respuestas.length === 0 ? (
        <Card><EstadoVacio icono="bi-hourglass-split" titulo="Aún sin respuesta">La Administración responderá por este medio y por correo.</EstadoVacio></Card>
      ) : (
        c.respuestas.map((r) => (
          <Tarjeta key={r.version} className="mb-3">
            <p className="small text-body-secondary mb-2">{hora(r.fecha)}</p>
            <p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{r.contenido}</p>
          </Tarjeta>
        ))
      )}
      <h2 className="h5 mb-3 mt-4">Historial</h2>
      <Card><ul className="list-group list-group-flush">{c.historial.map((h, i) => (<li key={i} className="list-group-item d-flex justify-content-between"><span>{h.descripcion}</span><span className="small text-body-secondary">{hora(h.fecha)}</span></li>))}</ul></Card>
    </>
  );
}
