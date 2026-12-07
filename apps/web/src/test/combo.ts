import { fireEvent, screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/** Abre un `Combo` y elige por el valor de la opción (como `selectOptions` en un select). */
export async function elegirOpcion(u: Pick<UserEvent, 'click'>, campo: Element, valor: string) {
  await u.click(campo);
  const opcion = screen.getAllByRole('option').find((o) => o.getAttribute('data-valor') === valor);
  if (!opcion) throw new Error(`No existe la opción "${valor}"`);
  fireEvent.click(opcion);
}
