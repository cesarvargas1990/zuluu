import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AREA_TIPO_DOCUMENTO, CATALOGO_VARIABLES, ETIQUETA_MODULO_VARIABLE, extraerVariables, permisosPorDefecto, renderizar, variablesDesconocidas, type ModuloVariable } from '@zulu/shared';
import { useRef, useState } from 'react';
import Alert from 'react-bootstrap/Alert';
import Badge from 'react-bootstrap/Badge';
import Button from 'react-bootstrap/Button';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Row from 'react-bootstrap/Row';
import Table from 'react-bootstrap/Table';
import { Link, useParams } from 'react-router';
import { generacionApi } from '@/api/generacion';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { ETIQUETA_ESTADO_VERSION } from './generacionEtiquetas';
import { mensajeError } from './juridicoEtiquetas';
import { fecha } from './recaudos/formato';

/** Editor de plantilla: texto con variables agrupadas por módulo, vista previa con ejemplos y versionado. */
export function GeneracionPlantilla() {
  const { id = '' } = useParams();
  useTitulo('Plantilla de documento');
  const { condominioActivo } = useSesion();
  const qc = useQueryClient();
  const rol = condominioActivo?.rol;
  const pl = useQuery({ queryKey: ['generacion', 'plantilla', id], queryFn: () => generacionApi.plantilla(id) });
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [asunto, setAsunto] = useState<string | null>(null);
  const [contenido, setContenido] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const p = pl.data;
  const borrador = p?.versiones.find((v) => v.estado === 'BORRADOR');
  const publicada = p?.versiones.find((v) => v.estado === 'PUBLICADA');
  const puede = (a: string) => !!p && !!rol && (permisosPorDefecto(rol, AREA_TIPO_DOCUMENTO[p.tipo]) as readonly string[]).includes(a);
  const refrescar = () => Promise.all([qc.invalidateQueries({ queryKey: ['generacion', 'plantilla', id] }), qc.invalidateQueries({ queryKey: ['generacion', 'plantillas'] })]);
  const ejecutar = useMutation({
    mutationFn: async (f: () => Promise<unknown>) => { await f(); },
    onSuccess: async () => { setError(''); setAsunto(null); setContenido(null); await refrescar(); },
    onError: (e) => { setAviso(''); setError(mensajeError(e)); },
  });
  if (!p) return <main className="container-fluid px-3 py-4">{pl.isError ? <Alert variant="danger">Plantilla no encontrada.</Alert> : 'Cargando…'}</main>;

  const editable = !!borrador && puede('editar');
  const asuntoActual = asunto ?? borrador?.asunto ?? publicada?.asunto ?? '';
  const contenidoActual = contenido ?? borrador?.contenido ?? publicada?.contenido ?? '';
  const desconocidas = variablesDesconocidas(`${asuntoActual}\n${contenidoActual}`);
  const insertar = (clave: string) => {
    const t = area.current; const marca = `{{${clave}}}`;
    const ini = t?.selectionStart ?? contenidoActual.length; const fin = t?.selectionEnd ?? ini;
    setContenido(contenidoActual.slice(0, ini) + marca + contenidoActual.slice(fin));
    requestAnimationFrame(() => { t?.focus(); t?.setSelectionRange(ini + marca.length, ini + marca.length); });
  };
  const ejemplos: Record<string, string> = Object.fromEntries(CATALOGO_VARIABLES.map((v) => [v.clave, v.ejemplo]));
  for (const c of extraerVariables(contenidoActual)) if (c.startsWith('manual.') && !(c in ejemplos)) ejemplos[c] = `[${c.slice(7).replace(/_/g, ' ')}]`;
  const vista = renderizar(contenidoActual, ejemplos).texto;
  const modulos = [...new Set(CATALOGO_VARIABLES.map((v) => v.modulo))] as ModuloVariable[];

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader titulo={p.nombre} descripcion={`${p.tipoEtiqueta} · ${p.origen === 'MODELO' ? 'Modelo editable' : 'Propia'} · ${p.activa ? 'Activa' : 'Desactivada'}`} acciones={<Link to="/generacion" className="btn btn-outline-secondary">Volver</Link>} />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}
      <Alert variant="info" className="small">Los modelos precargados son un punto de partida redactado sin validación jurídica: revíselos y ajústelos a su reglamento antes de publicarlos.</Alert>
      <Row className="g-3">
        <Col lg={8}>
          <Card className="mb-3"><Card.Body>
            <div className="mb-2">{borrador ? <Badge bg="warning" text="dark">Editando borrador v{borrador.numero}</Badge> : <Badge bg="success">Publicada v{publicada?.numero ?? '—'} (solo lectura)</Badge>}</div>
            <Form.Label htmlFor="p-asunto">Asunto</Form.Label>
            <Form.Control id="p-asunto" value={asuntoActual} readOnly={!editable} onChange={(e) => setAsunto(e.target.value)} />
            <Form.Label htmlFor="p-contenido" className="mt-2">Contenido (líneas con «#» son títulos, «- » viñetas)</Form.Label>
            <Form.Control id="p-contenido" as="textarea" ref={area} rows={16} value={contenidoActual} readOnly={!editable} onChange={(e) => setContenido(e.target.value)} spellCheck lang="es" />
            {desconocidas.length > 0 && <Alert variant="danger" className="mt-2 mb-0">Variables que no existen: {desconocidas.join(', ')}</Alert>}
            <div className="d-flex flex-wrap gap-2 mt-3">
              {editable && <Button disabled={ejecutar.isPending || desconocidas.length > 0} onClick={() => ejecutar.mutate(() => generacionApi.guardarBorrador(id, { asunto: asuntoActual, contenido: contenidoActual }))}>Guardar borrador</Button>}
              {editable && puede('aprobar') && <Button variant="success" disabled={ejecutar.isPending || desconocidas.length > 0} onClick={() => ejecutar.mutate(async () => { await generacionApi.guardarBorrador(id, { asunto: asuntoActual, contenido: contenidoActual }); await generacionApi.publicar(id); setAviso('Versión publicada.'); })}>Publicar versión</Button>}
              {!borrador && puede('editar') && <Button variant="outline-primary" disabled={ejecutar.isPending} onClick={() => ejecutar.mutate(() => generacionApi.nuevaVersion(id))}>Editar (nueva versión)</Button>}
              {puede('aprobar') && <Button variant="outline-secondary" disabled={ejecutar.isPending} onClick={() => ejecutar.mutate(() => generacionApi.activar(id, !p.activa))}>{p.activa ? 'Desactivar' : 'Activar'}</Button>}
            </div>
          </Card.Body></Card>
          <Card className="mb-3"><Card.Body>
            <h2 className="h6">Vista previa con datos de ejemplo</h2>
            <pre className="mb-0" style={{ whiteSpace: 'pre-wrap' }} aria-label="Vista previa">{vista}</pre>
          </Card.Body></Card>
          <h2 className="h6">Versiones</h2>
          <Table size="sm" responsive aria-label="Versiones de la plantilla">
            <thead><tr><th>Versión</th><th>Estado</th><th>Creó</th><th>Publicó</th><th>Fecha</th></tr></thead>
            <tbody>{p.versiones.map((v) => <tr key={v.id}><td>{v.numero}</td><td>{ETIQUETA_ESTADO_VERSION[v.estado]}</td><td>{v.creadoPor ?? '—'}</td><td>{v.publicadaPor ?? '—'}</td><td>{fecha(v.publicadaEn ?? v.creadoEn)}</td></tr>)}</tbody>
          </Table>
        </Col>
        <Col lg={4}>
          <Card><Card.Body>
            <h2 className="h6">Variables por módulo</h2>
            <p className="small text-body-secondary">{editable ? 'Haga clic para insertar en el cursor.' : 'Cree una nueva versión para editar.'} Use {'{{manual.nombre}}'} para datos que se piden al generar.</p>
            {modulos.map((m) => (
              <details key={m} className="mb-2">
                <summary>{ETIQUETA_MODULO_VARIABLE[m]}</summary>
                <ul className="list-unstyled ms-2 mb-0">{CATALOGO_VARIABLES.filter((v) => v.modulo === m).map((v) => (
                  <li key={v.clave}><Button variant="link" size="sm" className="p-0 text-start" disabled={!editable} onClick={() => insertar(v.clave)} title={`Ejemplo: ${v.ejemplo}`}>{v.etiqueta}{v.sensible ? ' (sensible)' : ''}</Button></li>
                ))}</ul>
              </details>
            ))}
          </Card.Body></Card>
        </Col>
      </Row>
    </main>
  );
}
