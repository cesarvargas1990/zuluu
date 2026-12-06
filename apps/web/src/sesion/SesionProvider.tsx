import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { authApi, type Yo } from '@/api/auth';
import { configurarCliente } from '@/api/cliente';
import { renovarSesion, token } from './token';
import {
  ContextoSesion,
  SESION_TERMINADA,
  claveCondominio,
  debeElegirCondominio,
  estadoPara,
  guardarPreferencia,
  leerPreferencia,
  type EstadoSesion,
  type ValorSesion,
} from './sesion-contexto';

export function SesionProvider({
  children,
  alSalir,
}: {
  children: ReactNode;
  alSalir?: () => void;
}) {
  const [estado, setEstado] = useState<EstadoSesion>({ tipo: 'cargando' });
  const [elegido, setElegido] = useState<string | null>(null);
  const [eleccionPendiente, setEleccionPendiente] = useState(false);
  const condominioRef = useRef<string | null>(null);

  const terminar = useCallback(
    (aviso?: string) => {
      token.fijar(null);
      setElegido(null);
      setEleccionPendiente(false);
      setEstado({ tipo: 'anonimo', aviso });
      alSalir?.();
    },
    [alSalir],
  );

  const cargarYo = useCallback(async () => {
    const yo = await authApi.yo();
    const preferido = leerPreferencia(claveCondominio(yo.id));
    const valido = yo.condominios.find((c) => c.condominioId === preferido) ?? yo.condominios[0];
    setElegido(valido?.condominioId ?? null);
    setEstado(estadoPara(yo));
    return yo;
  }, []);

  useEffect(() => {
    configurarCliente({
      obtenerToken: token.obtener,
      obtenerCondominio: () => condominioRef.current,
      renovar: renovarSesion,
      alTerminarSesion: () => terminar(SESION_TERMINADA),
    });
  }, [terminar]);

  useEffect(() => {
    let vigente = true;
    void (async () => {
      const ok = await renovarSesion();
      if (!vigente) return;
      if (!ok) return setEstado({ tipo: 'anonimo' });
      try {
        await cargarYo();
      } catch {
        if (vigente) setEstado({ tipo: 'anonimo' });
      }
    })();
    return () => {
      vigente = false;
    };
  }, [cargarYo]);

  const yo: Yo | null = estado.tipo === 'activa' || estado.tipo === 'mfa' ? estado.yo : null;
  const condominioActivo = yo?.condominios.find((c) => c.condominioId === elegido) ?? null;
  condominioRef.current = condominioActivo?.condominioId ?? null;

  const valor = useMemo<ValorSesion>(
    () => ({
      estado,
      condominioActivo,
      elegirCondominio: (id) => {
        if (!yo) return;
        guardarPreferencia(claveCondominio(yo.id), id);
        setElegido(id);
      },
      eleccionPendiente,
      confirmarCondominio: (id) => {
        if (!yo) return;
        guardarPreferencia(claveCondominio(yo.id), id);
        setElegido(id);
        setEleccionPendiente(false);
      },
      iniciar: async (r) => {
        token.fijar(r.accessToken);
        const nuevo = await cargarYo();
        setEleccionPendiente(debeElegirCondominio(nuevo));
      },
      actualizarToken: async (t) => {
        token.fijar(t);
        await cargarYo();
      },
      salir: async () => {
        try {
          await authApi.logout();
        } catch {
          /* la sesión local se cierra igual */
        }
        terminar();
      },
    }),
    [estado, condominioActivo, eleccionPendiente, yo, cargarYo, terminar],
  );

  return <ContextoSesion value={valor}>{children}</ContextoSesion>;
}