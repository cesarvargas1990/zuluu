import { useQuery } from '@tanstack/react-query';
import Card from 'react-bootstrap/Card';
import { Link } from 'react-router';
import { portalApi } from '@/api/portal';
import { dinero } from '@/paginas/recaudos/formato';
import { SelectorUnidad } from './comun';
import { urlPagoAval } from './pagoAval';
import { useUnidadPortal } from './usePortal';
import { EstadoVacio } from '@/componentes/dashboard/EstadoVacio';
import { PageHeader } from '@/componentes/dashboard/PageHeader';
import { Tarjeta } from '@/componentes/ui';
import { useTitulo } from '@/componentes/useTitulo';

/** Pago en línea: lleva a la pasarela de la copropiedad. El saldo se descuenta cuando la Administración verifica el comprobante. */
export function PortalPagar() {
  useTitulo('Pagar en línea');
  const { yo, unidades, unidadId, setUnidadId } = useUnidadPortal('estado_cuenta');
  const cuenta = useQuery({ queryKey: ['portal', 'cuenta', unidadId], queryFn: () => portalApi.estadoCuenta(unidadId), enabled: !!unidadId });
  const enlace = yo.data?.enlacePago;
  const vencido = Number(cuenta.data?.totales.vencido);
  return (
    <>
      <PageHeader titulo="Pagar en línea" descripcion={`Pague sus cuotas de ${yo.data?.copropiedad.razonSocial ?? 'la copropiedad'} desde la pasarela de pagos.`} />
      {yo.isPending ? (
        <p role="status" className="text-body-secondary">Cargando…</p>
      ) : !enlace ? (
        <Card><EstadoVacio icono="bi-credit-card" titulo="Pago en línea no disponible">La Administración aún no ha configurado el pago en línea. Consulte los medios de pago en <Link to="/portal/cuenta">Estado de cuenta</Link>.</EstadoVacio></Card>
      ) : (
        <Tarjeta>
          <SelectorUnidad unidades={unidades} valor={unidadId} alCambiar={setUnidadId} />
          <ol className="mb-4">
            <li>Pulse «Ir a pagar»: se abre la pasarela de pagos en una pestaña nueva{unidadId ? `, con su unidad${vencido > 0 ? ` y el valor vencido (${dinero(cuenta.data!.totales.vencido)})` : ''} ya escritos` : ''}.</li>
            <li>Revise los datos y realice el pago; puede cambiar el valor si va a pagar otra cantidad.</li>
            <li>Guarde el comprobante y súbalo en <Link to="/portal/cuenta">Estado de cuenta</Link>, en el mes que pagó.</li>
          </ol>
          <a className="btn btn-primary" href={urlPagoAval(enlace, unidades.find((u) => u.unidadId === unidadId)?.codigo, cuenta.data?.totales.vencido)} target="_blank" rel="noopener noreferrer">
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
