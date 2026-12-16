import { describe, expect, it } from 'vitest';
import {
  PLANTILLA_AUTORIZACION, PLANTILLA_POLITICA, pendientesTextoDatos, resolverTextoDatos, variablesNoAdmitidas,
} from './datos-personales';

describe('textos de datos personales', () => {
  it('las plantillas base solo usan variables admitidas', () => {
    expect(variablesNoAdmitidas(PLANTILLA_POLITICA + PLANTILLA_AUTORIZACION)).toEqual([]);
  });
  it('rechaza variables de personas o inexistentes', () => {
    expect(variablesNoAdmitidas('{{propietario.nombre}} {{copropiedad.nit}} {{x.y}}')).toEqual(['propietario.nombre', 'x.y']);
  });
  it('marca lo que falta y lo que hay que completar', () => {
    const t = resolverTextoDatos('{{copropiedad.nombre}} {{copropiedad.correo}} [completar plazos]', { 'copropiedad.nombre': 'Demo', 'copropiedad.correo': null });
    expect(t).toContain('Demo');
    expect(pendientesTextoDatos(t)).toEqual(['Correo de contacto', 'completar plazos']);
  });
});
