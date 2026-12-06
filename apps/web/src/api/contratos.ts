import type { EstadoContratoEfectivo, VencimientoContrato } from '@zulu/shared';
import { api, apiArchivo } from './cliente';

export interface FilaContrato {
  id: string; numero: string; proveedorId: string; proveedor: string; objeto: string; valor: string; moneda: string; fechaInicio: string; fechaFin: string;
  estado: string; estadoEfectivo: EstadoContratoEfectivo; supervisor: string | null; version: number; vencimiento: VencimientoContrato;
}
export interface TableroContratos {
  total: number; porEstado: Record<string, number>; vigentes: number; vencidos: number; valorVigente: string; porVencer: number;
  obligacionesPendientes: number; obligacionesVencidas: number; cumplimiento: number | null;
}
export interface ItemAgenda {
  tipo: 'VENCIMIENTO_CONTRATO' | 'PREAVISO' | 'GARANTIA' | 'OBLIGACION'; contratoId: string; numero: string; referenciaId: string; fecha: string;
  descripcion: string; vencimiento: VencimientoContrato;
}
export interface Proveedor { id: string; nombre: string; nit: string; correo: string | null; telefono: string | null; activo: boolean; contratos: number }
export interface Ocurrencia { id: string; fechaLimite: string; estado: 'PENDIENTE' | 'EVIDENCIADA' | 'CUMPLIDA'; evidencia: string | null; vencimiento: VencimientoContrato }
export interface DetalleContrato {
  id: string; numero: string; objeto: string; valor: string; moneda: string; estado: string; estadoEfectivo: EstadoContratoEfectivo; version: number;
  fechaInicio: string; fechaFin: string; fechaPreaviso: string | null; condicionesPago: string | null; anticipaciones: number[];
  proveedor: { id: string; nombre: string; nit: string; correo: string | null }; supervisor: { id: string; nombre: string } | null;
  expedienteDigitalId: string; actaCierre: string | null; excepcionCierre: string | null; fechaCierre: string | null;
  versiones: { version: number; valor: string; fechaInicio: string; fechaFin: string; fechaPreaviso: string | null; condicionesPago: string | null }[];
  obligaciones: { id: string; parte: string; descripcion: string; frecuencia: string; ocurrencias: Ocurrencia[] }[];
  garantias: { id: string; tipo: string; numero: string; entidad: string | null; fechaInicio: string; fechaFin: string; revisada: boolean; vencimiento: VencimientoContrato }[];
  novedades: { id: string; tipo: string; fecha: string; motivo: string; estadoAprobacion: string; versionResultante: number | null }[];
  alertas: { id: string; tipo: string; diasAntes: number; estado: string; detalle: string | null }[];
  documentos: { id: string; nombre: string; categoria: string; versiones: number }[];
}
export interface FiltrosContratos { buscar?: string; estado?: string; proveedorId?: string }

const query = (f: FiltrosContratos) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};
const url = (id: string) => `/contratos/${id}`;
const post = (ruta: string, cuerpo: Record<string, unknown> = {}) => api(ruta, { metodo: 'POST', cuerpo });

export const contratosApi = {
  tablero: () => api<TableroContratos>('/contratos/tablero'),
  agenda: () => api<ItemAgenda[]>('/contratos/agenda'),
  listar: (f: FiltrosContratos = {}) => api<FilaContrato[]>(`/contratos${query(f)}`),
  listadoExcel: (f: FiltrosContratos = {}) => apiArchivo(`/contratos/reportes/listado${query(f)}`),
  proveedores: () => api<Proveedor[]>('/contratos/proveedores'),
  crearProveedor: (d: Record<string, unknown>) => post('/contratos/proveedores', d),
  actualizarProveedor: (id: string, d: Record<string, unknown>) => api(`/contratos/proveedores/${id}`, { metodo: 'PATCH', cuerpo: d }),
  crear: (d: Record<string, unknown>) => api<{ id: string; numero: string; mensaje: string }>('/contratos', { metodo: 'POST', cuerpo: d }),
  detalle: (id: string) => api<DetalleContrato>(url(id)),
  activar: (id: string) => post(`${url(id)}/activar`),
  estado: (id: string, d: Record<string, unknown>) => post(`${url(id)}/estado`, d),
  terminar: (id: string, d: Record<string, unknown>) => post(`${url(id)}/terminar`, d),
  archivar: (id: string, motivo: string) => post(`${url(id)}/archivar`, { motivo }),
  crearObligacion: (id: string, d: Record<string, unknown>) => post(`${url(id)}/obligaciones`, d),
  evidencia: (ocurrenciaId: string, evidencia: string) => post(`/contratos/ocurrencias/${ocurrenciaId}/evidencia`, { evidencia }),
  aprobarOcurrencia: (ocurrenciaId: string) => post(`/contratos/ocurrencias/${ocurrenciaId}/aprobar`),
  crearGarantia: (id: string, d: Record<string, unknown>) => post(`${url(id)}/garantias`, d),
  revisarGarantia: (garantiaId: string) => post(`/contratos/garantias/${garantiaId}/revisar`),
  crearNovedad: (id: string, d: Record<string, unknown>) => post(`${url(id)}/novedades`, d),
  aprobarNovedad: (novedadId: string) => post(`/contratos/novedades/${novedadId}/aprobar`),
  rechazarNovedad: (novedadId: string, motivo: string) => post(`/contratos/novedades/${novedadId}/rechazar`, { motivo }),
  procesarAlertas: () => api<{ enviadas: number; fallidas: number; omitidas: number }>('/contratos/alertas/procesar', { metodo: 'POST', cuerpo: {} }),
};
