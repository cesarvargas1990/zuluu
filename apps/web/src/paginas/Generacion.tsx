import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AREA_TIPO_DOCUMENTO, ETIQUETA_TIPO_DOCUMENTO, TIPOS_DOCUMENTO, contextosRequeridos, esManual, etiquetaManual, extraerVariables, permisosPorDefecto, type ContextoDocumento, type TipoDocumento } from '@zulu/shared';
import { useRef, useState, type FormEvent } from 'react';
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
import { contratosApi } from '@/api/contratos';
import { generacionApi } from '@/api/generacion';
import { juridicoApi } from '@/api/juridico';
import { membresiasApi } from '@/api/membresias';
import { pqrsApi } from '@/api/pqrs';
import { propietariosApi } from '@/api/propietarios';
import { Combo } from '@/componentes/Combo';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { Editor } from '@/componentes/editor/Editor';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';
import { ETIQUETA_ESTADO_DOC, VARIANTE_ESTADO_DOC } from './generacionEtiquetas';
import { datosDeFormulario, mensajeError } from './juridicoEtiquetas';
import { fecha } from './recaudos/formato';

/** Generación de documentos (REQ-019): documentos, plantillas y firmas autorizadas. */
export function Generacion() {
  useTitulo('Generación de documentos');
  const { condominioActivo } = useSesion();
  const qc = useQueryClient();
  const llave = ['generacion', condominioActivo?.condominioId] as const;
  const rol = condominioActivo?.rol;
  const puede = (tipo: TipoDocumento, accion: string) => !!rol && (permisosPorDefecto(rol, AREA_TIPO_DOCUMENTO[tipo]) as readonly string[]).includes(accion);
  const puedeFirmas = !!rol && (permisosPorDefecto(rol, '01') as readonly string[]).includes('aprobar');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [nuevo, setNuevo] = useState(false);
  const [filtros, setFiltros] = useState<{ tipo?: string; estado?: string; buscar?: string }>({});
  const docs = useQuery({ queryKey: [...llave, 'docs', filtros], queryFn: () => generacionApi.documentos(filtros) });
  const plantillas = useQuery({ queryKey: [...llave, 'plantillas'], queryFn: () => generacionApi.plantillas() });
  const alErrar = (e: unknown) => { setAviso(''); setError(mensajeError(e)); };

  return (
    <main className="container-fluid px-3 px-xl-4 py-4">
      <PageHeader
        titulo="Generación de documentos"
        descripcion="Comunicados, circulares, certificaciones, cartas, respuestas y requerimientos a partir de plantillas con datos del sistema. Todo documento oficial pasa por revisión y aprobación humana."
        acciones={<Button onClick={() => setNuevo(!nuevo)}>{nuevo ? 'Cerrar' : 'Nuevo documento'}</Button>}
      />
      {error && <Alert variant="danger" dismissible onClose={() => setError('')}>{error}</Alert>}
      {aviso && <Alert variant="success" dismissible onClose={() => setAviso('')}>{aviso}</Alert>}
      {nuevo && <FormGenerar plantillas={(plantillas.data ?? []).filter((p) => p.activa && p.versionPublicada && puede(p.tipo, 'crear'))} onError={alErrar} />}
      <Tabs defaultActiveKey="documentos" className="mb-3" mountOnEnter>
        <Tab eventKey="documentos" title="Documentos">
          <Row className="g-2 mb-3" role="search" aria-label="Filtrar documentos">
            <Col md={3}><Combo aria-label="Filtrar por tipo" value={filtros.tipo ?? ''} onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value || undefined })}><option value="">Todos los tipos</option>{TIPOS_DOCUMENTO.map((t) => <option key={t} value={t}>{ETIQUETA_TIPO_DOCUMENTO[t]}</option>)}</Combo></Col>
            <Col md={3}><Combo aria-label="Filtrar por estado" value={filtros.estado ?? ''} onChange={(e) => setFiltros({ ...filtros, estado: e.target.value || undefined })}><option value="">Todos los estados</option>{Object.entries(ETIQUETA_ESTADO_DOC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Combo></Col>
            <Col md={4}><Form.Control aria-label="Buscar documento" placeholder="Código o título" value={filtros.buscar ?? ''} onChange={(e) => setFiltros({ ...filtros, buscar: e.target.value || undefined })} /></Col>
          </Row>
          {docs.data?.length ? (
            <Table responsive hover aria-label="Documentos">
              <thead><tr><th>Código</th><th>Título</th><th>Tipo</th><th>Estado</th><th>Versión</th><th>Elaboró</th><th>Fecha</th></tr></thead>
              <tbody>{docs.data.map((d) => (
                <tr key={d.id}><td><Link to={`/generacion/documentos/${d.id}`}>{d.codigo}</Link></td><td>{d.titulo}</td><td>{d.tipoEtiqueta}</td><td><Badge bg={VARIANTE_ESTADO_DOC[d.estado]}>{ETIQUETA_ESTADO_DOC[d.estado]}</Badge></td><td>{d.version}</td><td>{d.creadoPor ?? '—'}</td><td>{fecha(d.creadoEn)}</td></tr>
              ))}</tbody>
            </Table>
          ) : <EstadoVacio icono="bi-file-earmark-text" titulo="Sin documentos">Genere uno con «Nuevo documento» a partir de una plantilla.</EstadoVacio>}
        </Tab>
        <Tab eventKey="plantillas" title="Plantillas">
          <FormPlantilla tiposEditables={TIPOS_DOCUMENTO.filter((t) => puede(t, 'editar'))} onCreada={async () => { setAviso('Plantilla creada.'); await qc.invalidateQueries({ queryKey: llave }); }} onError={alErrar} />
          {plantillas.data?.length ? (
            <Table responsive hover aria-label="Plantillas">
              <thead><tr><th>Nombre</th><th>Tipo</th><th>Versión publicada</th><th>Origen</th><th>Estado</th></tr></thead>
              <tbody>{plantillas.data.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/generacion/plantillas/${p.id}`}>{p.nombre}</Link>{p.tieneBorrador && <Badge bg="warning" text="dark" className="ms-2">Borrador</Badge>}<div className="small text-body-secondary">{p.descripcion}</div></td>
                  <td>{p.tipoEtiqueta}</td><td>{p.versionPublicada ?? '—'}</td><td>{p.origen === 'MODELO' ? 'Modelo (editable)' : 'Propia'}</td><td>{p.activa ? 'Activa' : 'Desactivada'}</td>
                </tr>
              ))}</tbody>
            </Table>
          ) : <EstadoVacio icono="bi-file-earmark-ruled" titulo="Sin plantillas">No hay plantillas disponibles para su rol.</EstadoVacio>}
        </Tab>
        <Tab eventKey="firmas" title="Firmas autorizadas">
          <Firmas puedeAdministrar={puedeFirmas} onError={alErrar} onAviso={setAviso} />
        </Tab>
      </Tabs>
    </main>
  );
}

const CONTEXTOS: Record<ContextoDocumento, { campo: string; etiqueta: string }> = {
  unidad: { campo: 'unidadId', etiqueta: 'Unidad privada' }, propietario: { campo: 'propietarioId', etiqueta: 'Propietario' }, pqrsCaso: { campo: 'pqrsCasoId', etiqueta: 'PQRS' },
  expedienteJuridico: { campo: 'expedienteJuridicoId', etiqueta: 'Expediente jurídico' }, proveedor: { campo: 'proveedorId', etiqueta: 'Proveedor' }, contrato: { campo: 'contratoId', etiqueta: 'Contrato' },
};

function FormGenerar({ plantillas, onError }: { plantillas: { id: string; nombre: string; tipoEtiqueta: string }[]; onError: (e: unknown) => void }) {
  const nav = useNavigate();
  const [plantillaId, setPlantillaId] = useState('');
  const plantilla = useQuery({ queryKey: ['generacion', 'plantilla', plantillaId], queryFn: () => generacionApi.plantilla(plantillaId), enabled: !!plantillaId });
  const publicada = plantilla.data?.versiones.find((v) => v.estado === 'PUBLICADA');
  const texto = publicada ? `${publicada.asunto}\n${publicada.contenido}` : '';
  const contextos = contextosRequeridos(texto);
  const manuales = extraerVariables(texto).filter(esManual);
  const necesita = (c: ContextoDocumento) => contextos.includes(c);
  const unidades = useQuery({ queryKey: ['generacion', 'ctx', 'unidades'], queryFn: () => propietariosApi.listarUnidades('', 'todos'), enabled: necesita('unidad') });
  const propietarios = useQuery({ queryKey: ['generacion', 'ctx', 'propietarios'], queryFn: () => propietariosApi.listarPropietarios('', 'todos'), enabled: necesita('propietario') });
  const pqrs = useQuery({ queryKey: ['generacion', 'ctx', 'pqrs'], queryFn: () => pqrsApi.listar(), enabled: necesita('pqrsCaso') });
  const juridico = useQuery({ queryKey: ['generacion', 'ctx', 'juridico'], queryFn: () => juridicoApi.listar(), enabled: necesita('expedienteJuridico') });
  const proveedores = useQuery({ queryKey: ['generacion', 'ctx', 'proveedores'], queryFn: () => contratosApi.proveedores(), enabled: necesita('proveedor') });
  const contratos = useQuery({ queryKey: ['generacion', 'ctx', 'contratos'], queryFn: () => contratosApi.listar(), enabled: necesita('contrato') });
  const opciones: Record<ContextoDocumento, { id: string; texto: string }[]> = {
    unidad: (unidades.data ?? []).map((u) => ({ id: u.id, texto: u.codigo })), propietario: (propietarios.data ?? []).map((p) => ({ id: p.id, texto: p.nombre })),
    pqrsCaso: (pqrs.data ?? []).map((c) => ({ id: c.id, texto: `${c.codigo} · ${c.asunto}` })), expedienteJuridico: (juridico.data ?? []).map((x) => ({ id: x.id, texto: `${x.codigo} · ${x.asunto}` })),
    proveedor: (proveedores.data ?? []).map((p) => ({ id: p.id, texto: `${p.nombre} (${p.nit})` })), contrato: (contratos.data ?? []).map((c) => ({ id: c.id, texto: `${c.numero} · ${c.objeto}` })),
  };
  const generar = useMutation({ mutationFn: generacionApi.generar, onSuccess: (r) => nav(`/generacion/documentos/${r.id}`), onError });
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = datosDeFormulario(e.currentTarget); // se lee antes de lanzar la mutación
    const manualesDatos: Record<string, string> = {};
    for (const m of manuales) { const k = m.slice('manual.'.length); const v = d[`manual_${k}`]; if (typeof v === 'string') manualesDatos[k] = v; }
    const ctx: Record<string, string> = {};
    for (const c of contextos) { const campo = CONTEXTOS[c].campo; if (typeof d[campo] === 'string') ctx[campo] = d[campo] as string; }
    generar.mutate({ plantillaId, ...(typeof d.titulo === 'string' ? { titulo: d.titulo } : {}), ...ctx, manuales: manualesDatos });
  };
  return (
    <Card className="mb-3"><Card.Body>
      <h2 className="h5">Nuevo documento</h2>
      <Form aria-label="Nuevo documento" onSubmit={enviar}>
        <Row className="g-2">
          <Col md={5}><Form.Label htmlFor="g-plantilla">Plantilla</Form.Label>
            <Combo id="g-plantilla" value={plantillaId} onChange={(e) => setPlantillaId(e.target.value)} required><option value="">Seleccione la plantilla</option>{plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.tipoEtiqueta}</option>)}</Combo></Col>
          <Col md={7}><Form.Label htmlFor="g-titulo">Título (opcional)</Form.Label><Form.Control id="g-titulo" name="titulo" minLength={3} maxLength={240} /></Col>
          {contextos.map((c) => (
            <Col md={4} key={c}><Form.Label htmlFor={`g-${c}`}>{CONTEXTOS[c].etiqueta}</Form.Label>
              <Combo id={`g-${c}`} name={CONTEXTOS[c].campo} defaultValue=""><option value="">Seleccione</option>{opciones[c].map((o) => <option key={o.id} value={o.id}>{o.texto}</option>)}</Combo></Col>
          ))}
          {manuales.map((m) => { const et = etiquetaManual(m); return (
            <Col md={6} key={m}><Form.Label htmlFor={`g-${m}`}>{et.charAt(0).toUpperCase()}{et.slice(1)}</Form.Label>
              <Form.Control id={`g-${m}`} name={`manual_${m.slice('manual.'.length)}`} as="textarea" rows={2} maxLength={4000} /></Col>
          ); })}
        </Row>
        <p className="text-body-secondary small mt-2 mb-2">Los datos que el sistema no tenga (o a los que usted no tenga acceso) quedan marcados como «[PENDIENTE: …]» para que los verifique antes de aprobar.</p>
        <Button type="submit" disabled={!plantillaId || generar.isPending}>Generar borrador</Button>
      </Form>
    </Card.Body></Card>
  );
}

const CONTENIDO_INICIAL = '# TÍTULO\n\n{{general.ciudad_fecha}}\n\n{{manual.mensaje}}';

function FormPlantilla({ tiposEditables, onCreada, onError }: { tiposEditables: readonly TipoDocumento[]; onCreada: () => Promise<void>; onError: (e: unknown) => void }) {
  const [abierto, setAbierto] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [contenido, setContenido] = useState(CONTENIDO_INICIAL);
  if (!tiposEditables.length) return null;
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = datosDeFormulario(e.currentTarget);
    generacionApi.crearPlantilla(d).then(async () => { form.current?.reset(); setContenido(CONTENIDO_INICIAL); setAbierto(false); await onCreada(); }).catch(onError);
  };
  return (
    <div className="mb-3">
      <Button variant="outline-primary" onClick={() => setAbierto(!abierto)}>{abierto ? 'Cancelar' : 'Nueva plantilla'}</Button>
      {abierto && (
        <Form ref={form} aria-label="Nueva plantilla" className="row g-2 mt-2" onSubmit={enviar}>
          <Col md={4}><Form.Label htmlFor="np-nombre">Nombre</Form.Label><Form.Control id="np-nombre" name="nombre" required minLength={3} /></Col>
          <Col md={3}><Form.Label htmlFor="np-tipo">Tipo</Form.Label><Combo id="np-tipo" name="tipo" required defaultValue={tiposEditables[0]}>{tiposEditables.map((t) => <option key={t} value={t}>{ETIQUETA_TIPO_DOCUMENTO[t]}</option>)}</Combo></Col>
          <Col md={5}><Form.Label htmlFor="np-asunto">Asunto</Form.Label><Form.Control id="np-asunto" name="asunto" required defaultValue="{{manual.asunto}}" /></Col>
          <Col md={12}><div id="np-contenido-rotulo" className="form-label">Contenido</div><Editor id="np-contenido" rotulo="np-contenido-rotulo" valor={contenido} alCambiar={setContenido} /><input type="hidden" name="contenido" value={contenido} /></Col>
          <Col md={12}><Button type="submit">Crear plantilla</Button><span className="text-body-secondary small ms-3">Después podrá editarla con el panel de variables y publicarla.</span></Col>
        </Form>
      )}
    </div>
  );
}

function Firmas({ puedeAdministrar, onError, onAviso }: { puedeAdministrar: boolean; onError: (e: unknown) => void; onAviso: (m: string) => void }) {
  const qc = useQueryClient();
  const firmas = useQuery({ queryKey: ['generacion', 'firmas'], queryFn: generacionApi.firmas });
  const miembros = useQuery({ queryKey: ['generacion', 'miembros'], queryFn: membresiasApi.listar, enabled: puedeAdministrar });
  const [vista, setVista] = useState<string | null>(null);
  const [imagen, setImagen] = useState('');
  const refrescar = () => qc.invalidateQueries({ queryKey: ['generacion', 'firmas'] });
  const leerImagen = (f?: File) => {
    if (!f) return setImagen('');
    const r = new FileReader();
    r.onload = () => setImagen(String(r.result));
    r.readAsDataURL(f);
  };
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = datosDeFormulario(form);
    generacionApi.registrarFirma({ ...d, imagen }).then(async () => { form.reset(); setImagen(''); onAviso('Firma registrada.'); await refrescar(); }).catch(onError);
  };
  return (
    <>
      <p className="text-body-secondary">La firma se estampa solo cuando esa misma persona aprueba un documento. Cada persona tiene una firma activa; registrar otra reemplaza la anterior.</p>
      {puedeAdministrar && (
        <Form aria-label="Registrar firma" className="row g-2 mb-3" onSubmit={enviar}>
          <Col md={4}><Form.Label htmlFor="f-usuario">Persona</Form.Label><Combo id="f-usuario" name="usuarioId" required defaultValue=""><option value="">Seleccione la persona</option>{(miembros.data ?? []).filter((m) => m.activo && m.usuario.activo).map((m) => <option key={m.usuario.id} value={m.usuario.id}>{m.usuario.nombre} · {m.usuario.email}</option>)}</Combo></Col>
          <Col md={3}><Form.Label htmlFor="f-nombre">Nombre en la firma</Form.Label><Form.Control id="f-nombre" name="nombre" required minLength={3} /></Col>
          <Col md={3}><Form.Label htmlFor="f-cargo">Cargo</Form.Label><Form.Control id="f-cargo" name="cargo" required minLength={2} /></Col>
          <Col md={4}><Form.Label htmlFor="f-img">Imagen (PNG o JPEG, máx. 150 KB)</Form.Label><Form.Control id="f-img" type="file" accept="image/png,image/jpeg" onChange={(e) => leerImagen((e.target as HTMLInputElement).files?.[0])} /></Col>
          <Col md="auto" className="align-self-end"><Button type="submit" disabled={!imagen}>Registrar firma</Button></Col>
        </Form>
      )}
      {firmas.data?.length ? (
        <Table responsive aria-label="Firmas">
          <thead><tr><th>Persona</th><th>Nombre</th><th>Cargo</th><th>Estado</th><th /></tr></thead>
          <tbody>{firmas.data.map((f) => (
            <tr key={f.id}><td>{f.usuario ?? '—'}</td><td>{f.nombre}</td><td>{f.cargo}</td><td>{f.activa ? 'Activa' : 'Inactiva'}</td>
              <td className="text-nowrap">
                {puedeAdministrar && <Button size="sm" variant="outline-secondary" className="me-1" onClick={() => void generacionApi.imagenFirma(f.id).then((r) => setVista(r.imagen)).catch(onError)}>Ver imagen</Button>}
                {puedeAdministrar && f.activa && <Button size="sm" variant="outline-danger" onClick={() => void generacionApi.inactivarFirma(f.id).then(async () => { onAviso('Firma inactivada.'); await refrescar(); }).catch(onError)}>Inactivar</Button>}
              </td></tr>
          ))}</tbody>
        </Table>
      ) : <EstadoVacio icono="bi-pen" titulo="Sin firmas">Aún no hay firmas autorizadas registradas.</EstadoVacio>}
      {vista && <Card className="mt-2"><Card.Body><img src={vista} alt="Firma autorizada" style={{ maxHeight: 80 }} /><Button size="sm" variant="link" onClick={() => setVista(null)}>Ocultar</Button></Card.Body></Card>}
    </>
  );
}
