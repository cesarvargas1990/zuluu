import type {
  AlertaAuditoriaDto,
  EstadoAlertaAuditoria,
  EventoAuditoriaDto,
  FiltrosEventosAuditoria,
  PaginaEventosDto,
  PoliticaRetencionDto,
  ReglaAlertaDto,
  ResultadoIntegridadDto,
  ResumenAuditoriaDto,
} from '@zulu/shared';
import { api, apiArchivo, ErrorApi } from './cliente';

const CLAVES: (keyof FiltrosEventosAuditoria)[] = [
  'usuarioId',
  'modulo',
  'tipoOperacion',
  'criticidad',
  'desde',
  'hasta',
  'objetoTipo',
  'objetoId',
  'buscar',
  'limite',
  'cursor',
];

/** Query string con orden fijo; omite los filtros vacíos. */
export function consultaEventos(f: FiltrosEventosAuditoria = {}, previos: Record<string, string> = {}) {
  const p = new URLSearchParams(previos);
  for (const k of CLAVES) {
    const v = f[k];
    if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

export interface DiferenciaAuditoria {
  campo: string;
  antes: unknown;
  despues: unknown;
  cambio: 'agregado' | 'quitado' | 'modificado';
}

function aplanar(valor: unknown, prefijo: string, salida: Map<string, unknown>) {
  if (valor !== null && typeof valor === 'object' && !Array.isArray(valor)) {
    const entradas = Object.entries(valor as Record<string, unknown>);
    if (entradas.length === 0 && prefijo) salida.set(prefijo, {});
    for (const [k, v] of entradas) aplanar(v, prefijo ? `${prefijo}.${k}` : k, salida);
  } else if (prefijo) salida.set(prefijo, valor);
}

/** Campos que cambiaron entre `antes` y `despues` (objetos anidados con ruta «a.b»). */
export function diferenciasAuditoria(antes: unknown, despues: unknown): DiferenciaAuditoria[] {
  const a = new Map<string, unknown>();
  const d = new Map<string, unknown>();
  aplanar(antes, '', a);
  aplanar(despues, '', d);
  const salida: DiferenciaAuditoria[] = [];
  for (const campo of [...new Set([...a.keys(), ...d.keys()])].sort()) {
    const tieneA = a.has(campo);
    const tieneD = d.has(campo);
    if (tieneA && tieneD) {
      if (JSON.stringify(a.get(campo)) !== JSON.stringify(d.get(campo)))
        salida.push({ campo, antes: a.get(campo), despues: d.get(campo), cambio: 'modificado' });
    } else if (tieneD)
      salida.push({ campo, antes: undefined, despues: d.get(campo), cambio: 'agregado' });
    else salida.push({ campo, antes: a.get(campo), despues: undefined, cambio: 'quitado' });
  }
  return salida;
}

const post = <T>(ruta: string, cuerpo: unknown = {}) => api<T>(ruta, { metodo: 'POST', cuerpo });
const put = <T>(ruta: string, cuerpo: unknown) => api<T>(ruta, { metodo: 'PUT', cuerpo });

export const auditoriaApi = {
  eventos: (f: FiltrosEventosAuditoria) =>
    api<PaginaEventosDto>(`/auditoria/eventos${consultaEventos(f)}`),
  historial: (objetoTipo: string, objetoId: string) =>
    api<EventoAuditoriaDto[]>(
      `/auditoria/objetos/${encodeURIComponent(objetoTipo)}/${encodeURIComponent(objetoId)}/historial`,
    ),
  resumen: (desde: string, hasta: string) =>
    api<ResumenAuditoriaDto>(`/auditoria/resumen?desde=${desde}&hasta=${hasta}`),
  alertas: (estado?: EstadoAlertaAuditoria) =>
    api<AlertaAuditoriaDto[]>(`/auditoria/alertas${estado ? `?estado=${estado}` : ''}`),
  atenderAlerta: (id: string, estado: 'ATENDIDA' | 'DESCARTADA', nota: string) =>
    post<AlertaAuditoriaDto>(`/auditoria/alertas/${id}/atender`, { estado, nota }),
  procesarAlertas: () => post<{ nuevas?: number }>('/auditoria/alertas/procesar'),
  reglas: () => api<ReglaAlertaDto[]>('/auditoria/alertas/reglas'),
  guardarReglas: (reglas: ReglaAlertaDto[]) =>
    put<ReglaAlertaDto[]>('/auditoria/alertas/reglas', reglas),
  verificarIntegridad: () => post<ResultadoIntegridadDto>('/auditoria/integridad/verificar'),
  /** `null` si nunca se ha verificado (el API puede responder 404 o vacío). */
  ultimaIntegridad: async () => {
    try {
      return (await api<ResultadoIntegridadDto | null>('/auditoria/integridad/ultima')) ?? null;
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 404) return null;
      throw e;
    }
  },
  exportar: (formato: 'xlsx' | 'pdf', f: FiltrosEventosAuditoria) =>
    apiArchivo(`/auditoria/exportar${consultaEventos(f, { formato })}`),
  retencion: () => api<PoliticaRetencionDto>('/auditoria/retencion'),
  guardarRetencion: (meses: number) => put<PoliticaRetencionDto>('/auditoria/retencion', { meses }),
};
