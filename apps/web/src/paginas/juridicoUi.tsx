import Badge from 'react-bootstrap/Badge';
import type { EstadoVencimiento } from '@zulu/shared';
import { Semaforo } from '@/componentes/dashboard/Semaforo';
import { ETIQUETA_ESTADO } from './juridicoEtiquetas';

const TONO_ESTADO: Record<string, string> = { ABIERTO: 'primary', EN_GESTION: 'info', SUSPENDIDO: 'warning', CERRADO: 'success', ARCHIVADO: 'secondary' };

export const EstadoExpediente = ({ estado }: { estado: string }) => (
  <Badge bg={TONO_ESTADO[estado] ?? 'secondary'}>{ETIQUETA_ESTADO[estado] ?? estado}</Badge>
);

/** Vencimiento siempre con texto e ícono; el color solo refuerza. */
export function Vencimiento({ estado }: { estado: EstadoVencimiento | null }) {
  if (estado === 'VENCIDA') return <Semaforo estado="urgente" texto="Vencida" />;
  if (estado === 'PROXIMA') return <Semaforo estado="riesgo" texto="Próxima a vencer" />;
  if (estado === 'EN_PLAZO') return <Semaforo estado="tramite" texto="En plazo" />;
  return <Badge bg="secondary">Sin fecha</Badge>;
}
