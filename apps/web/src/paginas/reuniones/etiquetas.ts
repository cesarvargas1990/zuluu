import { ETIQUETA_TIPO_REUNION, type EstadoActa, type EstadoReunion } from '@zulu/shared';

export { ETIQUETA_TIPO_REUNION };
export const ETIQUETA_ESTADO_REUNION: Record<EstadoReunion, string> = { PROGRAMADA: 'Programada', REALIZADA: 'Realizada', CANCELADA: 'Cancelada' };
export const ETIQUETA_ESTADO_ACTA: Record<EstadoActa, string> = {
  BORRADOR: 'Borrador', EN_REVISION: 'En revisión', APROBADA: 'Aprobada', PUBLICADA: 'Publicada', ANULADA: 'Anulada', SUPERADA: 'Superada',
};
export const ETIQUETA_CALIDAD: Record<string, string> = {
  PROPIETARIO: 'Propietario', APODERADO: 'Apoderado', MIEMBRO_CONSEJO: 'Miembro del consejo', MIEMBRO_COMITE: 'Miembro del comité', ADMINISTRADOR: 'Administrador', INVITADO: 'Invitado',
};
export const ETIQUETA_ESTADO_SUGERENCIA = { SUGERIDA: 'Sugerida: pendiente de validar', VALIDADA: 'Validada', DESCARTADA: 'Descartada' } as const;
export const ETIQUETA_PROVEEDOR: Record<string, string> = {
  MANUAL: 'Manual (pegar el texto)', SIMULADO: 'Simulado (solo pruebas)', OPENAI_COMPATIBLE: 'Servicio compatible con OpenAI', PLANTILLA: 'Plantillas y reglas (sin IA)', ANTHROPIC: 'Claude (Anthropic)',
};
export const TONO_ACTA: Record<EstadoActa, 'info' | 'aviso' | 'ok' | 'error'> = {
  BORRADOR: 'aviso', EN_REVISION: 'info', APROBADA: 'ok', PUBLICADA: 'ok', ANULADA: 'error', SUPERADA: 'info',
};

const formato = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });
export const fechaHora = (iso: string | null) => (iso ? formato.format(new Date(iso)) : '—');
export const fechaCorta = (f: string | null) => (f ? f.slice(0, 10).split('-').reverse().join('/') : '—');
export const tamanoLegible = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
/** `datetime-local` (hora de Bogotá) → ISO con zona. */
export const aInstante = (local: string) => `${local.length === 16 ? `${local}:00` : local}-05:00`;
