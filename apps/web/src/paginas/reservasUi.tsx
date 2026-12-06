import Badge from 'react-bootstrap/Badge';import {ETIQUETA_ESTADO_RESERVA} from './reservasEtiquetas';
export function EstadoReservaBadge({estado}:{estado:string}){const color=estado==='AUTORIZADA'||estado==='FINALIZADA'?'success':estado==='PENDIENTE'?'warning':estado==='RECHAZADA'?'danger':'secondary';return <Badge bg={color}>{ETIQUETA_ESTADO_RESERVA[estado]??estado}</Badge>}
