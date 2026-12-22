const TIPOS: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};
export const tipoDe = (nombre: string) => TIPOS[nombre.split('.').pop()?.toLowerCase() ?? ''];

/** ¿Se puede ver en pantalla (imagen o PDF)? Si no, solo se ofrece descargar. */
export const sePuedeVer = (nombre: string) => Boolean(tipoDe(nombre));

export const blobDeBase64 = (base64: string, tipo: string) =>
  new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: tipo });

