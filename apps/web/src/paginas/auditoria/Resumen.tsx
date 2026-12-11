import { useQuery } from '@tanstack/react-query';
import {
  CRITICIDADES,
  ETIQUETA_CRITICIDAD,
  ETIQUETA_MODULO_AUDITORIA,
  type ResumenAuditoriaDto,
} from '@zulu/shared';
import { useState } from 'react';
import Col from 'react-bootstrap/Col';
import Row from 'react-bootstrap/Row';
import { auditoriaApi } from '@/api/auditoria';
import { Campo } from '@/componentes/ui';
import { KpiCard } from '@/componentes/dashboard/KpiCard';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { useSesion } from '@/sesion/useSesion';
import { formatearFechaHora, formatearNumero, rangoPorDefecto } from '../auditoriaFormato';
import { ErrorConReintento, Esqueleto } from '../auditoriaUi';

const ICONO_CRITICIDAD = {
  INFORMATIVO: 'bi-info-circle',
  BAJO: 'bi-arrow-down-circle',
  MEDIO: 'bi-exclamation-circle',
  ALTO: 'bi-exclamation-triangle',
  CRITICO: 'bi-exclamation-octagon',
} as const;

function estadoIntegridad(r: ResumenAuditoriaDto['integridad']) {
  if (!r) return { valor: 'Sin verificar', detalle: 'Aún no se ha ejecutado la verificación.' };
  return {
    valor: r.ok ? 'Íntegra' : 'Comprometida',
    detalle: `${formatearNumero(r.verificados)} registros · ${formatearFechaHora(r.verificadoEn)}`,
  };
}

export function Resumen() {
  const { condominioActivo } = useSesion();
  const [rango, setRango] = useState(rangoPorDefecto);
  const valido = rango.desde !== '' && rango.hasta !== '' && rango.desde <= rango.hasta;
  const consulta = useQuery({
    queryKey: ['auditoria', condominioActivo?.condominioId, 'resumen', rango],
    queryFn: () => auditoriaApi.resumen(rango.desde, rango.hasta),
    enabled: valido,
  });
  const r = consulta.data;
  const maximo = Math.max(1, ...(r?.porModulo.map((m) => m.total) ?? [1]));

  return (
    <div>
      <form className="row g-2 mb-3" aria-label="Período del resumen" onSubmit={(e) => e.preventDefault()}>
        <Col xs={6} md={3}>
          <Campo
            etiqueta="Resumen desde"
            type="date"
            value={rango.desde}
            max={rango.hasta || undefined}
            onChange={(e) => setRango({ ...rango, desde: e.target.value })}
          />
        </Col>
        <Col xs={6} md={3}>
          <Campo
            etiqueta="Resumen hasta"
            type="date"
            value={rango.hasta}
            min={rango.desde || undefined}
            onChange={(e) => setRango({ ...rango, hasta: e.target.value })}
          />
        </Col>
      </form>
      {!valido && <p className="text-danger">La fecha inicial debe ser anterior o igual a la final.</p>}
      {valido && consulta.isPending && <Esqueleto />}
      {valido && consulta.isError && (
        <ErrorConReintento error={consulta.error} alReintentar={() => void consulta.refetch()} />
      )}
      {r && (
        <>
          <Row className="g-3 mb-4">
            <Col sm={6} xl={3}>
              <KpiCard etiqueta="Eventos registrados" valor={formatearNumero(r.totalEventos)} icono="bi-journal-check" />
            </Col>
            <Col sm={6} xl={3}>
              <KpiCard etiqueta="Alertas abiertas" valor={formatearNumero(r.alertasAbiertas)} icono="bi-bell" />
            </Col>
            <Col sm={6} xl={3}>
              <KpiCard etiqueta="Accesos fallidos" valor={formatearNumero(r.accesosFallidos)} icono="bi-shield-exclamation" />
            </Col>
            <Col sm={6} xl={3}>
              <KpiCard
                etiqueta="Integridad de los registros"
                valor={estadoIntegridad(r.integridad).valor}
                detalle={estadoIntegridad(r.integridad).detalle}
                icono="bi-patch-check"
              />
            </Col>
          </Row>
          <section aria-label="Eventos por criticidad" className="mb-4">
            <h2 className="h5">Eventos por criticidad</h2>
            <Row className="g-3">
              {CRITICIDADES.map((c) => (
                <Col key={c} xs={6} md={4} xl>
                  <KpiCard
                    etiqueta={ETIQUETA_CRITICIDAD[c]}
                    valor={formatearNumero(r.porCriticidad[c])}
                    icono={ICONO_CRITICIDAD[c]}
                  />
                </Col>
              ))}
            </Row>
          </section>
          <section aria-label="Eventos por módulo">
            <h2 className="h5">Eventos por módulo</h2>
            {r.porModulo.length === 0 ? (
              <EstadoVacio icono="bi-bar-chart" titulo="Sin eventos en el período">
                Cambie las fechas para consultar otro período.
              </EstadoVacio>
            ) : (
              <ul className="list-unstyled mb-0">
                {r.porModulo.map((m) => (
                  <li key={m.modulo} className="mb-2">
                    <div className="d-flex justify-content-between small">
                      <span>{ETIQUETA_MODULO_AUDITORIA[m.modulo]}</span>
                      <span className="fw-semibold">{formatearNumero(m.total)}</span>
                    </div>
                    <div className="barra-modulo" aria-hidden="true">
                      <span style={{ width: `${Math.round((m.total / maximo) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
