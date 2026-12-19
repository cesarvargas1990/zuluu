import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Row from 'react-bootstrap/Row';
import Table from 'react-bootstrap/Table';
import Tab from 'react-bootstrap/Tab';
import Tabs from 'react-bootstrap/Tabs';
import { NOMBRE_PERFIL_PORTAL, PERFILES_PORTAL, TIPOS_COMUNICADO, type PerfilPortal } from '@zulu/shared';
import { ErrorApi } from '@/api/cliente';
import { portalAdminApi, type MedioPago } from '@/api/portal';
import { propietariosApi } from '@/api/propietarios';
import { Combo } from '@/componentes/Combo';
import { compararUnidades } from '@/componentes/useOrden';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Boton, Campo, Etiqueta, Tarjeta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { fecha } from '@/paginas/recaudos/formato';
import { useSesion } from '@/sesion/useSesion';
import { TIPO_COMUNICADO, hora } from './portal/etiquetas';

export function PortalAdmin() {
  useTitulo('Portal de propietarios');
  const { condominioActivo } = useSesion();
  const puedeCrear = condominioActivo?.rol === 'ADMINISTRADOR' || condominioActivo?.rol === 'ASISTENTE';
  return (
    <>
      <PageHeader
        titulo="Portal de propietarios"
        descripcion="Dé acceso a propietarios, arrendatarios y residentes, publique comunicados y configure los medios de pago que verán."
      />
      <Tabs defaultActiveKey="accesos" mountOnEnter className="mb-4">
        <Tab eventKey="accesos" title="Accesos"><Accesos puedeCrear={puedeCrear} /></Tab>
        <Tab eventKey="visitantes" title="Visitantes"><Visitantes /></Tab>
        <Tab eventKey="comunicados" title="Comunicados"><Comunicados puedeCrear={puedeCrear} /></Tab>
        <Tab eventKey="medios" title="Medios de pago"><Medios puedeCrear={puedeCrear} /></Tab>
      </Tabs>
    </>
  );
}

