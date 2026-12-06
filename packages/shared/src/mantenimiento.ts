/** REQ-014 · Mantenimiento: catálogos y reglas puras compartidas por API y web. Fechas `YYYY-MM-DD` (America/Bogota). */
import { alertasDebidas, calcularSemaforo, type Semaforo, type TipoAlertaTarea } from './tareas';

export const ESTADOS_ORDEN = ['PROGRAMADA', 'EN_EJECUCION', 'EN_REVISION', 'CERRADA', 'CANCELADA'] as const;
export type EstadoOrden = (typeof ESTADOS_ORDEN)[number];

export const TIPOS_ORDEN = ['PREVENTIVO', 'CORRECTIVO'] as const;
export type TipoOrden = (typeof TIPOS_ORDEN)[number];

export const CATEGORIAS_ACTIVO = ['EQUIPO', 'INFRAESTRUCTURA', 'ZONA_COMUN', 'VEHICULO', 'OTRO'] as const;
export type CategoriaActivo = (typeof CATEGORIAS_ACTIVO)[number];

export const TIPOS_COSTO = ['MATERIAL', 'MANO_OBRA', 'OTRO'] as const;
export type TipoCosto = (typeof TIPOS_COSTO)[number];

export const FASES_EVIDENCIA = ['ANTES', 'DURANTE', 'DESPUES'] as const;
export type FaseEvidencia = (typeof FASES_EVIDENCIA)[number];
/** Categoría con la que se guardan las fotografías en el expediente digital (REQ-006), por fase. */
export const CATEGORIA_EVIDENCIA: Record<FaseEvidencia, string> = { ANTES: 'Evidencia antes', DURANTE: 'Evidencia durante', DESPUES: 'Evidencia después' };
/** Propuesta (§12): para cerrar se exige evidencia del antes y del después. */
export const FASES_REQUERIDAS: readonly FaseEvidencia[] = ['ANTES', 'DESPUES'];

/** Umbral propuesto de la especificación (RN-04): amarillo de 0 a 3 días. */
export const UMBRAL_SEMAFORO_ORDEN = 3;

const FLUJO: Record<EstadoOrden, readonly EstadoOrden[]> = {
  PROGRAMADA: ['EN_EJECUCION', 'CANCELADA'],
  EN_EJECUCION: ['EN_REVISION', 'CANCELADA'],
  EN_REVISION: ['EN_EJECUCION', 'CERRADA', 'CANCELADA'],
  CERRADA: [],
  CANCELADA: [],
};

export function evaluarTransicionOrden(desde: EstadoOrden, hacia: EstadoOrden): { ok: boolean; mensaje?: string } {
  if (FLUJO[desde].includes(hacia)) return { ok: true };
  return { ok: false, mensaje: `No se puede pasar de ${desde} a ${hacia}.` };
}

const comoTarea = (e: EstadoOrden) => (e === 'CERRADA' ? 'FINALIZADA' : e === 'CANCELADA' ? 'CANCELADA' : 'EN_CURSO') as 'FINALIZADA' | 'CANCELADA' | 'EN_CURSO';

export function semaforoOrden(x: { estado: EstadoOrden; plazo: string; hoy: string; umbral?: number }): Semaforo {
  return calcularSemaforo({ estado: comoTarea(x.estado), vencimiento: x.plazo, hoy: x.hoy, umbral: x.umbral ?? UMBRAL_SEMAFORO_ORDEN });
}

export function alertasOrden(x: { estado: EstadoOrden; plazo: string; hoy: string; umbral: number; diasEscalamiento: number }): TipoAlertaTarea[] {
  return alertasDebidas({ estado: comoTarea(x.estado), vencimiento: x.plazo, hoy: x.hoy, umbral: x.umbral, diasEscalamiento: x.diasEscalamiento });
}

export type ItemChecklist = { item: string; hecho: boolean };
export const checklistCompleto = (lista: readonly ItemChecklist[]) => lista.every((i) => i.hecho);

/** Fases requeridas que aún no tienen evidencia. */
export const evidenciasFaltantes = (presentes: readonly string[]): FaseEvidencia[] => FASES_REQUERIDAS.filter((f) => !presentes.includes(f));
