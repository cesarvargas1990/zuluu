import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorApi } from '@/api/cliente';

export const mensajeDe = (e: unknown) => (e instanceof ErrorApi ? e.message : 'Ocurrió un error inesperado.');

/** Ejecuta una acción sobre la reunión, muestra el resultado y refresca el detalle. */
export function useAccion(reunionId: string) {
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const m = useMutation({
    mutationFn: async (a: { fn: () => Promise<unknown>; ok: string }) => {
      await a.fn();
      return a.ok;
    },
    onSuccess: async (ok) => {
      setError('');
      setAviso(ok);
      await qc.invalidateQueries({ queryKey: ['reunion', reunionId] });
      await qc.invalidateQueries({ queryKey: ['reuniones'] });
    },
    onError: (e) => { setAviso(''); setError(mensajeDe(e)); },
  });
  return { ejecutar: (fn: () => Promise<unknown>, ok: string) => m.mutate({ fn, ok }), error, aviso, cargando: m.isPending, avisar: setAviso, fallar: setError };
}
