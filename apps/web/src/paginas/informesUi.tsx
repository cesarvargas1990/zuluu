import Badge from 'react-bootstrap/Badge';
import type { EstadoInforme } from '@zulu/shared';
import { ETIQUETA_ESTADO_INFORME, ETIQUETA_FUENTE_INFORME } from './informesEtiquetas';
const tonos: Record<string, string> = { BORRADOR: 'secondary', EN_REVISION: 'warning', APROBADO: 'primary', PUBLICADO: 'success', ARCHIVADO: 'dark' };
export function EstadoInformeBadge({ estado }: { estado: EstadoInforme }) { return <Badge bg={tonos[estado] ?? 'secondary'}>{ETIQUETA_ESTADO_INFORME[estado] ?? estado}</Badge>; }
export function EstadoFuenteInforme({ estado }: { estado: string }) { return <Badge bg={estado === 'DISPONIBLE' ? 'success' : estado === 'SIN_DATOS' ? 'secondary' : 'danger'}>{ETIQUETA_FUENTE_INFORME[estado] ?? estado}</Badge>; }
