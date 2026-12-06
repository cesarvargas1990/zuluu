import { createContext } from 'react';
import type { CondominioDeUsuario, RespuestaLogin, Yo } from '@/api/auth';

export type EstadoSesion =
  | { tipo: 'cargando' }
  | { tipo: 'anonimo'; aviso?: string }
  | { tipo: 'mfa'; yo: Yo }
  | { tipo: 'activa'; yo: Yo };

export interface ValorSesion {
  estado: EstadoSesion;
  condominioActivo: CondominioDeUsuario | null;
  elegirCondominio: (condominioId: string) => void;
  /** Tras iniciar sesión hay que escoger el condominio de trabajo (pantalla `/elegir-condominio`). */
  eleccionPendiente: boolean;
  /** Fija el condominio de trabajo y da por resuelta la elección del inicio de sesión. */
  confirmarCondominio: (condominioId: string) => void;
  /** Tras un login exitoso. */
  iniciar: (r: RespuestaLogin) => Promise<void>;
  /** Tras completar MFA: token con sesión elevada. */
  actualizarToken: (accessToken: string) => Promise<void>;
  salir: () => Promise<void>;
}

export const SESION_TERMINADA = 'Su sesión terminó. Ingrese de nuevo.';

export const ContextoSesion = createContext<ValorSesion | null>(null);

export const claveCondominio = (usuarioId: string) => `zulu:condominio:${usuarioId}`;

export function leerPreferencia(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

export function guardarPreferencia(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* almacenamiento no disponible: solo se pierde la preferencia */
  }
}

/** Las administradoras y quien trabaja en varios condominios eligen al iniciar sesión. */
export const debeElegirCondominio = (yo: Yo): boolean =>
  new Set(yo.condominios.map((c) => c.condominioId)).size > 1 ||
  yo.condominios.some((c) => c.rol === 'ADMINISTRADORA');

export const estadoPara = (yo: Yo): EstadoSesion =>
  yo.mfa.requerido && !yo.mfa.verificado ? { tipo: 'mfa', yo } : { tipo: 'activa', yo };