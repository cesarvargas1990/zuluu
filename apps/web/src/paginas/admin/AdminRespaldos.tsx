import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import Card from 'react-bootstrap/Card';
import Table from 'react-bootstrap/Table';
import { ErrorApi } from '@/api/cliente';
import { respaldosApi, type PanelRespaldos, type Politica } from '@/api/respaldos';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Boton, Campo, Etiqueta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';

const CLAVE = ['admin', 'respaldos'];
const mensajeDe = (e: unknown) =>
  e instanceof ErrorApi ? e.message : 'Ocurrió un error inesperado.';
const fechaHora = (v: string) =>
  new Date(v).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
const tamano = (b: number | null) => (b === null ? '—' : `${(b / 1_048_576).toFixed(1)} MB`);
const TIPO = {
  RESPALDO: 'Respaldo',
  COPIA_EXTERNA: 'Copia externa',
  RESTAURACION: 'Prueba de restauración',
};
const CAMPOS: readonly [keyof Politica, string][] = [
  ['frecuenciaHoras', 'Frecuencia (horas)'],
  ['diarios', 'Copias diarias'],
  ['semanales', 'Copias semanales'],
  ['mensuales', 'Copias mensuales'],
];

function Retencion({
  actual,
  onGuardar,
  cargando,
}: {
  actual: Politica;
  onGuardar: (p: Politica) => void;
  cargando: boolean;
}) {
  const [p, setP] = useState(actual);
  return (
    <form
      className="row g-3 align-items-end"
      onSubmit={(e) => {
        e.preventDefault();
        onGuardar(p);
      }}
    >
      {CAMPOS.map(([campo, etiqueta]) => (
        <Campo
          key={campo}
          className="col-sm-6 col-lg-3"
          etiqueta={etiqueta}
          type="number"
          min={campo === 'semanales' || campo === 'mensuales' ? 0 : 1}
          max={campo === 'frecuenciaHoras' ? 24 : undefined}
          required
          value={p[campo]}
          onChange={(e) => setP({ ...p, [campo]: Number(e.target.value) })}
        />
      ))}
      <div className="col-12">
        <Boton type="submit" cargando={cargando}>
          Guardar política
        </Boton>
      </div>
    </form>
  );
}

export function AdminRespaldos() {
  useTitulo('Respaldos');
  const qc = useQueryClient();
  const panel = useQuery({ queryKey: CLAVE, queryFn: respaldosApi.panel, refetchInterval: 60_000 });
  const [motivo, setMotivo] = useState('');
  const recargar = () => qc.invalidateQueries({ queryKey: CLAVE });
  const guardar = useMutation({ mutationFn: respaldosApi.guardarPolitica, onSuccess: recargar });
  const solicitar = useMutation({
    mutationFn: respaldosApi.solicitar,
    onSuccess: () => {
      setMotivo('');
      void recargar();
    },
  });
  const error = panel.error ?? guardar.error ?? solicitar.error;
  const datos: PanelRespaldos | undefined = panel.data;
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    solicitar.mutate(motivo);
  };

  return (
    <>
      <PageHeader
        titulo="Respaldos"
        descripcion={
          datos
            ? `Objetivos: perder como máximo ${datos.rpoHoras} h de información y recuperar en ${datos.rtoHoras} h.`
            : 'Cargando…'
        }
      />
      {error && (
        <Alerta tono="error" className="mb-3">
          {mensajeDe(error)}
        </Alerta>
      )}
      {datos?.alertas.map((a) => (
        <Alerta key={a.codigo} tono="aviso" className="mb-3">
          {a.mensaje}
        </Alerta>
      ))}
      {datos && (
        <>
          <Card className="mb-4">
            <Card.Body>
              <h2 className="h5">Respaldo manual</h2>
              {datos.pendiente ? (
                <Alerta tono="info">
                  Pendiente desde {fechaHora(datos.pendiente.solicitadoEn)}:{' '}
                  {datos.pendiente.motivo}. La tarea del servidor lo ejecuta en los próximos 15
                  minutos.
                </Alerta>
              ) : (
                <form className="d-flex flex-wrap gap-3 align-items-end" onSubmit={enviar}>
                  <Campo
                    className="flex-grow-1"
                    etiqueta="Motivo del respaldo manual"
                    required
                    minLength={3}
                    maxLength={300}
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                  />
                  <Boton type="submit" cargando={solicitar.isPending}>
                    Solicitar respaldo
                  </Boton>
                </form>
              )}
            </Card.Body>
          </Card>
          <Card className="mb-4">
            <Card.Body>
              <h2 className="h5">Frecuencia y conservación</h2>
              <Retencion
                actual={datos.politica}
                cargando={guardar.isPending}
                onGuardar={(p) => guardar.mutate(p)}
              />
            </Card.Body>
          </Card>
          <Card>
            <Card.Body>
              <h2 className="h5">Historial</h2>
              {datos.ejecuciones.length === 0 ? (
                <EstadoVacio icono="bi-hdd" titulo="Todavía no hay ejecuciones">
                  Configure la tarea programada en el servidor.
                </EstadoVacio>
              ) : (
                <Table responsive hover className="align-middle mb-0">
                  <caption className="visually-hidden">Historial de respaldos</caption>
                  <thead>
                    <tr>
                      {[
                        'Fecha',
                        'Operación',
                        'Resultado',
                        'Tamaño',
                        'Quién y motivo',
                        'Detalle',
                      ].map((t) => (
                        <th scope="col" key={t}>
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {datos.ejecuciones.map((e) => (
                      <tr key={e.id}>
                        <td>{fechaHora(e.inicio)}</td>
                        <td>
                          {TIPO[e.tipo]}
                          <small className="d-block text-body-secondary">
                            {e.origen === 'MANUAL' ? 'Manual' : 'Automático'}
                            {e.destino ? ` · ${e.destino}` : ''}
                          </small>
                        </td>
                        <td>
                          <Etiqueta tono={e.resultado === 'EXITOSO' ? 'ok' : 'error'}>
                            {e.resultado === 'EXITOSO' ? 'Exitoso' : 'Fallido'}
                          </Etiqueta>
                        </td>
                        <td>{tamano(e.tamanoBytes)}</td>
                        <td>
                          {e.operador}
                          {e.motivo && (
                            <small className="d-block text-body-secondary">{e.motivo}</small>
                          )}
                        </td>
                        <td>{e.detalle}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card.Body>
          </Card>
        </>
      )}
    </>
  );
}
