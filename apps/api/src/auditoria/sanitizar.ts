import { Prisma } from '@prisma/client';

const PATRON_SENSIBLE =
  /(password|secret|secreto|token|contrase[nñ]a|credencial|authorization|cookie|api[_-]?key|private[_-]?key|totp|clave(acceso|secreta|privada|api))/i;
const CLAVES_SENSIBLES = new Set(['hash', 'refreshhash', 'codigo', 'codigosrespaldo', 'clave', 'pin', 'otp', 'cvv']);
/** Valores que parecen credenciales (JWT o encabezado Bearer) aunque la clave sea inocente. */
const VALOR_CREDENCIAL = /^(eyJ[\w-]+\.[\w-]+\.[\w-]+|Bearer\s+\S+)$/;

const esSensible = (clave: string) =>
  PATRON_SENSIBLE.test(clave) || CLAVES_SENSIBLES.has(clave.toLowerCase());

/** Copia profunda sin contraseñas, secretos, tokens ni códigos MFA. Nunca auditar esos datos. */
export function sanitizar<T>(valor: T): T {
  if (valor === undefined || valor === null) return valor;
  if (valor instanceof Prisma.Decimal) return valor.toString() as T;
  if (Array.isArray(valor)) return valor.map((v) => sanitizar(v)) as T;
  if (valor instanceof Date) return valor;
  if (typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>)
        .filter(([k]) => !esSensible(k))
        .map(([k, v]) => [k, sanitizar(v)]),
    ) as T;
  }
  if (typeof valor === 'string' && VALOR_CREDENCIAL.test(valor)) return '[REDACTADO]' as T;
  return valor;
}
