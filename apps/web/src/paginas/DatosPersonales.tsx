import { permisosPorDefecto } from '@zulu/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import Card from 'react-bootstrap/Card';
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal';
import Table from 'react-bootstrap/Table';
import { ErrorApi } from '@/api/cliente';
import { datosApi, type Solicitud, type Textos } from '@/api/datos-personales';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { DialogoConfirmacion } from '@/componentes/Dialogo';
import { Alerta, Boton, Campo, Etiqueta, Selector } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { useSesion } from '@/sesion/useSesion';

const mensajeDe = (e: unknown) =>
  e instanceof ErrorApi ? e.message : 'Ocurrió un error inesperado.';
const TIPO: Record<string, string> = {
  CONSULTA: 'Consulta',
  ACTUALIZACION: 'Actualización',
  RECTIFICACION: 'Rectificación',
  SUPRESION: 'Supresión',
  REVOCATORIA: 'Revocatoria',
};
const ESTADO = {
  RECIBIDA: 'Recibida',
  EN_TRAMITE: 'En trámite',
  ATENDIDA: 'Atendida',
  RECHAZADA: 'Rechazada',
};
const CANAL: Record<string, string> = {
  PRESENCIAL: 'Presencial',
  CORREO: 'Correo',
  FORMULARIO: 'Formulario',
  TELEFONICO: 'Telefónico',
};
const hoy = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const fecha = (f: string) => f.split('-').reverse().join('/');
const abierta = (s: Solicitud) => s.estado === 'RECIBIDA' || s.estado === 'EN_TRAMITE';

function Gestionar({
  solicitud,
  onCerrar,
  onGuardar,
  cargando,
  error,
}: {
  solicitud: Solicitud;
  onCerrar: () => void;
  onGuardar: (c: object) => void;
  cargando: boolean;
  error: unknown;
}) {
  const [estado, setEstado] = useState('EN_TRAMITE');
  const [respuesta, setRespuesta] = useState('');
  const [prorrogar, setProrrogar] = useState(false);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    onGuardar({ estado, ...(respuesta && { respuesta }), ...(prorrogar && { prorrogar }) });
  };
  return (
    <Modal
      show
      onHide={onCerrar}
      centered
      aria-labelledby="gestionar-titulo"
      animation={import.meta.env.MODE !== 'test'}
    >
      <Modal.Header closeButton closeLabel="Cerrar">
        <Modal.Title as="h2" id="gestionar-titulo" className="h5">
          Gestionar solicitud
        </Modal.Title>
      </Modal.Header>
      <form onSubmit={enviar}>
        <Modal.Body className="d-grid gap-3">
          <p className="mb-0">{solicitud.detalle}</p>
          <Selector
            etiqueta="Nuevo estado"
            value={estado}
            onChange={(e) => setEstado(e.target.value)}
          >
            <option value="EN_TRAMITE">En trámite</option>
            <option value="ATENDIDA">Atendida</option>
            <option value="RECHAZADA">Rechazada</option>
          </Selector>
          <Campo
            etiqueta="Respuesta al titular"
            required={estado !== 'EN_TRAMITE'}
            maxLength={2000}
            value={respuesta}
            onChange={(e) => setRespuesta(e.target.value)}
          />
          {!solicitud.prorrogada && (
            <label className="d-flex gap-2">
              <input
                type="checkbox"
                checked={prorrogar}
                onChange={(e) => setProrrogar(e.target.checked)}
              />
              Prorrogar el plazo (se debe informar el motivo al titular)
            </label>
          )}
          {!!error && <Alerta tono="error">{mensajeDe(error)}</Alerta>}
        </Modal.Body>
        <Modal.Footer>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" cargando={cargando}>
            Guardar
          </Boton>
        </Modal.Footer>
      </form>
    </Modal>
  );
}

