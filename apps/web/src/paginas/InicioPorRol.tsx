import { Navigate } from 'react-router';
import { useSesion } from '@/sesion/useSesion';
import { Inicio } from './Inicio';

/** El propietario aterriza en su portal; el personal, en el inicio de siempre. */
export function InicioPorRol() {
  const { condominioActivo } = useSesion();
  return condominioActivo?.rol === 'PROPIETARIO' ? <Navigate to="/portal" replace /> : <Inicio />;
}
