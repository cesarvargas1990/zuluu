/**
 * Cruce de una fila del Excel con los propietarios que ya existen (funciones puras).
 * Ante la duda no se cruza ni se crea: la fila queda con una observación.
 */
import { z } from 'zod';

export const CAMPOS_ACTUALIZABLES = ['nombre', 'tipoDocumento', 'numeroDocumento', 'telefono', 'correo', 'direccion'] as const;
export type CampoActualizable = (typeof CAMPOS_ACTUALIZABLES)[number];
export type Cambio = { campo: CampoActualizable; antes: string; despues: string };
export type Conocido = Record<CampoActualizable, string | null> & { id: string; unidades: Set<string> };

export const claveTexto = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
export const normalizarTipoDocumento = (v?: string | null) => {
  const tipo = v?.trim().toUpperCase() || null;
  return tipo === 'PASAPORTE' ? 'PA' : tipo;
};
const claveDocumento = (v?: string | null) => v?.replace(/\s/g, '').toLocaleLowerCase() ?? '';
const claveCorreo = (v?: string | null) => v?.trim().toLocaleLowerCase() ?? '';
export const correoValido = (v: string) => z.string().email().safeParse(v).success;

/** Forma en que se guarda cada dato; también sirve para saber si de verdad cambió. */
const comoSeGuarda = (campo: CampoActualizable, v?: string | null) => {
  const texto = v?.trim() ?? '';
  if (campo === 'nombre') return texto.replace(/\s+/g, ' ');
  if (campo === 'tipoDocumento') return normalizarTipoDocumento(texto) ?? '';
  if (campo === 'correo') return texto.toLowerCase();
  return texto;
};

/** Solo lo que viene lleno y es distinto: una celda vacía nunca borra un dato. */
export function calcularCambios(actual: Partial<Record<CampoActualizable, string | null>>, datos: Record<string, string>): Cambio[] {
  return CAMPOS_ACTUALIZABLES.flatMap((campo) => {
    const despues = comoSeGuarda(campo, datos[campo]);
    const antes = comoSeGuarda(campo, actual[campo]);
    return despues && despues !== antes ? [{ campo, antes, despues }] : [];
  });
}

/**
 * 1. Por número de documento (si el nombre cambió, además debe ser la misma unidad y el mismo tipo).
 * 2. Por nombre, con la misma unidad o el mismo correo (con otro documento, solo la misma unidad).
 */
export function cotejar(conocidos: Conocido[], datos: Record<string, string>): { propietario?: Conocido; alerta?: string } {
  const nombre = claveTexto(datos.nombre ?? '');
  const unidad = (datos.unidad ?? '').trim().toLocaleLowerCase();
  const documento = claveDocumento(datos.numeroDocumento);
  const tipo = normalizarTipoDocumento(datos.tipoDocumento);
  const correo = claveCorreo(datos.correo);
  if (!nombre) return {};

  const porDocumento = documento ? conocidos.filter((c) => claveDocumento(c.numeroDocumento) === documento) : [];
  if (porDocumento.length) {
    const mismoNombre = porDocumento.filter((c) => claveTexto(c.nombre ?? '') === nombre);
    if (mismoNombre.length === 1) return { propietario: mismoNombre[0] };
    const corregido = porDocumento.filter((c) => c.unidades.has(unidad) && (!tipo || !c.tipoDocumento || normalizarTipoDocumento(c.tipoDocumento) === tipo));
    if (corregido.length === 1) return { propietario: corregido[0] };
    return { alerta: `El documento ya pertenece a ${porDocumento[0]?.nombre}; requiere revisión` };
  }

  const homonimos = conocidos.filter((c) => claveTexto(c.nombre ?? '') === nombre);
  if (!homonimos.length) return {};
  const enUnidad = homonimos.filter((c) => c.unidades.has(unidad));
  if (enUnidad.length === 1) return { propietario: enUnidad[0] };
  const conCorreo = correo ? homonimos.filter((c) => claveCorreo(c.correo) === correo && (!documento || !c.numeroDocumento)) : [];
  if (!enUnidad.length && conCorreo.length === 1) return { propietario: conCorreo[0] };
  return { alerta: 'Nombre coincidente sin identificación suficiente; requiere revisión' };
}
