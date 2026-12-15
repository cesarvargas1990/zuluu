import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { cifrarArchivo, descifrarArchivo } from './cifrado-archivos';

const clave = randomBytes(32);
const original = Buffer.from('documento ficticio con contenido');

describe('cifrado de archivos en reposo', () => {
  it('cifra y recupera el contenido; en disco no queda en claro', () => {
    const c = cifrarArchivo(original, clave);
    expect(c.includes(original)).toBe(false);
    expect(descifrarArchivo(c, clave).equals(original)).toBe(true);
  });
  it('lee sin cambios los archivos anteriores al cifrado', () =>
    expect(descifrarArchivo(original, clave).equals(original)).toBe(true));
  it('sin clave configurada guarda tal cual', () =>
    expect(cifrarArchivo(original, undefined).equals(original)).toBe(true));
  it('detecta alteración, clave errada o falta de clave', () => {
    const c = cifrarArchivo(original, clave);
    const alterado = Buffer.from(c);
    alterado[alterado.length - 1]! ^= 1;
    expect(() => descifrarArchivo(alterado, clave)).toThrow();
    expect(() => descifrarArchivo(c, randomBytes(32))).toThrow();
    expect(() => descifrarArchivo(c, undefined)).toThrow(/DOCUMENTOS_ENC_KEY/);
  });
});
