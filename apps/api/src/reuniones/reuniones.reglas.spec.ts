import { describe, expect, it } from 'vitest';
import { interpretarRango, parsearSugerenciasIa, validarEndpoint } from './reuniones.reglas';

describe('validarEndpoint', () => {
  it('acepta https público y quita la barra final', () => {
    expect(validarEndpoint('https://api.proveedor.com/v1/')).toEqual({ ok: true, url: 'https://api.proveedor.com/v1' });
  });
  it.each(['http://api.proveedor.com', 'https://localhost/x', 'https://10.0.0.5/x', 'https://192.168.1.2', 'https://172.20.1.1', 'https://169.254.169.254/latest', 'https://[::1]/', 'no es url'])('rechaza %s', (u) => {
    expect(validarEndpoint(u).ok).toBe(false);
  });
});

describe('parsearSugerenciasIa', () => {
  const validos = new Set([1, 2, 3]);
  it('descarta lo que no apunta a un segmento real', () => {
    const r = parsearSugerenciasIa('Claro: {"decisiones":[{"tipo":"DECISION","texto":"Se aprueba X","segmento":2},{"tipo":"VOTACION","texto":"Inventada","segmento":99}],"compromisos":[{"texto":"Pedro entrega","segmento":3,"fechaLimite":"2027-02-30"}]}', validos);
    expect(r.decisiones).toHaveLength(1);
    expect(r.descartadas).toBe(1);
    expect(r.compromisos[0]).toMatchObject({ segmentoOrden: 3, fechaLimite: null });
  });
  it('una respuesta que no es JSON válido no genera nada', () => {
    expect(parsearSugerenciasIa('no sé', validos)).toEqual({ decisiones: [], compromisos: [], descartadas: 0 });
    expect(parsearSugerenciasIa('{"decisiones":[{"tipo":"OTRO"}]}', validos).decisiones).toEqual([]);
  });
});

describe('interpretarRango', () => {
  it('interpreta rangos de bytes', () => {
    expect(interpretarRango('bytes=0-99', 1000)).toEqual({ inicio: 0, fin: 99 });
    expect(interpretarRango('bytes=900-', 1000)).toEqual({ inicio: 900, fin: 999 });
    expect(interpretarRango('bytes=-100', 1000)).toEqual({ inicio: 900, fin: 999 });
    expect(interpretarRango('bytes=2000-3000', 1000)).toBeNull();
    expect(interpretarRango(undefined, 1000)).toBeNull();
  });
});
