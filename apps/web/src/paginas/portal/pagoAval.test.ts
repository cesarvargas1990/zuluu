import { describe, expect, it } from 'vitest';
import { referenciasDeUnidad, urlPagoAval } from './pagoAval';

const AVAL = 'https://www.avalpaycenter.com/wps/portal/portal-de-pagos/web/pagos-aval/resultado-busqueda/realizar-pago?idConv=00020715&origen=buscar';
const decodificar = (u: URL, clave: string) => Buffer.from(u.searchParams.get(clave) ?? '', 'base64').toString('utf8');

describe('urlPagoAval', () => {
  it('separa la unidad en villa y bloque y lo que no cabe no se envía', () => {
    expect(referenciasDeUnidad('101-1')).toEqual({ villa: '101', bloque: '1' });
    expect(referenciasDeUnidad('101-10')).toEqual({ villa: '101', bloque: '10' });
    expect(referenciasDeUnidad('villa 01')).toEqual({ villa: '01' });
    expect(referenciasDeUnidad('12-345')).toEqual({ villa: '12' });
    expect(referenciasDeUnidad('Casa club')).toEqual({});
  });

  it('agrega refs y valor sin perder idConv ni origen', () => {
    const u = new URL(urlPagoAval(AVAL, '101-1', '1250000.40'));
    expect(u.searchParams.get('idConv')).toBe('00020715');
    expect(u.searchParams.get('origen')).toBe('buscar');
    expect(JSON.parse(decodificar(u, 'refs'))).toEqual([{ position: 1, reference: '101' }, { position: 2, reference: '1' }]);
    expect(decodificar(u, 'payment')).toBe('1250000');
  });

  it('sin saldo vencido no precarga el valor; otras pasarelas no se tocan', () => {
    const u = new URL(urlPagoAval(AVAL, '101-1', 0));
    expect(u.searchParams.has('payment')).toBe(false);
    expect(urlPagoAval('https://pagos.ejemplo.test/x?a=1', '101-1', 5000)).toBe('https://pagos.ejemplo.test/x?a=1');
  });
});
