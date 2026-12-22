import { useQuery } from '@tanstack/react-query';
import Card from 'react-bootstrap/Card';
import Col from 'react-bootstrap/Col';
import Row from 'react-bootstrap/Row';
import { Link } from 'react-router';
import { NOMBRE_PERFIL_PORTAL } from '@zulu/shared';
import { portalApi } from '@/api/portal';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Alerta, Etiqueta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';
import { fecha } from '@/paginas/recaudos/formato';
import { useYo } from '@/sesion/useSesion';
import { usePortalYo } from './usePortal';

const ACCESOS = [
  { ruta: '/portal/cuenta', texto: 'Estado de cuenta y pagos', icono: 'bi-wallet2', capacidad: 'estado_cuenta' },
  { ruta: '/portal/pqrs', texto: 'Peticiones, quejas y reclamos', icono: 'bi-chat-left-text', capacidad: 'pqrs' },
  { ruta: '/portal/reservas', texto: 'Reservar zonas comunes', icono: 'bi-calendar-check', capacidad: 'reservas' },
  { ruta: '/portal/visitantes', texto: 'Autorizar visitantes', icono: 'bi-person-badge', capacidad: 'visitantes' },
  { ruta: '/portal/comunicados', texto: 'Comunicados y circulares', icono: 'bi-megaphone', capacidad: 'comunicados' },
] as const;

export function PortalInicio() {
  useTitulo('Mi portal');
  const yoSesion = useYo();
  const yo = usePortalYo();
  const novedades = useQuery({ queryKey: ['portal', 'novedades'], queryFn: portalApi.novedades });

  return (
    <>
      <PageHeader
        titulo={`Hola, ${yoSesion.nombre.split(' ')[0]}`}
        descripcion={yo.data ? `Portal de ${yo.data.copropiedad.razonSocial}` : 'Portal de propietarios'}
      />
      {yo.isError && <Alerta tono="error">No se pudo cargar su información.</Alerta>}
      {yo.data && yo.data.unidades.length === 0 && (
        <Alerta tono="aviso">
          No tiene unidades vinculadas vigentes. Comuníquese con la Administración de la copropiedad.
        </Alerta>
      )}
      {yo.data && yo.data.unidades.length > 0 && (
        <>
          <section aria-labelledby="mis-unidades" className="mb-4">
            <h2 id="mis-unidades" className="h5 mb-3">
              Mis unidades
            </h2>
            <ul className="list-inline mb-0">
              {yo.data.unidades.map((u) => (
                <li key={u.unidadId} className="list-inline-item mb-2">
                  <span className="border rounded px-3 py-2 d-inline-block">
                    <i className="bi bi-house-door me-2" aria-hidden="true" />
                    <strong>{u.codigo}</strong> <Etiqueta tono="info">{NOMBRE_PERFIL_PORTAL[u.perfil]}</Etiqueta>
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <Row className="g-3 mb-4">
            {[
              ...(yo.data.enlacePago && yo.data.unidades.some((u) => u.capacidades.includes('estado_cuenta'))
                ? [{ ruta: '/portal/pagar', texto: 'Pagar en línea', icono: 'bi-credit-card', capacidad: 'estado_cuenta' } as const]
                : []),
              ...ACCESOS,
            ].filter((a) => yo.data.unidades.some((u) => u.capacidades.includes(a.capacidad))).map((a) => (
              <Col key={a.ruta} sm={6} lg={4}>
                <Link to={a.ruta} className="text-decoration-none">
                  <Card className="h-100 kpi">
                    <Card.Body className="d-flex align-items-center gap-3">
                      <span className="kpi-icono" aria-hidden="true">
                        <i className={`bi ${a.icono}`} />
                      </span>
                      <span className="fw-semibold">{a.texto}</span>
                    </Card.Body>
                  </Card>
                </Link>
              </Col>
            ))}
          </Row>
        </>
      )}
      <section aria-labelledby="novedades">
        <h2 id="novedades" className="h5 mb-3">
          Novedades
        </h2>
        <Card>
          {novedades.isPending ? (
            <p role="status" className="p-3 mb-0 text-body-secondary">
              Cargando novedades…
            </p>
          ) : (novedades.data ?? []).length === 0 ? (
            <EstadoVacio icono="bi-bell" titulo="Sin novedades">
              Aquí verá vencimientos, respuestas a sus solicitudes, decisiones sobre reservas y comunicados.
            </EstadoVacio>
          ) : (
            <ul className="list-group list-group-flush">
              {novedades.data!.map((n, i) => (
                <li key={`${n.tipo}-${i}`} className="list-group-item">
                  <Link to={n.ruta} className="d-flex justify-content-between gap-3 text-decoration-none text-body">
                    <span>
                      <span className="d-block fw-semibold">{n.titulo}</span>
                      <span className="d-block small text-body-secondary">{n.detalle}</span>
                    </span>
                    <span className="small text-body-secondary text-nowrap">{fecha(n.fecha)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
    </>
  );
}
