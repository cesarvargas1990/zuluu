/** REQ-016 · Reglas puras de reservas de zonas comunes. Las franjas se expresan en hora local de la copropiedad (Bogotá, UTC−5, sin horario de verano). */

export const ESTADOS_RESERVA = ['PENDIENTE', 'AUTORIZADA', 'RECHAZADA', 'CANCELADA', 'FINALIZADA'] as const;
export type EstadoReserva = (typeof ESTADOS_RESERVA)[number];

export const ORIGENES_BLOQUEO = ['MANTENIMIENTO', 'INSTITUCIONAL', 'OTRO'] as const;
export type OrigenBloqueo = (typeof ORIGENES_BLOQUEO)[number];

export const CONCEPTOS_PAGO_RESERVA = ['COBRO', 'DEPOSITO'] as const;
export type ConceptoPagoReserva = (typeof CONCEPTOS_PAGO_RESERVA)[number];

export const ESTADOS_PAGO_RESERVA = ['PENDIENTE', 'VALIDADO', 'RECHAZADO', 'DEVUELTO'] as const;
export type EstadoPagoReserva = (typeof ESTADOS_PAGO_RESERVA)[number];

export const TIPOS_NOVEDAD_RESERVA = ['NOVEDAD', 'INCUMPLIMIENTO', 'DANO'] as const;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const aUtc = (f: string) => Date.parse(`${f}T00:00:00Z`);
const fechaValida = (f: string) => FECHA.test(f) && !Number.isNaN(aUtc(f)) && new Date(aUtc(f)).toISOString().slice(0, 10) === f;

/** Instante UTC de una fecha y hora locales de Bogotá. */
export const instanteLocal = (fecha: string, hora: string): Date => new Date(`${fecha}T${hora}:00-05:00`);

/** Dos franjas se cruzan solo si comparten tiempo: las contiguas (fin = inicio) son válidas (RN-02). */
export const seCruzan = (a: { inicio: Date; fin: Date }, b: { inicio: Date; fin: Date }) => a.inicio < b.fin && a.fin > b.inicio;

export interface ReglasZona {
  capacidad: number;
  horaApertura: string;
  horaCierre: string;
  duracionMinMin: number;
  duracionMaxMin: number;
  anticipacionMinDias: number;
  anticipacionMaxDias: number;
}

export const diasEntreFechas = (desde: string, hasta: string) => Math.round((aUtc(hasta) - aUtc(desde)) / 86_400_000);

/** CA-01/CA-02: configuración de zona coherente (aforo, horarios, duraciones, anticipación). */
export function validarZona(z: ReglasZona & { tarifa: number; deposito: number }): { ok: boolean; mensaje?: string } {
  if (!(z.capacidad >= 1)) return { ok: false, mensaje: 'Aforo inválido' };
  if (!HORA.test(z.horaApertura) || !HORA.test(z.horaCierre) || aMin(z.horaApertura) >= aMin(z.horaCierre)) return { ok: false, mensaje: 'Horario inválido' };
  if (!(z.duracionMinMin >= 15) || z.duracionMaxMin < z.duracionMinMin || z.duracionMaxMin > aMin(z.horaCierre) - aMin(z.horaApertura)) return { ok: false, mensaje: 'Duración inválida' };
  if (z.anticipacionMinDias < 0 || z.anticipacionMaxDias < z.anticipacionMinDias) return { ok: false, mensaje: 'Anticipación inválida' };
  if (z.tarifa < 0 || z.deposito < 0) return { ok: false, mensaje: 'Tarifa inválida' };
  return { ok: true };
}

/** RN-01: valida la solicitud contra las reglas de la zona. Orden de mensajes fijo. */
export function validarSolicitud(z: ReglasZona, x: { fecha: string; horaInicio: string; horaFin: string; asistentes: number; hoy: string }): { ok: boolean; mensaje?: string } {
  if (!fechaValida(x.fecha) || !HORA.test(x.horaInicio) || !HORA.test(x.horaFin) || aMin(x.horaInicio) >= aMin(x.horaFin)) return { ok: false, mensaje: 'Franja inválida' };
  if (aMin(x.horaInicio) < aMin(z.horaApertura) || aMin(x.horaFin) > aMin(z.horaCierre)) return { ok: false, mensaje: 'Fuera del horario permitido' };
  const dur = aMin(x.horaFin) - aMin(x.horaInicio);
  if (dur < z.duracionMinMin || dur > z.duracionMaxMin) return { ok: false, mensaje: 'Duración fuera de lo permitido' };
  const dias = diasEntreFechas(x.hoy, x.fecha);
  if (dias < z.anticipacionMinDias || dias > z.anticipacionMaxDias) return { ok: false, mensaje: 'Fuera del plazo de anticipación' };
  if (!(x.asistentes >= 1) || x.asistentes > z.capacidad) return { ok: false, mensaje: 'Aforo excedido' };
  return { ok: true };
}

const TRANSICIONES: Record<EstadoReserva, readonly EstadoReserva[]> = {
  PENDIENTE: ['AUTORIZADA', 'RECHAZADA', 'CANCELADA'],
  AUTORIZADA: ['CANCELADA', 'FINALIZADA'],
  RECHAZADA: [],
  CANCELADA: [],
  FINALIZADA: [],
};

/** RN-03: rechazo y cancelación llevan motivo (lo exige el servicio); finalizar solo después del uso (`ahora` ≥ fin). */
export function evaluarTransicionReserva(desde: EstadoReserva, hacia: EstadoReserva, ctx?: { ahora: Date; fin: Date }): { ok: boolean; mensaje?: string } {
  if (!TRANSICIONES[desde].includes(hacia)) return { ok: false, mensaje: `No se puede pasar de ${desde} a ${hacia}.` };
  if (hacia === 'FINALIZADA' && ctx && ctx.ahora < ctx.fin) return { ok: false, mensaje: 'Solo se finaliza después del uso.' };
  return { ok: true };
}

/** Horas habilitadas de una zona entre dos fechas (ambas incluidas). */
export const horasHabilitadas = (z: Pick<ReglasZona, 'horaApertura' | 'horaCierre'>, inicio: string, fin: string): number =>
  ((aMin(z.horaCierre) - aMin(z.horaApertura)) / 60) * (diasEntreFechas(inicio, fin) + 1);

/** CA-06: ocupación efectiva = horas autorizadas o finalizadas / horas habilitadas × 100; sin horas habilitadas, no aplica. */
export function ocupacionPorcentaje(horasOcupadas: number, horasDisponibles: number): number | null {
  if (!(horasDisponibles > 0)) return null;
  return Math.round((horasOcupadas / horasDisponibles) * 1000) / 10;
}
