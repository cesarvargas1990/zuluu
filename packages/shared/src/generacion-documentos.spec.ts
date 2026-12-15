import { describe, expect, it } from 'vitest';
import {
  CATALOGO_VARIABLES, MODELOS_PLANTILLA, TIPOS_DOCUMENTO, aBloques, contextosRequeridos, diferenciaLineas, extraerVariables, marcasPendientes, renderizar, transicionDocumento, variablesDesconocidas,
} from './generacion-documentos';

describe('variables', () => {
  it('extrae sin repetir, sin importar mayúsculas ni espacios', () => {
    expect(extraerVariables('Hola {{ propietario.nombre }} y {{PROPIETARIO.nombre}} en {{unidad.codigo}}')).toEqual(['propietario.nombre', 'unidad.codigo']);
  });
  it('detecta variables que no existen y acepta las manuales', () => {
    expect(variablesDesconocidas('{{copropiedad.nombre}} {{inventada.dato}} {{manual.mensaje}}')).toEqual(['inventada.dato']);
  });
  it('deduce los contextos que hay que elegir', () => {
    expect(contextosRequeridos('{{cartera.saldo_total}} {{propietario.nombre}} {{copropiedad.nombre}}').sort()).toEqual(['propietario', 'unidad']);
  });
  it('el catálogo no repite claves y agrupa todas por módulo', () => {
    const claves = CATALOGO_VARIABLES.map((v) => v.clave);
    expect(new Set(claves).size).toBe(claves.length);
    expect(new Set(CATALOGO_VARIABLES.map((v) => v.modulo)).size).toBeGreaterThanOrEqual(8);
  });
});

describe('renderizar', () => {
  it('sustituye lo que existe y marca como pendiente lo que falta, sin inventar nada', () => {
    const r = renderizar('Señor {{propietario.nombre}}, saldo {{cartera.saldo_total}} {{manual.plazo}}', { 'propietario.nombre': 'María' });
    expect(r.texto).toBe('Señor María, saldo [PENDIENTE: Saldo total de cartera] [PENDIENTE: plazo]');
    expect(r.pendientes.map((p) => p.clave)).toEqual(['cartera.saldo_total', 'manual.plazo']);
  });
  it('un valor vacío cuenta como faltante y no se rellena con cero', () => {
    const r = renderizar('{{cartera.saldo_vencido}}', { 'cartera.saldo_vencido': '  ' });
    expect(r.pendientes).toHaveLength(1);
    expect(r.texto).toContain('PENDIENTE');
  });
  it('conserva el motivo por el que falta un dato', () => {
    const r = renderizar('{{cartera.saldo_total}}', {}, { 'cartera.saldo_total': 'Sin permiso para consultar cartera' });
    expect(r.pendientes[0]?.motivo).toBe('Sin permiso para consultar cartera');
  });
  it('las marcas pendientes se detectan en el texto editado', () => {
    expect(marcasPendientes('a [PENDIENTE: plazo] b [PENDIENTE: valor]')).toEqual(['plazo', 'valor']);
    expect(marcasPendientes('todo completo')).toEqual([]);
  });
});

describe('bloques y diferencias', () => {
  it('convierte el texto en bloques', () => {
    expect(aBloques('# Título\n\nlínea uno\nlínea dos\n\n- punto').map((b) => [b.tipo, b.texto])).toEqual([
      ['titulo', 'Título'], ['parrafo', 'línea uno\nlínea dos'], ['vineta', 'punto'],
    ]);
  });
  it('lee negrita, cursiva, alineación, listas numeradas y separador', () => {
    const b = aBloques('[derecha]Cali\n\nUno [b]dos [i]tres[/i][/b] ****4567 a_b\n\n1. primero\n2. segundo\n---');
    expect(b.map((x) => x.tipo)).toEqual(['parrafo', 'parrafo', 'numerada', 'numerada', 'separador']);
    expect(b[0]).toMatchObject({ alineacion: 'derecha', texto: 'Cali' });
    expect(b[1]!.lineas[0]).toEqual([{ texto: 'Uno ' }, { texto: 'dos ', negrita: true }, { texto: 'tres', negrita: true, cursiva: true }, { texto: ' ****4567 a_b' }]);
    expect(b[3]).toMatchObject({ numero: 2, texto: 'segundo' });
  });
  it('marca líneas agregadas y eliminadas entre versiones', () => {
    const d = diferenciaLineas('a\nb\nc', 'a\nc\nd');
    expect(d.filter((x) => x.tipo === 'eliminada').map((x) => x.texto)).toEqual(['b']);
    expect(d.filter((x) => x.tipo === 'agregada').map((x) => x.texto)).toEqual(['d']);
  });
});

describe('estados', () => {
  it('sigue el flujo y rechaza saltos', () => {
    expect(transicionDocumento('BORRADOR', 'enviar')).toBe('EN_REVISION');
    expect(transicionDocumento('EN_REVISION', 'aprobar')).toBe('APROBADO');
    expect(transicionDocumento('EN_REVISION', 'devolver')).toBe('BORRADOR');
    expect(transicionDocumento('BORRADOR', 'aprobar')).toBeNull();
    expect(transicionDocumento('APROBADO', 'enviar')).toBeNull();
    expect(transicionDocumento('ANULADO', 'anular')).toBeNull();
  });
});

describe('modelos', () => {
  it('cubren todos los tipos, usan solo variables válidas y no traen texto jurídico inventado', () => {
    expect(new Set(MODELOS_PLANTILLA.map((m) => m.tipo))).toEqual(new Set(TIPOS_DOCUMENTO));
    for (const m of MODELOS_PLANTILLA) {
      expect(variablesDesconocidas(`${m.asunto}\n${m.contenido}`), m.codigo).toEqual([]);
      expect(/\b(ley|decreto|art[íi]culo)\s+\d/i.test(m.contenido), m.codigo).toBe(false);
    }
  });
});
