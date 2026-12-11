import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CRITICIDADES,
  ESTADOS_ALERTA_AUDITORIA,
  ETIQUETA_CRITICIDAD,
  type AlertaAuditoriaDto,
  type Criticidad,
  type EstadoAlertaAuditoria,
  type ReglaAlertaDto,
} from '@zulu/shared';
import { useEffect, useState } from 'react';
import Alert from 'react-bootstrap/Alert';
import Badge from 'react-bootstrap/Badge';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal';
import Table from 'react-bootstrap/Table';
import { auditoriaApi } from '@/api/auditoria';
import { Combo } from '@/componentes/Combo';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { Boton } from '@/componentes/ui';
import { useSesion } from '@/sesion/useSesion';
import { ETIQUETA_REGLA, formatearFechaHora, textoError } from '../auditoriaFormato';
import { CriticidadBadge, ErrorConReintento, Esqueleto } from '../auditoriaUi';

const ETIQUETA_ESTADO: Record<EstadoAlertaAuditoria, string> = {
  ABIERTA: 'Abierta',
  ATENDIDA: 'Atendida',
  DESCARTADA: 'Descartada',
};

const numeroDe = (texto: string) => (texto.trim() === '' ? Number.NaN : Number(texto));

type Decision ='ATENDIDA' | 'DESCARTADA';

