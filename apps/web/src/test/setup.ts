import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom no implementa matchMedia (lo usa el Offcanvas de React-Bootstrap): simular escritorio.
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

afterEach(() => cleanup());

// jsdom no calcula geometría; el editor visual la consulta al mover el cursor.
if (typeof window !== 'undefined') {
  const rects = () => [] as unknown as DOMRectList;
  const rect = () => new DOMRect(0, 0, 0, 0);
  for (const prototipo of [Range.prototype, Text.prototype] as unknown as Record<string, unknown>[]) {
    prototipo.getClientRects ??= rects;
    prototipo.getBoundingClientRect ??= rect;
  }
}