function TextosLegales({
  actual,
  editar,
  onGuardar,
  cargando,
}: {
  actual: Textos;
  editar: boolean;
  onGuardar: (t: object) => void;
  cargando: boolean;
}) {
  const [t, setT] = useState({
    version: '',
    politica: actual.politica,
    autorizacion: actual.autorizacion,
    aprobadoPor: '',
  });
  return (
    <form
      className="row g-3"
      onSubmit={(e) => {
        e.preventDefault();
        onGuardar(t);
      }}
    >
      <div>
        <Etiqueta tono={actual.aprobadoPor ? 'ok' : 'aviso'}>
          {actual.aprobadoPor
            ? `Versión ${actual.version} · aprobada por ${actual.aprobadoPor}`
            : `Versión ${actual.version} · pendiente de aprobación`}
        </Etiqueta>
      </div>
      {(['politica', 'autorizacion'] as const).map((campo) => (
        <Form.Group key={campo} controlId={`texto-${campo}`} className="col-12">
          <Form.Label>
            {campo === 'politica' ? 'Política de tratamiento de datos' : 'Texto de autorización'}
          </Form.Label>
          <Form.Control
            as="textarea"
            rows={campo === 'politica' ? 12 : 6}
            readOnly={!editar}
            value={t[campo]}
            onChange={(e) => setT({ ...t, [campo]: e.target.value })}
          />
        </Form.Group>
      ))}
      {editar && (
        <>
          <Campo
            className="col-md-3"
            etiqueta="Nueva versión"
            required
            maxLength={40}
            value={t.version}
            onChange={(e) => setT({ ...t, version: e.target.value })}
          />
          <Campo
            className="col-md-5"
            etiqueta="Aprobado por (vacío si aún es borrador)"
            value={t.aprobadoPor}
            onChange={(e) => setT({ ...t, aprobadoPor: e.target.value })}
          />
          <div className="col-12">
            <Boton type="submit" cargando={cargando}>
              Guardar versión
            </Boton>
          </div>
        </>
      )}
    </form>
  );
}

const VACIA = { titular: '', documento: '' };

