import { use } from 'react';
import type { Yo } from '@/api/auth';
import { ContextoSesion, type ValorSesion } from './sesion-contexto';

export function useSesion(): ValorSesion {
  const v = use(ContextoSesion);
  if (!v) throw new Error('useSesion debe usarse dentro de <SesionProvider>');
  return v;
}

/** Yo de una sesión activa (lanza si no hay sesión: usar dentro de rutas protegidas). */
export function useYo(): Yo {
  const { estado } = useSesion();
  if (estado.tipo !== 'activa' && estado.tipo !== 'mfa') throw new Error('Sin sesión');
  return estado.yo;
}