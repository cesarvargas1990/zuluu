import { useQuery } from '@tanstack/react-query';
import Card from 'react-bootstrap/Card';
import { Link } from 'react-router';
import { portalApi } from '@/api/portal';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Tarjeta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';

/** Pago en línea: lleva a la pasarela de la copropiedad. El saldo se descuenta cuando la Administración verifica el comprobante. */
export function PortalPagar() {
  useTitulo('Pagar en línea');
  const yo = useQuery({ queryKey: ['portal', 'yo'], queryFn: portalApi.yo });
  const enlace = yo.data?.enlacePago;
  return (
    <>
      <PageHeader titulo="Pagar en línea" descripcion={`Pague sus cuotas de ${yo.data?.copropiedad.razonSocial ?? 'la copropiedad'} desde la pasarela de pagos.`} />
      {yo.isPending ? (
        <p role="status" className="text-body-secondary">Cargando…</p>
      ) : !enlace ? (
        <Card><EstadoVacio icono="bi-credit-card" titulo="Pago en línea no disponible">La Administración aún no ha configurado el pago en línea. Consulte los medios de pago en <Link to="/portal/cuenta">Estado de cuenta</Link>.</EstadoVacio></Card>
      ) : (
        <Tarjeta>
          <ol className="mb-4">
            <li>Pulse «Ir a pagar»: se abre la pasarela de pagos en una pestaña nueva.</li>
            <li>Busque su convenio, indique su unidad y realice el pago.</li>
            <li>Guarde el comprobante y súbalo en <Link to="/portal/cuenta">Estado de cuenta</Link>, en el mes que pagó.</li>
          </ol>
          <a className="btn btn-primary" href={enlace} target="_blank" rel="noopener noreferrer">
            <i className="bi bi-box-arrow-up-right me-2" aria-hidden="true" />
            Ir a pagar
            <span className="visually-hidden"> (se abre en una pestaña nueva)</span>
          </a>
          <p className="small text-body-secondary mt-3 mb-0">Es una pasarela externa. Su saldo se actualiza cuando la Administración verifica el comprobante, no al instante.</p>
        </Tarjeta>
      )}
    </>
  );
}
