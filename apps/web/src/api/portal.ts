import type { CapacidadPortal, PerfilPortal } from '@zulu/shared';
import { api } from './cliente';

export interface UnidadPortal {
  unidadId: string;
  codigo: string;
  tipo: string;
  perfil: PerfilPortal;
  capacidades: CapacidadPortal[];
}
export interface MedioPago {
  nombre: string;
  instrucciones: string;
}
export interface YoPortal {
  copropiedad: { razonSocial: string; logoData: string | null; colorPrimario: string | null; membrete: string | null };
  unidades: UnidadPortal[];
  mediosPago: MedioPago[];
  /** Pasarela de pago en línea de la copropiedad (https), si la Administración la configuró. */
  enlacePago: string | null;
}
export interface ObligacionPortal {
  id: string;
  numeroVisible: string;
  concepto: string;
  periodo: string;
  descripcion: string | null;
  fechaVencimiento: string;
  valor: string | number;
  saldo: string | number;
  vencida: boolean;
}
export interface MovimientoPortal {
  id: string;
  fecha: string;
  tipo: string;
  obligacion: string;
  concepto: string;
  periodo: string;
  descripcion: string | null;
  recaudo: string | null;
  cargo: string | number | null;
  abono: string | number | null;
  saldo: string | number;
}
export interface EstadoCuentaPortal {
  corte: string;
  unidad: { id: string; codigo: string; tipo: string };
  totales: { cargos: string | number; pagos: string | number; saldo: string | number; vencido: string | number; saldoAFavor: string | number };
  obligaciones: ObligacionPortal[];
  movimientos: MovimientoPortal[];
  pagosEnRevision: { id: string; numeroVisible: string; fechaPago: string; valor: string | number; estado: string }[];
}
export interface MesPortal {
  periodo: string;
  cuota: { valor: string | number; saldo: string | number; vencida: boolean } | null;
  comprobantes: PagoPortal[];
}
export interface PagoPortal {
  periodo: string | null;
  id: string;
  numeroVisible: string;
  fechaPago: string;
  valor: string | number;
  medio: string;
  referencia: string | null;
  estado: 'PENDIENTE' | 'VERIFICADO' | 'OBSERVADO' | 'ANULADO';
  observacionVerificacion: string | null;
  tieneSoporte: boolean;
}
export interface PqrsPortal {
  id: string;
  codigo: string;
  tipo: string;
  asunto: string;
  estado: string;
  unidad: string | null;
  fechaRadicacion: string;
  fechaVencimiento: string | null;
}
export interface PqrsDetallePortal extends PqrsPortal {
  descripcion: string;
  respuestas: { version: number; canal: string; contenido: string; fecha: string }[];
  historial: { tipo: string; descripcion: string; fecha: string }[];
}
export interface ZonaPortal {
  id: string;
  nombre: string;
  descripcion: string | null;
  capacidad: number;
  horaApertura: string;
  horaCierre: string;
  tarifa: string | number;
  deposito: string | number;
  reglas: string | null;
}
export interface DisponibilidadPortal {
  zona: { nombre: string; horaApertura: string; horaCierre: string };
  fecha: string;
  ocupado: { tipo: string; estado: string; horaInicio: string; horaFin: string }[];
}
export interface ReservaPortal {
  id: string;
  codigo: string;
  zona: string;
  inicio: string;
  fin: string;
  asistentes: number;
  estado: string;
  motivoDecision: string | null;
}
export interface VisitantePortal {
  id: string;
  unidad: string;
  nombre: string;
  documento: string | null;
  placa: string | null;
  fechaVisita: string;
  motivo: string | null;
  estado: EstadoVisitante;
  motivoDecision: string | null;
}
export type EstadoVisitante = 'SOLICITADA' | 'AUTORIZADA' | 'RECHAZADA' | 'CANCELADA';
export interface VisitanteAdmin extends VisitantePortal {
  registradoPor: string;
  registradoPorEmail: string;
  registradoEn: string;
}
export interface ComunicadoPortal {
  id: string;
  tipo: 'CIRCULAR' | 'COMUNICADO' | 'CONVOCATORIA';
  titulo: string;
  cuerpo: string;
  publicadoEn: string;
}
export interface NovedadPortal {
  tipo: 'VENCIMIENTO' | 'PQRS' | 'RESERVA' | 'COMUNICADO';
  titulo: string;
  detalle: string;
  fecha: string;
  ruta: string;
}