function Accesos({ puedeCrear }: { puedeCrear: boolean }) {
  const qc = useQueryClient();
  const lista = useQuery({ queryKey: ['portal-admin', 'accesos'], queryFn: portalAdminApi.accesos });
  const unidades = useQuery({ queryKey: ['portal-admin', 'unidades'], queryFn: () => propietariosApi.listarUnidades('', 'activas') });
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cambiar = useMutation({
    mutationFn: (v: { id: string; activo: boolean }) => portalAdminApi.cambiarAcceso(v.id, v.activo),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['portal-admin'] }),
    onError: (e) => setError(e instanceof ErrorApi ? e.message : 'No se pudo cambiar el acceso.'),
  });

  return (
    <>
      {aviso && <Alerta tono="ok" className="mb-3">{aviso}</Alerta>}
      {error && <Alerta tono="error" className="mb-3">{error}</Alerta>}
      {puedeCrear && !creando && (
        <div className="mb-3"><Boton onClick={() => { setCreando(true); setAviso(null); }}><i className="bi bi-person-plus me-2" aria-hidden="true" />Dar acceso al portal</Boton></div>
      )}
      {creando && (
        <FormAcceso
          unidades={unidades.data ?? []}
          onCerrar={() => setCreando(false)}
          onListo={(msg) => { setCreando(false); setAviso(msg); void qc.invalidateQueries({ queryKey: ['portal-admin'] }); }}
        />
      )}
      <Card>
        {(lista.data ?? []).length === 0 ? (
          <EstadoVacio icono="bi-person-badge" titulo="Aún no hay accesos">Dé acceso a un propietario para que consulte su cuenta, radique solicitudes y reserve zonas.</EstadoVacio>
        ) : (
          <Table responsive className="align-middle mb-0">
            <caption className="visually-hidden">Accesos al portal</caption>
            <thead className="table-light"><tr><th scope="col" className="ps-4">Persona</th><th scope="col">Perfil</th><th scope="col">Unidad</th><th scope="col">Estado</th><th scope="col" className="pe-4"><span className="visually-hidden">Acciones</span></th></tr></thead>
            <tbody>
              {lista.data!.map((a) => (
                <tr key={a.id}>
                  <td className="ps-4"><span className="d-block fw-semibold">{a.nombre}</span><span className="small text-body-secondary">{a.email}</span></td>
                  <td>{NOMBRE_PERFIL_PORTAL[a.perfil]}</td><td>{a.unidad}</td>
                  <td>{!a.activo ? <Etiqueta tono="info">Revocado</Etiqueta> : a.invitacionPendiente ? <Etiqueta tono="aviso">Invitación pendiente</Etiqueta> : <Etiqueta tono="ok">Activo</Etiqueta>}</td>
                  <td className="pe-4 text-end">
                    {puedeCrear && <Boton variante="secundario" aria-label={`${a.activo ? 'Revocar' : 'Reactivar'} el acceso de ${a.nombre} a ${a.unidad}`} disabled={cambiar.isPending} onClick={() => cambiar.mutate({ id: a.id, activo: !a.activo })}>{a.activo ? 'Revocar' : 'Reactivar'}</Boton>}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

/** Código de la unidad y sus propietarios vigentes (validados o no): «101-1 · Nombre». */
function etiquetaUnidad(u: Awaited<ReturnType<typeof propietariosApi.listarUnidades>>[number]) {
  const nombres = [...new Set(u.titularidades.map((t) => t.propietario.nombre))];
  return nombres.length ? `${u.codigo} · ${nombres.join(', ')}` : u.codigo;
}

function FormAcceso({ unidades, onCerrar, onListo }: { unidades: Awaited<ReturnType<typeof propietariosApi.listarUnidades>>; onCerrar: () => void; onListo: (m: string) => void }) {
  const [unidadId, setUnidadId] = useState('');
  const [perfil, setPerfil] = useState<PerfilPortal>('PROPIETARIO');
  const [propietarioId, setPropietarioId] = useState('');
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<ErrorApi | null>(null);
  const crear = useMutation({ mutationFn: portalAdminApi.crearAcceso });
  const unidad = unidades.find((u) => u.id === unidadId);
  const titulares = (unidad?.titularidades ?? []).filter((t) => t.estado === 'VALIDADO');

  /** Al elegir unidad, perfil o titular se llenan nombre y correo del propietario (solo para ese perfil). */
  function proponer(idUnidad: string, nuevoPerfil: PerfilPortal, idPropietario = '') {
    const todas = unidades.find((u) => u.id === idUnidad)?.titularidades ?? [];
    const validadas = todas.filter((t) => t.estado === 'VALIDADO');
    // Sin titular validado se muestran los datos del registrado, pero no se puede otorgar como propietario.
    const t = validadas.find((x) => x.propietario.id === idPropietario) ?? validadas[0] ?? todas[0];
    const p = nuevoPerfil === 'PROPIETARIO' ? t?.propietario : undefined;
    setPropietarioId(p && t?.estado === 'VALIDADO' ? p.id : '');
    setNombre(p?.nombre ?? '');
    setEmail(p?.correo ?? '');
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const r = await crear.mutateAsync({ nombre: nombre.trim(), email: email.trim(), perfil, unidadId, propietarioId: perfil === 'PROPIETARIO' ? propietarioId || undefined : undefined });
      onListo(r.correoEnviado ? 'Acceso creado. Se envió la invitación por correo para definir la contraseña.' : 'Acceso otorgado a un usuario existente.');
    } catch (err) {
      setError(err instanceof ErrorApi ? err : new ErrorApi(0, 'No se pudo otorgar el acceso.'));
    }
  }
  return (
    <Tarjeta className="mb-4">
      <h2 className="h5 mb-3">Dar acceso al portal</h2>
      {error && !error.errores && <Alerta tono="error" className="mb-3">{error.message}</Alerta>}
      <Form onSubmit={enviar} noValidate>
        <Row className="g-3">
          <Col md={4}>
            <Form.Group controlId="acc-unidad"><Form.Label>Unidad</Form.Label>
              <Combo value={unidadId} onChange={(e) => { setUnidadId(e.target.value); proponer(e.target.value, perfil); }}>
                <option value="">Seleccione…</option>
                {[...unidades].sort((a, b) => compararUnidades(a.codigo, b.codigo)).map((u) => <option key={u.id} value={u.id}>{etiquetaUnidad(u)}</option>)}
              </Combo>
              {error?.deCampo('unidadId') && <div className="text-danger small">{error.deCampo('unidadId')}</div>}
            </Form.Group>
          </Col>
          <Col md={4}>
            <Form.Group controlId="acc-perfil"><Form.Label>Perfil</Form.Label>
              <Combo value={perfil} onChange={(e) => { const nuevo = e.target.value as PerfilPortal; setPerfil(nuevo); proponer(unidadId, nuevo); }}>
                {PERFILES_PORTAL.map((p) => <option key={p} value={p}>{NOMBRE_PERFIL_PORTAL[p]}</option>)}
              </Combo>
            </Form.Group>
          </Col>
          {perfil === 'PROPIETARIO' && (
            <Col md={4}>
              <Form.Group controlId="acc-prop"><Form.Label>Titular de la unidad</Form.Label>
                <Combo value={propietarioId} disabled={!unidadId} onChange={(e) => proponer(unidadId, perfil, e.target.value)}>
                  <option value="">{titulares.length ? 'Seleccione…' : 'Sin titulares validados'}</option>
                  {titulares.map((t) => <option key={t.id} value={t.propietario.id}>{t.propietario.nombre}</option>)}
                </Combo>
              </Form.Group>
            </Col>
          )}
          <Col md={6}><Campo etiqueta="Nombre completo" value={nombre} onChange={(e) => setNombre(e.target.value)} error={error?.deCampo('nombre')} /></Col>
          <Col md={6}><Campo etiqueta="Correo electrónico" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error?.deCampo('email')} ayuda={perfil === 'PROPIETARIO' && unidadId && nombre && !email ? 'El propietario no tiene correo registrado: escríbalo aquí.' : 'A este correo llegará la invitación para crear su contraseña.'} /></Col>
        </Row>
        <div className="d-flex gap-2 mt-4"><Boton type="submit" cargando={crear.isPending}>Otorgar acceso</Boton><Boton variante="secundario" type="button" onClick={onCerrar}>Cancelar</Boton></div>
      </Form>
    </Tarjeta>
  );
}

/** Visitantes que registraron los propietarios: quién, para qué unidad y cuándo (solo lectura). */
function Visitantes() {
  const [unidadId, setUnidadId] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const unidades = useQuery({ queryKey: ['portal-admin', 'unidades'], queryFn: () => propietariosApi.listarUnidades('', 'activas') });
  const lista = useQuery({ queryKey: ['portal-admin', 'visitantes', unidadId, desde, hasta], queryFn: () => portalAdminApi.visitantes({ unidadId, desde, hasta }) });
  return (
    <Tarjeta>
      <h2 className="h5 mb-3">Visitantes registrados</h2>
      <Row className="g-3 mb-3">
        <Col md={4}><Form.Group controlId="vis-unidad"><Form.Label>Unidad</Form.Label>
          <Combo value={unidadId} onChange={(e) => setUnidadId(e.target.value)}>
            <option value="">Todas</option>
            {[...(unidades.data ?? [])].sort((a, b) => compararUnidades(a.codigo, b.codigo)).map((u) => <option key={u.id} value={u.id}>{u.codigo}</option>)}
          </Combo></Form.Group></Col>
        <Col md={4}><Campo etiqueta="Visita desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></Col>
        <Col md={4}><Campo etiqueta="Visita hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></Col>
      </Row>
      {lista.isError && <Alerta tono="error">No se pudo cargar la lista de visitantes.</Alerta>}
      {lista.data && !lista.data.length ? <EstadoVacio icono="bi-person-badge" titulo="Sin visitantes">No hay visitantes registrados con esos filtros.</EstadoVacio> : (
        <Table responsive hover className="align-middle mb-0">
          <caption className="visually-hidden">Visitantes registrados por los propietarios</caption>
          <thead><tr><th>Visita</th><th>Unidad</th><th>Visitante</th><th>Placa</th><th>Registrado por</th><th>Estado</th></tr></thead>
          <tbody>{lista.data?.map((v) => (
            <tr key={v.id}>
              <td className="text-nowrap">{fecha(v.fechaVisita)}</td>
              <td>{v.unidad}</td>
              <td><span className="d-block fw-semibold">{v.nombre}</span><span className="small text-body-secondary">{[v.documento, v.motivo].filter(Boolean).join(' · ')}</span></td>
              <td>{v.placa ?? '—'}</td>
              <td><span className="d-block">{v.registradoPor}</span><span className="small text-body-secondary">{v.registradoPorEmail} · el {hora(v.registradoEn)}</span></td>
              <td><Etiqueta tono={v.estado === 'AUTORIZADA' ? 'ok' : 'aviso'}>{v.estado === 'AUTORIZADA' ? 'Autorizada' : 'Cancelada'}</Etiqueta></td>
            </tr>
          ))}</tbody>
        </Table>
      )}
    </Tarjeta>
  );
}

function Comunicados({ puedeCrear }: { puedeCrear: boolean }) {
  const qc = useQueryClient();
  const lista = useQuery({ queryKey: ['portal-admin', 'comunicados'], queryFn: portalAdminApi.comunicados });
  const [tipo, setTipo] = useState('COMUNICADO');
  const [error, setError] = useState<ErrorApi | null>(null);
  const [ok, setOk] = useState(false);
  const publicar = useMutation({ mutationFn: portalAdminApi.publicar });
  const anular = useMutation({ mutationFn: (id: string) => portalAdminApi.anular(id, 'Retirado por la Administración'), onSuccess: () => void qc.invalidateQueries({ queryKey: ['portal-admin'] }) });

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOk(false);
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await publicar.mutateAsync({ tipo, titulo: String(f.get('titulo') ?? ''), cuerpo: String(f.get('cuerpo') ?? '') });
      form.reset();
      setOk(true);
      void qc.invalidateQueries({ queryKey: ['portal-admin'] });
    } catch (err) {
      setError(err instanceof ErrorApi ? err : new ErrorApi(0, 'No se pudo publicar.'));
    }
  }
  return (
    <>
      {puedeCrear && (
        <Tarjeta className="mb-4">
          <h2 className="h5 mb-3">Publicar un comunicado</h2>
          {ok && <Alerta tono="ok" className="mb-3">Comunicado publicado: ya lo ven los usuarios del portal.</Alerta>}
          {error && !error.errores && <Alerta tono="error" className="mb-3">{error.message}</Alerta>}
          <Form onSubmit={enviar} noValidate>
            <Row className="g-3">
              <Col md={4}><Form.Group controlId="com-tipo"><Form.Label>Tipo</Form.Label><Combo value={tipo} onChange={(e) => setTipo(e.target.value)}>{TIPOS_COMUNICADO.map((t) => <option key={t} value={t}>{TIPO_COMUNICADO[t]}</option>)}</Combo></Form.Group></Col>
              <Col md={8}><Campo etiqueta="Título" name="titulo" error={error?.deCampo('titulo')} /></Col>
              <Col xs={12}><Form.Group controlId="com-cuerpo"><Form.Label>Contenido</Form.Label><Form.Control as="textarea" name="cuerpo" rows={4} isInvalid={!!error?.deCampo('cuerpo')} /><Form.Control.Feedback type="invalid">{error?.deCampo('cuerpo')}</Form.Control.Feedback></Form.Group></Col>
            </Row>
            <div className="mt-3"><Boton type="submit" cargando={publicar.isPending}>Publicar</Boton></div>
          </Form>
        </Tarjeta>
      )}
      <Card>
        {(lista.data ?? []).length === 0 ? (
          <EstadoVacio icono="bi-megaphone" titulo="Sin comunicados">Publique el primero para que lo vean los propietarios.</EstadoVacio>
        ) : (
          <Table responsive className="align-middle mb-0">
            <caption className="visually-hidden">Comunicados publicados</caption>
            <thead className="table-light"><tr><th scope="col" className="ps-4">Título</th><th scope="col">Tipo</th><th scope="col">Publicado</th><th scope="col">Estado</th><th scope="col" className="pe-4"><span className="visually-hidden">Acciones</span></th></tr></thead>
            <tbody>
              {lista.data!.map((c) => (
                <tr key={c.id}>
                  <td className="ps-4">{c.titulo}</td><td>{TIPO_COMUNICADO[c.tipo]}</td><td>{hora(c.publicadoEn)}</td>
                  <td>{c.anuladoEn ? <Etiqueta tono="info">Retirado {fecha(c.anuladoEn)}</Etiqueta> : <Etiqueta tono="ok">Publicado</Etiqueta>}</td>
                  <td className="pe-4 text-end">{puedeCrear && !c.anuladoEn && <Boton variante="secundario" aria-label={`Retirar ${c.titulo}`} onClick={() => anular.mutate(c.id)}>Retirar</Boton>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

function Medios({ puedeCrear }: { puedeCrear: boolean }) {
  const qc = useQueryClient();
  const consulta = useQuery({ queryKey: ['portal-admin', 'medios'], queryFn: portalAdminApi.medios });
  const [medios, setMedios] = useState<MedioPago[] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const guardar = useMutation({ mutationFn: portalAdminApi.guardarMedios, onSuccess: () => { setAviso('Medios de pago guardados.'); void qc.invalidateQueries({ queryKey: ['portal'] }); void qc.invalidateQueries({ queryKey: ['portal-admin', 'medios'] }); }, onError: (e) => setError(e instanceof ErrorApi ? e.message : 'No se pudo guardar.') });
  const actuales = medios ?? consulta.data ?? [];
  const cambia = (i: number, campo: keyof MedioPago, v: string) => setMedios(actuales.map((m, j) => (j === i ? { ...m, [campo]: v } : m)));
  const enlace = useQuery({ queryKey: ['portal-admin', 'enlace-pago'], queryFn: portalAdminApi.enlacePago });
  const [url, setUrl] = useState<string | null>(null);
  const [avisoEnlace, setAvisoEnlace] = useState<string | null>(null);
  const [errorEnlace, setErrorEnlace] = useState<string | null>(null);
  const guardarEnlace = useMutation({
    mutationFn: portalAdminApi.guardarEnlacePago,
    onSuccess: () => { setAvisoEnlace('Enlace de pago guardado.'); void qc.invalidateQueries({ queryKey: ['portal'] }); void qc.invalidateQueries({ queryKey: ['portal-admin', 'enlace-pago'] }); },
    onError: (e) => setErrorEnlace(e instanceof ErrorApi ? (e.deCampo('url') ?? e.message) : 'No se pudo guardar.'),
  });
  const urlActual = url ?? enlace.data?.url ?? '';
  return (
    <>
    <Tarjeta className="mb-4">
      <h2 className="h5">Pago en línea</h2>
      <p className="text-body-secondary">Dirección de la pasarela de pagos de esta copropiedad. Los propietarios la ven en «Pagar en línea» y se abre en una pestaña nueva. Déjela vacía para ocultar la opción.</p>
      {avisoEnlace && <Alerta tono="ok" className="mb-3">{avisoEnlace}</Alerta>}
      {errorEnlace && <Alerta tono="error" className="mb-3">{errorEnlace}</Alerta>}
      <Campo etiqueta="Enlace de pago (https)" type="url" value={urlActual} disabled={!puedeCrear} onChange={(e) => setUrl(e.target.value)} />
      {puedeCrear && <div className="mt-3"><Boton cargando={guardarEnlace.isPending} onClick={() => { setAvisoEnlace(null); setErrorEnlace(null); guardarEnlace.mutate(urlActual.trim()); }}>Guardar enlace</Boton></div>}
    </Tarjeta>
    <Tarjeta>
      <p className="text-body-secondary">Son informativos: el portal los muestra al reportar un pago.</p>
      {aviso && <Alerta tono="ok" className="mb-3">{aviso}</Alerta>}
      {error && <Alerta tono="error" className="mb-3">{error}</Alerta>}
      {actuales.map((m, i) => (
        <Row key={i} className="g-2 mb-2 align-items-end">
          <Col md={4}><Campo etiqueta="Nombre" value={m.nombre} disabled={!puedeCrear} onChange={(e) => cambia(i, 'nombre', e.target.value)} /></Col>
          <Col md={6}><Campo etiqueta="Instrucciones" value={m.instrucciones} disabled={!puedeCrear} onChange={(e) => cambia(i, 'instrucciones', e.target.value)} /></Col>
          <Col md={2}>{puedeCrear && <Boton variante="secundario" aria-label={`Quitar ${m.nombre || 'medio de pago'}`} onClick={() => setMedios(actuales.filter((_, j) => j !== i))}>Quitar</Boton>}</Col>
        </Row>
      ))}
      {puedeCrear && (
        <div className="d-flex gap-2 mt-3">
          <Boton variante="secundario" onClick={() => setMedios([...actuales, { nombre: '', instrucciones: '' }])}>Agregar medio</Boton>
          <Boton cargando={guardar.isPending} onClick={() => { setAviso(null); setError(null); guardar.mutate(actuales); }}>Guardar</Boton>
        </div>
      )}
    </Tarjeta>
    </>
  );
}