function DialogoAtencion({
  alerta,
  decision,
  alCerrar,
  alTerminar,
}: {
  alerta: AlertaAuditoriaDto;
  decision: Decision;
  alCerrar: () => void;
  alTerminar: (mensaje: string) => void;
}) {
  const qc = useQueryClient();
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const atender = useMutation({
    mutationFn: () => auditoriaApi.atenderAlerta(alerta.id, decision, nota.trim()),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['auditoria'] });
      alTerminar(decision === 'ATENDIDA' ? 'Alerta marcada como atendida.' : 'Alerta descartada.');
    },
    onError: (e) => setError(textoError(e)),
  });
  const atendida = decision === 'ATENDIDA';
  return (
    <Modal
      show
      onHide={alCerrar}
      centered
      aria-labelledby="atencion-titulo"
      animation={import.meta.env.MODE !== 'test'}
    >
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (nota.trim()) atender.mutate();
        }}
      >
        <Modal.Header closeButton closeLabel="Cerrar">
          <Modal.Title as="h2" id="atencion-titulo" className="h5">
            {atendida ? 'Atender alerta' : 'Descartar alerta'}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="text-body-secondary">{alerta.descripcion}</p>
          <Form.Group controlId="nota-atencion">
            <Form.Label>Nota de atención</Form.Label>
            <Form.Control
              as="textarea"
              rows={3}
              required
              autoFocus
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              aria-describedby="nota-ayuda"
            />
            <Form.Text id="nota-ayuda">
              {atendida
                ? 'Explique qué se verificó o qué acción se tomó. Es obligatoria y queda en la bitácora.'
                : 'Explique por qué no requiere acción (por ejemplo, falsa alarma). Es obligatoria y queda en la bitácora.'}
            </Form.Text>
          </Form.Group>
          {error && (
            <Alert variant="danger" className="mt-3 mb-0">
              {error}
            </Alert>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" cargando={atender.isPending} disabled={!nota.trim()}>
            {atendida ? 'Confirmar atención' : 'Confirmar descarte'}
          </Boton>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}

function Reglas({ puedeEditar }: { puedeEditar: boolean }) {
  const { condominioActivo } = useSesion();
  const qc = useQueryClient();
  const consulta = useQuery({
    queryKey: ['auditoria', condominioActivo?.condominioId, 'reglas'],
    queryFn: auditoriaApi.reglas,
  });
  const [reglas, setReglas] = useState<ReglaAlertaDto[]>([]);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (consulta.data) setReglas(consulta.data);
  }, [consulta.data]);
  const guardar = useMutation({
    mutationFn: () => auditoriaApi.guardarReglas(reglas),
    onSuccess: async () => {
      setError('');
      setAviso('Reglas guardadas.');
      await qc.invalidateQueries({ queryKey: ['auditoria', condominioActivo?.condominioId, 'reglas'] });
    },
    onError: (e) => {
      setAviso('');
      setError(textoError(e));
    },
  });
  const cambiar = (i: number, parcial: Partial<ReglaAlertaDto>) =>
    setReglas((rs) => rs.map((r, j) => (j === i ? { ...r, ...parcial } : r)));
  const numeroValido = (n: number) => Number.isInteger(n) && n >= 1;
  const invalido = reglas.some((r) => !numeroValido(r.umbral) || !numeroValido(r.ventanaMinutos));

  return (
    <section aria-label="Reglas de detección" className="mt-4">
      <h2 className="h5">Reglas de detección</h2>
      <p className="text-body-secondary">
        Definen cuándo el sistema crea una alerta. Los cambios aplican en la próxima ejecución de la detección.
      </p>
      {consulta.isPending && <Esqueleto filas={2} />}
      {consulta.isError && <ErrorConReintento error={consulta.error} alReintentar={() => void consulta.refetch()} />}
      {error && <Alert variant="danger">{error}</Alert>}
      {aviso && (
        <Alert variant="success" role="status" dismissible onClose={() => setAviso('')}>
          {aviso}
        </Alert>
      )}
      {reglas.length > 0 && (
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!invalido && puedeEditar) guardar.mutate();
          }}
        >
          <Table responsive className="align-middle tabla-apilable">
            <thead>
              <tr>
                <th scope="col">Regla</th>
                <th scope="col">Activa</th>
                <th scope="col">Criticidad</th>
                <th scope="col">Umbral</th>
                <th scope="col">Ventana (min)</th>
              </tr>
            </thead>
            <tbody>
              {reglas.map((r, i) => {
                const nombre = ETIQUETA_REGLA[r.regla];
                return (
                  <tr key={r.regla}>
                    <th scope="row" data-etiqueta="Regla" className="fw-normal">
                      {nombre}
                    </th>
                    <td data-etiqueta="Activa">
                      <Form.Check
                        type="switch"
                        aria-label={`Activar ${nombre}`}
                        checked={r.activa}
                        disabled={!puedeEditar}
                        onChange={(e) => cambiar(i, { activa: e.target.checked })}
                      />
                    </td>
                    <td data-etiqueta="Criticidad">
                      <Combo
                        aria-label={`Criticidad de ${nombre}`}
                        value={r.criticidad}
                        disabled={!puedeEditar}
                        onChange={(e) => cambiar(i, { criticidad: e.target.value as Criticidad })}
                      >
                        {CRITICIDADES.map((c) => (
                          <option key={c} value={c}>
                            {ETIQUETA_CRITICIDAD[c]}
                          </option>
                        ))}
                      </Combo>
                    </td>
                    <td data-etiqueta="Umbral">
                      <Form.Control
                        type="number"
                        min={1}
                        step={1}
                        aria-label={`Umbral de ${nombre}`}
                        value={Number.isNaN(r.umbral) ? '' : r.umbral}
                        disabled={!puedeEditar}
                        isInvalid={!numeroValido(r.umbral)}
                        onChange={(e) => cambiar(i, { umbral: numeroDe(e.target.value) })}
                      />
                    </td>
                    <td data-etiqueta="Ventana (min)">
                      <Form.Control
                        type="number"
                        min={1}
                        step={1}
                        aria-label={`Ventana en minutos de ${nombre}`}
                        value={Number.isNaN(r.ventanaMinutos) ? '' : r.ventanaMinutos}
                        disabled={!puedeEditar}
                        isInvalid={!numeroValido(r.ventanaMinutos)}
                        onChange={(e) => cambiar(i, { ventanaMinutos: numeroDe(e.target.value) })}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {invalido && <p className="text-danger small">Umbral y ventana deben ser enteros de 1 o más.</p>}
          {puedeEditar && (
            <Boton type="submit" cargando={guardar.isPending} disabled={invalido}>
              Guardar reglas
            </Boton>
          )}
        </Form>
      )}
    </section>
  );
}

