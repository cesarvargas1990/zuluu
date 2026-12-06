/* eslint-disable @typescript-eslint/no-explicit-any */
import { api, apiArchivo } from './cliente';
const query=(f:object)=>{const p=new URLSearchParams();Object.entries(f).forEach(([k,v])=>{if(v)p.set(k,String(v))});const s=p.toString();return s?`?${s}`:''};
const post=<T=unknown>(ruta:string,cuerpo:unknown={})=>api<T>(ruta,{metodo:'POST',cuerpo});
const CAMPOS_NUMERICOS_ZONA = new Set(['capacidad', 'duracionMinMin', 'duracionMaxMin', 'anticipacionMinDias', 'anticipacionMaxDias']);
const numerosZona = (datos:Record<string,unknown>) => Object.fromEntries(Object.entries(datos).map(([campo,valor])=>[
  campo,
  CAMPOS_NUMERICOS_ZONA.has(campo) && typeof valor === 'string' ? Number(valor) : valor,
]));
const solicitudReserva = (datos:Record<string,unknown>) => ({
  ...datos,
  ...(typeof datos.asistentes === 'string' ? { asistentes: Number(datos.asistentes) } : {}),
  ...(datos.aceptoCondiciones !== undefined
    ? { aceptoCondiciones: datos.aceptoCondiciones === true || datos.aceptoCondiciones === 'on' || datos.aceptoCondiciones === 'true' }
    : {}),
});
export type EstadoReserva='PENDIENTE'|'AUTORIZADA'|'RECHAZADA'|'CANCELADA'|'FINALIZADA';
export interface FiltrosReservas {zonaId?:string;estado?:EstadoReserva;desde?:string;hasta?:string;buscar?:string}
export type ZonaReserva={id:string;nombre:string;descripcion?:string|null;capacidad:number;horaApertura:string;horaCierre:string;duracionMinMin:number;duracionMaxMin:number;anticipacionMinDias:number;anticipacionMaxDias:number;tarifa:string;deposito:string;reglas?:string|null;activa:boolean};
export type Reserva={id:string;codigo:string;zonaId:string;zona:string;solicitante:string;fecha:string;horaInicio:string;horaFin:string;asistentes:number;estado:EstadoReserva;};
export type DetalleReserva=Reserva & Record<string,any>;
export const reservasApi={zonas:()=>api<ZonaReserva[]>('/reservas/zonas'),crearZona:(d:Record<string,unknown>)=>post('/reservas/zonas',numerosZona(d)),actualizarZona:(id:string,d:Record<string,unknown>)=>api(`/reservas/zonas/${id}`,{metodo:'PATCH',cuerpo:numerosZona(d)}),disponibilidad:(zonaId:string,fecha:string)=>api<any>(`/reservas/disponibilidad${query({zonaId,fecha})}`),calendario:(desde:string,hasta:string)=>api<any>(`/reservas/calendario${query({desde,hasta})}`),tablero:(desde:string,hasta:string)=>api<any>(`/reservas/tablero${query({desde,hasta})}`),listar:(f:FiltrosReservas={})=>api<Reserva[]>(`/reservas${query(f)}`),radicar:(d:Record<string,unknown>)=>post<{id:string;mensaje:string}>('/reservas',solicitudReserva(d)),detalle:(id:string)=>api<DetalleReserva>(`/reservas/${id}`),autorizar:(id:string)=>post(`/reservas/${id}/autorizar`),rechazar:(id:string,motivo:string)=>post(`/reservas/${id}/rechazar`,{motivo}),cancelar:(id:string,motivo:string)=>post(`/reservas/${id}/cancelar`,{motivo}),finalizar:(id:string)=>post(`/reservas/${id}/finalizar`),reprogramar:(id:string,d:Record<string,unknown>)=>post(`/reservas/${id}/reprogramar`,d),confirmarReprogramacion:(id:string)=>post(`/reservas/${id}/reprogramacion/confirmar`),descartarReprogramacion:(id:string,motivo:string)=>post(`/reservas/${id}/reprogramacion/descartar`,{motivo}),registrarPago:(id:string,d:Record<string,unknown>)=>post(`/reservas/${id}/pagos`,d),decidirPago:(id:string,d:Record<string,unknown>)=>post(`/reservas/${id}/pagos/decision`,d),bloqueos:(zonaId?:string)=>api<any[]>(`/reservas/bloqueos${query({zonaId})}`),crearBloqueo:(d:Record<string,unknown>)=>post('/reservas/bloqueos',d),liberarBloqueo:(id:string)=>post(`/reservas/bloqueos/${id}/liberar`),novedad:(id:string,d:Record<string,unknown>)=>post(`/reservas/${id}/novedades`,d),recordatorios:()=>post('/reservas/recordatorios/procesar'),excel:(f:FiltrosReservas={})=>apiArchivo(`/reservas/reportes/listado${query(f)}`)};
