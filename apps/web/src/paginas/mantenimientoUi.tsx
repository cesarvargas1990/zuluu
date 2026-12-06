import type { Semaforo as TipoSemaforo } from '@zulu/shared';
import Badge from 'react-bootstrap/Badge';
import { Semaforo } from '@/componentes/dashboard/Semaforo';
import { ETIQUETA_ESTADO_ORDEN } from './mantenimientoEtiquetas';
export function SemaforoOrden({ valor }: { valor: TipoSemaforo }) { if (valor === 'ROJO') return <Semaforo estado="urgente" texto="Vencida"/>; if (valor === 'AMARILLO') return <Semaforo estado="riesgo" texto="Por vencer"/>; if (valor === 'VERDE') return <Semaforo estado="tramite" texto="En plazo"/>; if (valor === 'AZUL') return <Semaforo estado="cerrado" texto="Cerrada"/>; return <Badge bg="secondary">Cancelada</Badge>; }
const tono: Record<string,string> = { PROGRAMADA:'secondary', EN_EJECUCION:'primary', EN_REVISION:'info', CERRADA:'success', CANCELADA:'dark' };
export const EstadoOrdenBadge = ({ estado }: { estado: string }) => <Badge bg={tono[estado] ?? 'secondary'}>{ETIQUETA_ESTADO_ORDEN[estado] ?? estado}</Badge>;
