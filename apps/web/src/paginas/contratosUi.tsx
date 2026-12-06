import Badge from 'react-bootstrap/Badge';
import type { VencimientoContrato } from '@zulu/shared';
import { Semaforo } from '@/componentes/dashboard/Semaforo';
import { ETIQUETA_ESTADO_CONTRATO } from './contratosEtiquetas';

const TONO: Record<string, string> = { BORRADOR: 'secondary', VIGENTE: 'success', VENCIDO: 'danger', SUSPENDIDO: 'warning', TERMINADO: 'dark', ARCHIVADO: 'secondary' };

export const EstadoContratoBadge = ({ estado }: { estado: string }) => <Badge bg={TONO[estado] ?? 'secondary'}>{ETIQUETA_ESTADO_CONTRATO[estado] ?? estado}</Badge>;

/** Vencimiento siempre con texto e ícono; el color solo refuerza. */
export function VencimientoContratoEtiqueta({ estado }: { estado: VencimientoContrato }) {
  if (estado === 'VENCIDO') return <Semaforo estado="urgente" texto="Vencido" />;
  if (estado === 'PROXIMO') return <Semaforo estado="riesgo" texto="Próximo a vencer" />;
  if (estado === 'EN_PLAZO') return <Semaforo estado="tramite" texto="En plazo" />;
  return <Badge bg="secondary">Sin fecha</Badge>;
}
