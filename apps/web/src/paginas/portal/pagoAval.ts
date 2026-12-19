/**
 * Enlace de pago con la unidad y el valor ya escritos en AvalPayCenter.
 *
 * Aval lee `refs` (referencias del convenio por posición, en base64) y `payment` (valor, en base64).
 * No es una interfaz documentada: si dejara de funcionar, la página abre igual y la persona digita los datos.
 * Los campos de Aval tienen tope de largo (villa 3, bloque 2); un dato que no cabe no se envía.
 */
const MAX_VILLA = 3;
const MAX_BLOQUE = 2;
const MAX_VALOR = 19;

const base64 = (texto: string) => {
  const bytes = new TextEncoder().encode(texto);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

export const esAval = (url: string) => {
  try {
    const h = new URL(url).hostname;
    return h === 'avalpaycenter.com' || h.endsWith('.avalpaycenter.com');
  } catch {
    return false;
  }
};

/**
 * Toma los números del código: «101-1» → villa 101, bloque 1; «villa 01» → villa 01.
 * Lo que no cabe en el campo de Aval se omite.
 */
export function referenciasDeUnidad(codigo: string): { villa?: string; bloque?: string } {
  const [a, b] = codigo.match(/\d+/g) ?? [];
  return {
    ...(a && a.length <= MAX_VILLA ? { villa: a } : {}),
    ...(b && b.length <= MAX_BLOQUE ? { bloque: b } : {}),
  };
}

export function urlPagoAval(enlace: string, codigoUnidad?: string, valor?: number | string | null): string {
  if (!esAval(enlace)) return enlace;
  const url = new URL(enlace);
  const { villa, bloque } = codigoUnidad ? referenciasDeUnidad(codigoUnidad) : {};
  const refs = [
    ...(villa ? [{ position: 1, reference: villa }] : []),
    ...(bloque ? [{ position: 2, reference: bloque }] : []),
  ];
  if (refs.length) url.searchParams.set('refs', base64(JSON.stringify(refs)));
  const pesos = Math.round(Number(valor));
  if (Number.isFinite(pesos) && pesos > 0 && String(pesos).length <= MAX_VALOR) {
    url.searchParams.set('payment', base64(String(pesos)));
  }
  return url.toString();
}