export const portalApi = {
  yo: () => api<YoPortal>('/portal/yo'),
  estadoCuenta: (u: string) => api<EstadoCuentaPortal>(`/portal/unidades/${u}/estado-cuenta`),
  pagos: (u: string) => api<PagoPortal[]>(`/portal/unidades/${u}/pagos`),
  meses: (u: string) => api<MesPortal[]>(`/portal/unidades/${u}/meses`),
  reportarPago: (d: { unidadId: string; periodo: string; fechaPago: string; valor: string; medio: string; referencia?: string; banco?: string; observacion?: string }, comprobante: File) => {
    const f = new FormData();
    for (const [campo, valor] of Object.entries(d)) if (valor) f.append(campo, valor);
    f.append('archivo', comprobante);
    return api<{ id: string }>('/portal/pagos', { metodo: 'POST', cuerpo: f });
  },
  subirSoporte: (id: string, archivo: File) => {
    const f = new FormData();
    f.append('archivo', archivo);
    return api(`/portal/pagos/${id}/soporte`, { metodo: 'POST', cuerpo: f });
  },
  pqrs: () => api<PqrsPortal[]>('/portal/pqrs'),
  pqrsDetalle: (id: string) => api<PqrsDetallePortal>(`/portal/pqrs/${id}`),
  radicarPqrs: (d: { unidadId: string; tipo: string; asunto: string; descripcion: string; claveIdempotencia: string }) =>
    api<{ id: string; codigo: string }>('/portal/pqrs', { metodo: 'POST', cuerpo: d }),
  zonas: () => api<ZonaPortal[]>('/portal/zonas'),
  disponibilidad: (zonaId: string, fecha: string) =>
    api<DisponibilidadPortal>(`/portal/zonas/${zonaId}/disponibilidad?fecha=${fecha}`),
  reservas: () => api<ReservaPortal[]>('/portal/reservas'),
  reservar: (d: { unidadId: string; zonaId: string; fecha: string; horaInicio: string; horaFin: string; asistentes: number; aceptoCondiciones: boolean }) =>
    api<{ id: string; codigo: string }>('/portal/reservas', { metodo: 'POST', cuerpo: d }),
  cancelarReserva: (id: string, motivo: string) =>
    api(`/portal/reservas/${id}/cancelar`, { metodo: 'POST', cuerpo: { motivo } }),
  visitantes: () => api<VisitantePortal[]>('/portal/visitantes'),
  solicitarVisitante: (d: { unidadId: string; nombre: string; documento?: string; placa?: string; fechaVisita: string; motivo?: string }) =>
    api('/portal/visitantes', { metodo: 'POST', cuerpo: d }),
  cancelarVisitante: (id: string) => api(`/portal/visitantes/${id}/cancelar`, { metodo: 'POST' }),
  comunicados: () => api<ComunicadoPortal[]>('/portal/comunicados'),
  novedades: () => api<NovedadPortal[]>('/portal/novedades'),
};

// ── Administración ──
export interface AccesoPortalAdmin {
  id: string;
  usuarioId: string;
  nombre: string;
  email: string;
  perfil: PerfilPortal;
  unidadId: string;
  unidad: string;
  propietarioId: string | null;
  activo: boolean;
  invitacionPendiente: boolean;
  creadoEn: string;
}
export interface ComunicadoAdmin extends ComunicadoPortal {
  anuladoEn: string | null;
  anuladoMotivo: string | null;
}

export const portalAdminApi = {
  accesos: () => api<AccesoPortalAdmin[]>('/portal-admin/accesos'),
  crearAcceso: (d: { nombre: string; email: string; perfil: PerfilPortal; unidadId: string; propietarioId?: string }) =>
    api<{ id: string; correoEnviado: boolean }>('/portal-admin/accesos', { metodo: 'POST', cuerpo: d }),
  cambiarAcceso: (id: string, activo: boolean) =>
    api(`/portal-admin/accesos/${id}`, { metodo: 'PATCH', cuerpo: { activo } }),
  resolverVisitante: (id: string, d: { decision: 'AUTORIZAR' | 'RECHAZAR'; motivo?: string }) =>
    api<{ id: string; estado: EstadoVisitante }>(`/portal-admin/visitantes/${id}/resolver`, { metodo: 'POST', cuerpo: d }),
  visitantes: (f: { unidadId?: string; desde?: string; hasta?: string; estado?: string }) => {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
    return api<VisitanteAdmin[]>(`/portal-admin/visitantes${q ? `?${q}` : ''}`);
  },
  comunicados: () => api<ComunicadoAdmin[]>('/portal-admin/comunicados'),
  publicar: (d: { tipo: string; titulo: string; cuerpo: string }) =>
    api('/portal-admin/comunicados', { metodo: 'POST', cuerpo: d }),
  anular: (id: string, motivo: string) =>
    api(`/portal-admin/comunicados/${id}/anular`, { metodo: 'POST', cuerpo: { motivo } }),
  enlacePago: () => api<{ url: string | null }>('/portal-admin/enlace-pago'),
  guardarEnlacePago: (url: string) => api<{ url: string | null }>('/portal-admin/enlace-pago', { metodo: 'PUT', cuerpo: { url } }),
  medios: () => api<MedioPago[]>('/portal-admin/medios-pago'),
  guardarMedios: (medios: MedioPago[]) =>
    api<MedioPago[]>('/portal-admin/medios-pago', { metodo: 'PUT', cuerpo: { medios } }),
};
