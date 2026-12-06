import type { EstadoInforme, FrecuenciaInforme, TipoInforme } from '@zulu/shared';
import { api, apiArchivo } from './cliente';

export interface IndicadorInforme { clave: string; nombre: string; valor: number | string | null; unidad: 'cantidad' | 'COP' | '%'; nota?: string }
export interface SeccionInforme { clave: string; titulo: string; indicadores: IndicadorInforme[] }
export interface ContenidoInforme { periodo: { inicio: string; fin: string }; corte: string; generadoEn: string; secciones: SeccionInforme[]; fuentes: { modulo: string; estado: 'DISPONIBLE' | 'SIN_DATOS' | 'NO_DISPONIBLE'; consultadoEn: string; referencia: string; nota?: string }[]; comparativo: { periodo: { inicio: string; fin: string }; indicadores: Record<string, { anterior: number | string | null; variacion: number | null }> }; incompleto: boolean }
export interface FiltrosInforme { tipo?: TipoInforme; estado?: EstadoInforme; buscar?: string }
export interface FilaInforme { id: string; codigo: string; tipo: TipoInforme; titulo: string; periodoInicio: string; periodoFin: string; version: number; estado: EstadoInforme; corte: string | null; autor: string | null; programado: boolean }
export interface DetalleInforme { id: string; codigo: string; tipo: TipoInforme; titulo: string; periodoInicio: string; periodoFin: string; versiones: { numero: number; estado: EstadoInforme; corte: string; autor: string | null; publicadoEn: string | null }[]; version: { numero: number; estado: EstadoInforme; corte: string; secciones: string[]; filtros: Record<string, string>; observaciones: string | null; autor: string | null; destinatarios: { id: string; nombre: string | null }[]; contenido: ContenidoInforme }; puede: { editar: boolean; enviarRevision: boolean; revisar: boolean; publicar: boolean; archivar: boolean; nuevaVersion: boolean; exportar: boolean }; revisiones: { id: string; actor: string | null; decision: string; motivo: string | null; fecha: string }[]; exportaciones: { id: string; formato: string; actor: string | null; fecha: string }[]; eventos: { id: string; accion: string; actor: string | null; motivo: string | null; fecha: string }[] }
export interface GenerarInforme { tipo: TipoInforme; titulo: string; inicio: string; fin: string; corte?: string; secciones?: string[]; filtros?: { activoId?: string; responsableId?: string }; observaciones?: string }
export interface ProgramacionInforme { id: string; titulo: string; tipo: TipoInforme; frecuencia: FrecuenciaInforme; proxima: string; activa: boolean; destinatarios: number; informes: number }
const query = (f: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(f)) if (v) p.set(k, v); const s = p.toString(); return s ? `?${s}` : ''; };
const post = <T = { id: string; version: number; estado?: EstadoInforme; mensaje?: string }>(ruta: string, cuerpo: unknown = {}) => api<T>(ruta, { metodo: 'POST', cuerpo });
const versionRuta = (id: string, n: number, accion = '') => `/informes/${id}/versiones/${n}${accion ? `/${accion}` : ''}`;
export const informesApi = {
  catalogo: () => api<{ tipos: Record<TipoInforme, string[]>; areas: Record<TipoInforme, string> }>('/informes/catalogo'),
  previa: (d: Omit<GenerarInforme, 'titulo' | 'observaciones'>) => post<ContenidoInforme>('/informes/previa', d),
  listar: (f: FiltrosInforme = {}) => api<FilaInforme[]>(`/informes${query({ tipo: f.tipo, estado: f.estado, buscar: f.buscar })}`),
  generar: (d: GenerarInforme) => post<{ id: string; codigo: string; version: number; estado: EstadoInforme; incompleto: boolean; mensaje: string }>('/informes', d),
  detalle: (id: string, n?: number) => api<DetalleInforme>(n ? versionRuta(id, n) : `/informes/${id}`),
  editar: (id: string, n: number, d: Record<string, unknown>) => post(versionRuta(id, n, 'editar'), d),
  enviarRevision: (id: string, n: number) => post(versionRuta(id, n, 'revision')),
  devolver: (id: string, n: number, motivo: string) => post(versionRuta(id, n, 'devolver'), { motivo }),
  aprobar: (id: string, n: number) => post(versionRuta(id, n, 'aprobar')),
  publicar: (id: string, n: number, destinatarios: string[]) => post(versionRuta(id, n, 'publicar'), { destinatarios }),
  archivar: (id: string, n: number) => post(versionRuta(id, n, 'archivar')),
  nuevaVersion: (id: string) => post(`/informes/${id}/nueva-version`),
  exportar: (id: string, n: number, formato: 'pdf' | 'xlsx') => apiArchivo(`${versionRuta(id, n, 'exportar')}?formato=${formato}`),
  programaciones: () => api<ProgramacionInforme[]>('/informes/programaciones'),
  crearProgramacion: (d: Record<string, unknown>) => post('/informes/programaciones', d),
  ejecutarProgramaciones: () => post('/informes/programaciones/ejecutar'),
};
