import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { CapacidadPortal } from '@zulu/shared';
import { portalApi } from '@/api/portal';

export const usePortalYo = () => useQuery({ queryKey: ['portal', 'yo'], queryFn: portalApi.yo });

/** Unidad con la que se está trabajando, limitada a las que el perfil habilita para la capacidad. */
export function useUnidadPortal(capacidad: CapacidadPortal) {
  const yo = usePortalYo();
  const [elegida, setElegida] = useState('');
  const unidades = (yo.data?.unidades ?? []).filter((u) => u.capacidades.includes(capacidad));
  const unidadId = unidades.some((u) => u.unidadId === elegida) ? elegida : (unidades[0]?.unidadId ?? '');
  return { yo, unidades, unidadId, setUnidadId: setElegida };
}
