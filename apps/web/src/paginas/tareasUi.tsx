import type { Semaforo as TipoSemaforo } from '@zulu/shared';
import Badge from 'react-bootstrap/Badge';
import { Semaforo } from '@/componentes/dashboard/Semaforo';
import { ETIQUETA_ESTADO_TAREA } from './tareasEtiquetas';

/** El semáforo siempre lleva texto e ícono; el color solo refuerza. */
export function SemaforoTarea({ valor }: { valor: TipoSemaforo }) {
  if (valor === 'ROJO') return <Semaforo estado="urgente" texto="Vencida" />;
  if (valor === 'AMARILLO') return <Semaforo estado="riesgo" texto="Por vencer" />;
  if (valor === 'VERDE') return <Semaforo estado="tramite" texto="En plazo" />;
  if (valor === 'AZUL') return <Semaforo estado="cerrado" texto="Finalizada" />;
  return <Badge bg="secondary">Cancelada</Badge>;
}

const TONO: Record<string, string> = { PENDIENTE: 'secondary', EN_CURSO: 'primary', BLOQUEADA: 'warning', EN_REVISION: 'info', FINALIZADA: 'success', CANCELADA: 'dark' };
export const EstadoTareaBadge = ({ estado }: { estado: string }) => <Badge bg={TONO[estado] ?? 'secondary'}>{ETIQUETA_ESTADO_TAREA[estado] ?? estado}</Badge>;
