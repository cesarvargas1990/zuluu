import { describe, expect, it } from 'vitest';
import { mesesDelPortal } from './portal';

describe('mesesDelPortal', () => {
  it('va de enero al mes actual, del más reciente al más antiguo', () => {
    expect(mesesDelPortal('2026-03-15')).toEqual(['2026-03', '2026-02', '2026-01']);
  });
  it('agrega meses anteriores con deuda y nunca futuros', () => {
    expect(mesesDelPortal('2026-01-02', ['2025-11', '2026-02'])).toEqual(['2026-01', '2025-11']);
  });
});
