export interface Politica {
  frecuenciaHoras: number;
  diarios: number;
  semanales: number;
  mensuales: number;
}

export const POLITICA_DEFECTO: Politica = {
  frecuenciaHoras: 24,
  diarios: 7,
  semanales: 4,
  mensuales: 12,
};

/** Objetivos de la especificación §10. */
export const RPO_HORAS = 24;
export const RTO_HORAS = 8;
export const DISCO_MINIMO_MB = 2048;

export interface EjecucionResumen {
  tipo: string;
  resultado: string;
  inicio: Date;
  discoLibreMb: number | null;
  detalle: string | null;
}

export interface Alerta {
  codigo: 'SIN_RESPALDO' | 'FALLO' | 'DISCO';
  mensaje: string;
}

/** `ejecuciones` en orden de la más reciente a la más antigua. */
export function alertasRespaldo(ejecuciones: EjecucionResumen[], ahora = new Date()): Alerta[] {
  const alertas: Alerta[] = [];
  const exitoso = ejecuciones.find((e) => e.tipo === 'RESPALDO' && e.resultado === 'EXITOSO');
  // Una hora de holgura: la tarea corre cada 15 min y el respaldo tarda.
  const limite = (RPO_HORAS + 1) * 3_600_000;
  const fallos = ['RESPALDO', 'COPIA_EXTERNA', 'RESTAURACION'].filter(
    (tipo) => ejecuciones.find((e) => e.tipo === tipo)?.resultado === 'FALLIDO',
  );
  if (fallos.length > 0)
    alertas.push({
      codigo: 'FALLO',
      mensaje: 'La última ejecución de respaldo, copia externa o prueba de restauración falló.',
    });
  if (!exitoso || ahora.getTime() - exitoso.inicio.getTime() > limite) {
    if (fallos.length === 0 || !exitoso)
      alertas.push({
        codigo: 'SIN_RESPALDO',
        mensaje: `No hay un respaldo exitoso dentro del plazo (RPO ${RPO_HORAS} h).`,
      });
  }
  const disco = ejecuciones.find((e) => e.discoLibreMb !== null)?.discoLibreMb;
  if (disco != null && disco < DISCO_MINIMO_MB)
    alertas.push({
      codigo: 'DISCO',
      mensaje: `Queda poco espacio en el servidor de respaldos (${disco} MB).`,
    });
  return alertas;
}
