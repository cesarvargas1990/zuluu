import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** Cifrado en reposo de los archivos en disco (AES-256-GCM): marca + iv(12) + tag(16) + datos. */
const MARCA = Buffer.from('ZENC1');

export const claveDocumentos = (valor = process.env.DOCUMENTOS_ENC_KEY): Buffer | undefined => {
  if (!valor) return undefined;
  const clave = Buffer.from(valor, 'base64');
  if (clave.length !== 32) throw new Error('DOCUMENTOS_ENC_KEY debe ser 32 bytes en base64');
  return clave;
};

export function cifrarArchivo(datos: Buffer, clave = claveDocumentos()): Buffer {
  if (!clave) return datos;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clave, iv);
  const cifrado = Buffer.concat([c.update(datos), c.final()]);
  return Buffer.concat([MARCA, iv, c.getAuthTag(), cifrado]);
}

/** Los archivos sin marca (anteriores al cifrado) se devuelven tal cual. */
export function descifrarArchivo(datos: Buffer, clave = claveDocumentos()): Buffer {
  if (!datos.subarray(0, MARCA.length).equals(MARCA)) return datos;
  if (!clave) throw new Error('El archivo está cifrado y falta DOCUMENTOS_ENC_KEY');
  const d = createDecipheriv('aes-256-gcm', clave, datos.subarray(5, 17));
  d.setAuthTag(datos.subarray(17, 33));
  return Buffer.concat([d.update(datos.subarray(33)), d.final()]);
}
