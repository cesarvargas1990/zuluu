import Badge from 'react-bootstrap/Badge';
import type { VencimientoPqrs } from '@zulu/shared';
import { Semaforo } from '@/componentes/dashboard/Semaforo';
import { ETIQUETA_ESTADO_PQRS } from './pqrsEtiquetas';

const TONO: Record<string, string> = { RADICADA: 'primary', EN_GESTION: 'info', RESPONDIDA: 'success', CERRADA: 'secondary', ANULADA: 'dark' };

export const EstadoPqrsBadge = ({ estado }: { estado: string }) => <Badge bg={TONO[estado] ?? 'secondary'}>{ETIQUETA_ESTADO_PQRS[estado] ?? estado}</Badge>;

/** Vencimiento con texto e ícono; "La solicitud está próxima a vencer" refuerza el aviso. */
export function VencimientoPqrsEtiqueta({ estado }: { estado: VencimientoPqrs }) {
  if (estado === 'VENCIDO') return <Semaforo estado="urgente" texto="Vencida" />;
  if (estado === 'PROXIMO') return <Semaforo estado="riesgo" texto="Próxima a vencer" />;
  if (estado === 'EN_PLAZO') return <Semaforo estado="tramite" texto="En plazo" />;
  return <Badge bg="secondary">Sin plazo definido</Badge>;
}
