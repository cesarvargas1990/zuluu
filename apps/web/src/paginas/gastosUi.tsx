import Badge from 'react-bootstrap/Badge';
import { Semaforo } from '@/componentes/dashboard/Semaforo';
import { ETIQUETA_ALERTA, ETIQUETA_ESTADO_SOLICITUD } from './gastosEtiquetas';

const TONO: Record<string, string> = {
  BORRADOR: 'secondary', PENDIENTE: 'warning', APROBADO: 'info', RECHAZADO: 'danger', PARCIALMENTE_EJECUTADO: 'primary', EJECUTADO: 'success', CANCELADO: 'dark',
};
export const EstadoSolicitudBadge = ({ estado }: { estado: string }) => <Badge bg={TONO[estado] ?? 'secondary'}>{ETIQUETA_ESTADO_SOLICITUD[estado] ?? estado}</Badge>;

/** La alerta siempre lleva texto; el color solo refuerza. */
export function AlertaPresupuestal({ nivel }: { nivel: string }) {
  const texto = ETIQUETA_ALERTA[nivel] ?? nivel;
  if (nivel === 'AGOTADO' || nivel === 'CRITICO') return <Semaforo estado="urgente" texto={texto} />;
  if (nivel === 'ALERTA') return <Semaforo estado="riesgo" texto={texto} />;
  return <Semaforo estado="cerrado" texto={texto} />;
}