export function Alertas({ puedeAtender }: { puedeAtender: boolean }) {
  const { condominioActivo } = useSesion();
  const qc = useQueryClient();
  const [estado, setEstado] = useState<EstadoAlertaAuditoria>('ABIERTA');
  const [objetivo, setObjetivo] = useState<{ alerta: AlertaAuditoriaDto; decision: Decision } | null>(null);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  const lista = useQuery({
    queryKey: ['auditoria', condominioActivo?.condominioId, 'alertas', estado],
    queryFn: () => auditoriaApi.alertas(estado),
  });
  const detectar = useMutation({
    mutationFn: auditoriaApi.procesarAlertas,
    onSuccess: async (r) => {
      setError('');
      setAviso(
        r.nuevas === undefined
          ? 'Detección ejecutada.'
          : r.nuevas === 0
            ? 'Detección ejecutada: no hay alertas nuevas.'
            : `Detección ejecutada: ${r.nuevas} alerta${r.nuevas === 1 ? '' : 's'} nueva${r.nuevas === 1 ? '' : 's'}.`,
      );
      await qc.invalidateQueries({ queryKey: ['auditoria'] });
    },
    onError: (e) => {
      setAviso('');
      setError(textoError(e));
    },
  });

  return (
    <div>
      <div className="row g-2 align-items-end mb-3">
        <Col xs={12} md={4}>
          <Form.Label htmlFor="alerta-estado">Estado de las alertas</Form.Label>
          <Combo id="alerta-estado" value={estado} onChange={(e) => setEstado(e.target.value as EstadoAlertaAuditoria)}>
            {ESTADOS_ALERTA_AUDITORIA.map((s) => (
              <option key={s} value={s}>
                {ETIQUETA_ESTADO[s]}
              </option>
            ))}
          </Combo>
        </Col>
        {puedeAtender && (
          <Col xs={12} md="auto">
            <Boton variante="secundario" cargando={detectar.isPending} onClick={() => detectar.mutate()}>
              <i className="bi bi-search" aria-hidden="true" /> Ejecutar detección
            </Boton>
          </Col>
        )}
      </div>
      {error && (
        <Alert variant="danger" dismissible onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      {aviso && (
        <Alert variant="success" role="status" dismissible onClose={() => setAviso('')}>
          {aviso}
        </Alert>
      )}
      {lista.isPending && <Esqueleto />}
      {lista.isError && <ErrorConReintento error={lista.error} alReintentar={() => void lista.refetch()} />}
      {lista.data?.length === 0 && (
        <EstadoVacio
          icono="bi-bell-slash"
          titulo="Sin alertas"
          accion={
            puedeAtender ? (
              <Boton variante="secundario" onClick={() => detectar.mutate()}>
                Ejecutar detección
              </Boton>
            ) : undefined
          }
        >
          No hay alertas {ETIQUETA_ESTADO[estado].toLowerCase()}s en esta copropiedad.
        </EstadoVacio>
      )}
      {!!lista.data?.length && (
        <Table responsive hover className="align-middle tabla-apilable">
          <thead>
            <tr>
              <th scope="col">Fecha</th>
              <th scope="col">Regla</th>
              <th scope="col">Criticidad</th>
              <th scope="col">Descripción</th>
              <th scope="col">Estado</th>
              {puedeAtender && (
                <th scope="col">
                  <span className="visually-hidden">Acciones</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {lista.data.map((a) => (
              <tr key={a.id}>
                <td data-etiqueta="Fecha">{formatearFechaHora(a.fecha)}</td>
                <td data-etiqueta="Regla">{ETIQUETA_REGLA[a.regla]}</td>
                <td data-etiqueta="Criticidad">
                  <CriticidadBadge criticidad={a.criticidad} />
                </td>
                <td data-etiqueta="Descripción">
                  {a.descripcion}
                  {a.nota && (
                    <div className="small text-body-secondary">
                      Nota de {a.atendidaPor?.nombre ?? 'quien la atendió'}: {a.nota}
                    </div>
                  )}
                </td>
                <td data-etiqueta="Estado">
                  <Badge bg="" className="bg-secondary-subtle text-secondary-emphasis">
                    {ETIQUETA_ESTADO[a.estado]}
                  </Badge>
                </td>
                {puedeAtender && (
                  <td data-etiqueta="Acciones">
                    {a.estado === 'ABIERTA' && (
                      <span className="d-inline-flex gap-2">
                        <Boton className="btn-sm" onClick={() => setObjetivo({ alerta: a, decision: 'ATENDIDA' })}>
                          Atender
                        </Boton>
                        <Boton
                          variante="secundario"
                          className="btn-sm"
                          onClick={() => setObjetivo({ alerta: a, decision: 'DESCARTADA' })}
                        >
                          Descartar
                        </Boton>
                      </span>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Reglas puedeEditar={puedeAtender} />
      {objetivo && (
        <DialogoAtencion
          {...objetivo}
          alCerrar={() => setObjetivo(null)}
          alTerminar={(m) => {
            setObjetivo(null);
            setAviso(m);
          }}
        />
      )}
    </div>
  );
}
