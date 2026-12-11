import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ResultadoIntegridadDto } from '@zulu/shared';
import { useEffect, useState } from 'react';
import Alert from 'react-bootstrap/Alert';
import Col from 'react-bootstrap/Col';
import Row from 'react-bootstrap/Row';
import { auditoriaApi } from '@/api/auditoria';
import { Boton, Campo, Tarjeta } from '@/componentes/ui';
import { useSesion } from '@/sesion/useSesion';
import { formatearFechaHora, formatearNumero, textoError } from '../auditoriaFormato';
import { ErrorConReintento, Esqueleto } from '../auditoriaUi';

function Resultado({ r }: { r: ResultadoIntegridadDto }) {
  const detalle = `${formatearNumero(r.verificados)} registros verificados el ${formatearFechaHora(r.verificadoEn)}${r.verificadoPor ? ` por ${r.verificadoPor.nombre}` : ''}.`;
  if (r.ok)
    return (
      <Alert variant="success" role="status">
        <p className="fw-semibold mb-1">
          <i className="bi bi-patch-check me-1" aria-hidden="true" />
          Registros íntegros
        </p>
        <p className="mb-0">{detalle} Ninguna huella fue alterada.</p>
      </Alert>
    );
  return (
    <Alert variant="danger">
      <p className="fw-semibold mb-1">
        <i className="bi bi-exclamation-octagon me-1" aria-hidden="true" />
        Integridad comprometida
      </p>
      <p className="mb-1">{detalle}</p>
      <p className="mb-0">
        Primer registro alterado: <code>{r.primerRotoId ?? 'no identificado'}</code>. Escale el caso a la administración
        de ZULU y conserve esta evidencia.
      </p>
    </Alert>
  );
}

export function Integridad({ puedeAdministrar }: { puedeAdministrar: boolean }) {
  const { condominioActivo } = useSesion();
  const qc = useQueryClient();
  const idBase = condominioActivo?.condominioId;
  const ultima = useQuery({ queryKey: ['auditoria', idBase, 'integridad'], queryFn: auditoriaApi.ultimaIntegridad });
  const politica = useQuery({ queryKey: ['auditoria', idBase, 'retencion'], queryFn: auditoriaApi.retencion });
  const [meses, setMeses] = useState('');
  const [errorMeses, setErrorMeses] = useState('');
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (politica.data) setMeses(String(politica.data.meses));
  }, [politica.data]);

  const verificar = useMutation({
    mutationFn: auditoriaApi.verificarIntegridad,
    onSuccess: async (r) => {
      setError('');
      qc.setQueryData(['auditoria', idBase, 'integridad'], r);
      await qc.invalidateQueries({ queryKey: ['auditoria', idBase, 'resumen'] });
    },
    onError: (e) => setError(textoError(e)),
  });

  const guardar = useMutation({
    mutationFn: (n: number) => auditoriaApi.guardarRetencion(n),
    onSuccess: async () => {
      setError('');
      setAviso('Política de conservación actualizada.');
      await qc.invalidateQueries({ queryKey: ['auditoria', idBase, 'retencion'] });
    },
    onError: (e) => {
      setAviso('');
      setError(textoError(e));
    },
  });

  function enviarPolitica(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const minimo = politica.data?.mesesMinimoLegal ?? 0;
    const n = Number(meses);
    if (!Number.isInteger(n) || n < minimo) {
      setErrorMeses(`La conservación no puede ser menor a ${minimo} meses (mínimo legal).`);
      return;
    }
    setErrorMeses('');
    guardar.mutate(n);
  }

  const resultado = verificar.data ?? ultima.data;

  return (
    <Row className="g-4">
      {error && (
        <Col xs={12}>
          <Alert variant="danger" dismissible onClose={() => setError('')}>
            {error}
          </Alert>
        </Col>
      )}
      <Col lg={6}>
        <Tarjeta>
          <h2 className="h5">Integridad de los registros</h2>
          <p className="text-body-secondary">
            Cada registro de auditoría guarda una huella encadenada con la del anterior. Verificar recalcula las huellas
            y avisa si alguien alteró o eliminó un registro.
          </p>
          {ultima.isPending && <Esqueleto filas={1} />}
          {ultima.isError && <ErrorConReintento error={ultima.error} alReintentar={() => void ultima.refetch()} />}
          {ultima.isSuccess && !resultado && <p>Aún no se ha verificado la integridad.</p>}
          {resultado && <Resultado r={resultado} />}
          {puedeAdministrar && (
            <Boton cargando={verificar.isPending} onClick={() => verificar.mutate()}>
              <i className="bi bi-shield-check" aria-hidden="true" /> Verificar integridad
            </Boton>
          )}
        </Tarjeta>
      </Col>
      <Col lg={6}>
        <Tarjeta>
          <h2 className="h5">Política de conservación</h2>
          <p className="text-body-secondary">
            Los registros de auditoría nunca se borran. Este plazo define cuánto tiempo deben conservarse como mínimo y
            en línea.
          </p>
          {politica.isPending && <Esqueleto filas={1} />}
          {politica.isError && <ErrorConReintento error={politica.error} alReintentar={() => void politica.refetch()} />}
          {politica.data && (
            <form onSubmit={enviarPolitica} noValidate aria-label="Política de conservación">
              <Campo
                etiqueta="Meses de conservación"
                type="number"
                inputMode="numeric"
                min={politica.data.mesesMinimoLegal}
                step={1}
                value={meses}
                disabled={!puedeAdministrar}
                error={errorMeses || undefined}
                ayuda={`Mínimo legal: ${politica.data.mesesMinimoLegal} meses.`}
                onChange={(e) => setMeses(e.target.value)}
              />
              {politica.data.actualizadaEn && (
                <p className="small text-body-secondary mt-2 mb-0">
                  Última actualización: {formatearFechaHora(politica.data.actualizadaEn)}
                  {politica.data.actualizadaPor ? ` por ${politica.data.actualizadaPor.nombre}` : ''}.
                </p>
              )}
              {aviso && (
                <Alert variant="success" role="status" className="mt-3 mb-0" dismissible onClose={() => setAviso('')}>
                  {aviso}
                </Alert>
              )}
              {puedeAdministrar && (
                <Boton type="submit" className="mt-3" cargando={guardar.isPending}>
                  Guardar política
                </Boton>
              )}
            </form>
          )}
        </Tarjeta>
      </Col>
    </Row>
  );
}
