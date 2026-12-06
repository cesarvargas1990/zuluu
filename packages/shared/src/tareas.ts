/** REQ-012 · Tareas y alertas: catálogos y reglas puras compartidas por API y web. Fechas como `YYYY-MM-DD` (zona America/Bogota). */

export const ESTADOS_TAREA = ['PENDIENTE', 'EN_CURSO', 'BLOQUEADA', 'EN_REVISION', 'FINALIZADA', 'CANCELADA'] as const;
export type EstadoTarea = (typeof ESTADOS_TAREA)[number];

export const PRIORIDADES_TAREA = ['BAJA', 'MEDIA', 'ALTA', 'URGENTE'] as const;
export type PrioridadTarea = (typeof PRIORIDADES_TAREA)[number];

export const CATEGORIAS_TAREA = ['ADMINISTRATIVA', 'FINANCIERA', 'JURIDICA', 'MANTENIMIENTO', 'AMBIENTAL', 'CONVIVENCIA', 'OTRA'] as const;
export type CategoriaTarea = (typeof CATEGORIAS_TAREA)[number];

export const ORIGENES_TAREA = ['MANUAL', 'JURIDICO', 'PQRS', 'CONTRATOS', 'GASTOS', 'CARTERA', 'OTRO'] as const;
export type OrigenTarea = (typeof ORIGENES_TAREA)[number];

export const FRECUENCIAS_SERIE = ['SEMANAL', 'MENSUAL', 'TRIMESTRAL', 'ANUAL'] as const;
export type FrecuenciaSerie = (typeof FRECUENCIAS_SERIE)[number];

export const TIPOS_ALERTA_TAREA = ['ASIGNACION', 'PROXIMA', 'VENCIMIENTO', 'VENCIDA', 'ESCALAMIENTO'] as const;
export type TipoAlertaTarea = (typeof TIPOS_ALERTA_TAREA)[number];

export type Semaforo = 'ROJO' | 'AMARILLO' | 'VERDE' | 'AZUL' | 'GRIS';

/** Propuestas de la especificación (§12); cada copropiedad puede configurarlas. */
export const UMBRAL_SEMAFORO_PROPUESTO = 3;
export const DIAS_ESCALAMIENTO_PROPUESTO = 1;

const aUtc = (f: string) => {
  const [a, m, d] = f.split('-').map(Number) as [number, number, number];
  return Date.UTC(a, m - 1, d);
};
const aFecha = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Días calendario de `desde` a `hasta` (negativo si `hasta` es anterior). */
export const diasEntre = (desde: string, hasta: string) => Math.round((aUtc(hasta) - aUtc(desde)) / 86_400_000);

/** RN-02: independiente del estado salvo finalizada (azul) y cancelada (gris). */
export function calcularSemaforo(x: { estado: EstadoTarea; vencimiento: string; hoy: string; umbral: number }): Semaforo {
  if (x.estado === 'FINALIZADA') return 'AZUL';
  if (x.estado === 'CANCELADA') return 'GRIS';
  const dias = diasEntre(x.hoy, x.vencimiento);
  if (dias < 0) return 'ROJO';
  return dias <= x.umbral ? 'AMARILLO' : 'VERDE';
}

const FLUJO: Record<EstadoTarea, readonly EstadoTarea[]> = {
  PENDIENTE: ['EN_CURSO', 'BLOQUEADA', 'CANCELADA'],
  EN_CURSO: ['PENDIENTE', 'BLOQUEADA', 'EN_REVISION', 'FINALIZADA', 'CANCELADA'],
  BLOQUEADA: ['EN_CURSO', 'CANCELADA'],
  EN_REVISION: ['EN_CURSO', 'FINALIZADA', 'CANCELADA'],
  FINALIZADA: ['EN_CURSO'],
  CANCELADA: [],
};

export function evaluarTransicionTarea(desde: EstadoTarea, hacia: EstadoTarea): { ok: boolean; mensaje?: string } {
  if (FLUJO[desde].includes(hacia)) return { ok: true };
  return { ok: false, mensaje: `No se puede pasar de ${desde} a ${hacia}.` };
}

/**
 * RN-05: alertas que corresponden hoy. Las claves únicas en base de datos evitan duplicados; aquí se devuelven
 * todas las vigentes (p. ej. una `PROXIMA` omitida un día se envía al siguiente) sin repetir por día.
 */
export function alertasDebidas(x: { estado: EstadoTarea; vencimiento: string; hoy: string; umbral: number; diasEscalamiento: number }): TipoAlertaTarea[] {
  if (x.estado === 'FINALIZADA' || x.estado === 'CANCELADA') return [];
  const dias = diasEntre(x.hoy, x.vencimiento);
  const salida: TipoAlertaTarea[] = [];
  if (dias > 0 && dias <= x.umbral) salida.push('PROXIMA');
  if (dias === 0) salida.push('VENCIMIENTO');
  if (dias < 0) salida.push('VENCIDA');
  if (-dias >= x.diasEscalamiento) salida.push('ESCALAMIENTO');
  return salida;
}

const sumarMeses = (f: string, meses: number, diaOriginal: number) => {
  const [a, m] = f.split('-').map(Number) as [number, number];
  const total = m - 1 + meses;
  const anio = a + Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return aFecha(Date.UTC(anio, mes, Math.min(diaOriginal, ultimo)));
};

/** Fechas de ocurrencia de una serie desde `inicio` hasta `hasta` (incluida), con tope de instancias. */
export function fechasSerie(inicio: string, frecuencia: FrecuenciaSerie, hasta: string, tope = 400): string[] {
  const diaOriginal = Number(inicio.slice(8, 10));
  const salida: string[] = [];
  for (let i = 0; salida.length < tope; i += 1) {
    const f = frecuencia === 'SEMANAL' ? aFecha(aUtc(inicio) + i * 7 * 86_400_000)
      : sumarMeses(inicio, i * (frecuencia === 'MENSUAL' ? 1 : frecuencia === 'TRIMESTRAL' ? 3 : 12), diaOriginal);
    if (f > hasta) break;
    salida.push(f);
  }
  return salida;
}