export function DatosPersonales() {
  useTitulo('Datos personales');
  const { condominioActivo } = useSesion();
  const acciones = condominioActivo ? permisosPorDefecto(condominioActivo.rol, '01') : [];
  const crear = acciones.includes('crear');
  const editar = acciones.includes('editar');
  const qc = useQueryClient();
  const clave = ['datos-personales', condominioActivo?.condominioId] as const;
  const solicitudes = useQuery({
    queryKey: [...clave, 'solicitudes'],
    queryFn: datosApi.solicitudes,
  });
  const autorizaciones = useQuery({
    queryKey: [...clave, 'autorizaciones'],
    queryFn: datosApi.autorizaciones,
  });
  const recargar = () => qc.invalidateQueries({ queryKey: clave });
  const textos = useQuery({ queryKey: [...clave, 'textos'], queryFn: datosApi.textos });
  const guardarTexto = useMutation({ mutationFn: datosApi.guardarTexto, onSuccess: recargar });

  const [gestion, setGestion] = useState<Solicitud | null>(null);
  const [revocando, setRevocando] = useState<string | null>(null);
  const [sol, setSol] = useState({ ...VACIA, tipo: 'CONSULTA', detalle: '', fechaRecibida: hoy() });
  const [aut, setAut] = useState({
    ...VACIA,
    finalidad: '',
    versionPolitica: '',
    canal: 'PRESENCIAL',
  });

  const actualizar = useMutation({
    mutationFn: (v: { id: string; cambio: object }) => datosApi.actualizarSolicitud(v.id, v.cambio),
    onSuccess: () => {
      setGestion(null);
      void recargar();
    },
  });
  const crearSolicitud = useMutation({
    mutationFn: () => datosApi.crearSolicitud(sol),
    onSuccess: () => {
      setSol({ ...sol, ...VACIA, detalle: '' });
      void recargar();
    },
  });
  const crearAutorizacion = useMutation({
    mutationFn: () => datosApi.crearAutorizacion(aut),
    onSuccess: () => {
      setAut({ ...aut, ...VACIA });
      void recargar();
    },
  });
  const revocar = useMutation({
    mutationFn: datosApi.revocar,
    onSettled: () => {
      setRevocando(null);
      void recargar();
    },
  });
  const error =
    solicitudes.error ??
    autorizaciones.error ??
    crearSolicitud.error ??
    guardarTexto.error ??
    crearAutorizacion.error ??
    revocar.error;

  return (
    <>
      <PageHeader
        titulo="Datos personales"
        descripcion={`Autorizaciones y solicitudes de titulares (Ley 1581) de ${condominioActivo?.razonSocial ?? 'la copropiedad'}.`}
      />
      {error && (
        <Alerta tono="error" className="mb-3">
          {mensajeDe(error)}
        </Alerta>
      )}

      <Card className="mb-4">
        <Card.Body>
          <h2 className="h5">Solicitudes de titulares</h2>
          <p className="text-body-secondary">
            La fecha límite cuenta días hábiles sin descontar festivos.
          </p>
          {solicitudes.data?.length === 0 && (
            <EstadoVacio icono="bi-inbox" titulo="Sin solicitudes" />
          )}
          {!!solicitudes.data?.length && (
            <Table responsive hover className="align-middle">
              <caption className="visually-hidden">Solicitudes de titulares</caption>
              <thead>
                <tr>
                  {['Titular', 'Tipo', 'Recibida', 'Fecha límite', 'Estado', 'Acciones'].map(
                    (t) => (
                      <th scope="col" key={t}>
                        {t}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {solicitudes.data.map((s) => (
                  <tr key={s.id}>
                    <td>
                      {s.titular}
                      <small className="d-block text-body-secondary">{s.documento}</small>
                    </td>
                    <td>{TIPO[s.tipo]}</td>
                    <td className="text-nowrap">{fecha(s.fechaRecibida)}</td>
                    <td className="text-nowrap">
                      {fecha(s.fechaLimite)}{' '}
                      {abierta(s) && s.fechaLimite < hoy() && (
                        <Etiqueta tono="error">Vencida</Etiqueta>
                      )}
                    </td>
                    <td>{ESTADO[s.estado]}</td>
                    <td>
                      {editar && abierta(s) && (
                        <Boton
                          variante="secundario"
                          aria-label={`Gestionar solicitud de ${s.titular}`}
                          onClick={() => {
                            actualizar.reset();
                            setGestion(s);
                          }}
                        >
                          Gestionar
                        </Boton>
                      )}
                      {s.respuesta}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {crear && (
            <form
              className="row g-3 align-items-end"
              onSubmit={(e) => {
                e.preventDefault();
                crearSolicitud.mutate();
              }}
            >
              <h3 className="h6 mb-0">Registrar solicitud</h3>
              <Campo
                className="col-md-4"
                etiqueta="Titular"
                required
                value={sol.titular}
                onChange={(e) => setSol({ ...sol, titular: e.target.value })}
              />
              <Campo
                className="col-md-2"
                etiqueta="Documento"
                required
                value={sol.documento}
                onChange={(e) => setSol({ ...sol, documento: e.target.value })}
              />
              <Selector
                className="col-md-3"
                etiqueta="Tipo"
                value={sol.tipo}
                onChange={(e) => setSol({ ...sol, tipo: e.target.value })}
              >
                {Object.entries(TIPO).map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </Selector>
              <Campo
                className="col-md-3"
                etiqueta="Fecha de recibido"
                type="date"
                required
                max={hoy()}
                value={sol.fechaRecibida}
                onChange={(e) => setSol({ ...sol, fechaRecibida: e.target.value })}
              />
              <Campo
                className="col-12"
                etiqueta="Qué solicita"
                required
                minLength={5}
                value={sol.detalle}
                onChange={(e) => setSol({ ...sol, detalle: e.target.value })}
              />
              <div className="col-12">
                <Boton type="submit" cargando={crearSolicitud.isPending}>
                  Registrar solicitud
                </Boton>
              </div>
            </form>
          )}
        </Card.Body>
      </Card>

      <Card>
        <Card.Body>
          <h2 className="h5">Autorizaciones de tratamiento</h2>
          {autorizaciones.data?.length === 0 && (
            <EstadoVacio icono="bi-shield-check" titulo="Sin autorizaciones registradas" />
          )}
          {!!autorizaciones.data?.length && (
            <Table responsive hover className="align-middle">
              <caption className="visually-hidden">Autorizaciones de tratamiento de datos</caption>
              <thead>
                <tr>
                  {['Titular', 'Finalidad', 'Política y canal', 'Estado'].map((t) => (
                    <th scope="col" key={t}>
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {autorizaciones.data.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.titular}
                      <small className="d-block text-body-secondary">{a.documento}</small>
                    </td>
                    <td>{a.finalidad}</td>
                    <td>
                      {a.versionPolitica} · {CANAL[a.canal]}
                    </td>
                    <td>
                      <Etiqueta tono={a.revocadaEn ? 'aviso' : 'ok'}>
                        {a.revocadaEn ? 'Revocada' : 'Vigente'}
                      </Etiqueta>{' '}
                      {editar && !a.revocadaEn && (
                        <Boton
                          variante="enlace"
                          aria-label={`Revocar autorización de ${a.titular}`}
                          onClick={() => setRevocando(a.id)}
                        >
                          Revocar
                        </Boton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {crear && (
            <form
              className="row g-3 align-items-end"
              onSubmit={(e) => {
                e.preventDefault();
                crearAutorizacion.mutate();
              }}
            >
              <h3 className="h6 mb-0">Registrar autorización</h3>
              <Campo
                className="col-md-4"
                etiqueta="Nombre del titular"
                required
                value={aut.titular}
                onChange={(e) => setAut({ ...aut, titular: e.target.value })}
              />
              <Campo
                className="col-md-2"
                etiqueta="Número de documento"
                required
                value={aut.documento}
                onChange={(e) => setAut({ ...aut, documento: e.target.value })}
              />
              <Campo
                className="col-md-3"
                etiqueta="Versión de la política"
                required
                value={aut.versionPolitica}
                onChange={(e) => setAut({ ...aut, versionPolitica: e.target.value })}
              />
              <Selector
                className="col-md-3"
                etiqueta="Canal"
                value={aut.canal}
                onChange={(e) => setAut({ ...aut, canal: e.target.value })}
              >
                {Object.entries(CANAL).map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </Selector>
              <Campo
                className="col-12"
                etiqueta="Finalidad autorizada"
                required
                minLength={5}
                value={aut.finalidad}
                onChange={(e) => setAut({ ...aut, finalidad: e.target.value })}
              />
              <div className="col-12">
                <Boton type="submit" cargando={crearAutorizacion.isPending}>
                  Registrar autorización
                </Boton>
              </div>
            </form>
          )}
        </Card.Body>
      </Card>

      <Card className="mt-4">
        <Card.Body>
          <h2 className="h5">Política y autorización</h2>
          <p className="text-body-secondary">
            Cada cambio crea una versión nueva; las anteriores se conservan.
          </p>
          {textos.data && (
            <TextosLegales
              key={textos.data.version}
              actual={textos.data}
              editar={editar}
              cargando={guardarTexto.isPending}
              onGuardar={(t) => guardarTexto.mutate(t)}
            />
          )}
        </Card.Body>
      </Card>

      {gestion && (
        <Gestionar
          solicitud={gestion}
          cargando={actualizar.isPending}
          error={actualizar.error}
          onCerrar={() => setGestion(null)}
          onGuardar={(cambio) => actualizar.mutate({ id: gestion.id, cambio })}
        />
      )}
      <DialogoConfirmacion
        abierto={!!revocando}
        titulo="Revocar autorización"
        textoConfirmar="Revocar"
        peligro
        cargando={revocar.isPending}
        onConfirmar={() => revocando && revocar.mutate(revocando)}
        onCerrar={() => setRevocando(null)}
      >
        La autorización quedará revocada con fecha de hoy. El registro se conserva y no se puede
        reactivar.
      </DialogoConfirmacion>
    </>
  );
}
