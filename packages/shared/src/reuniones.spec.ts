import { describe, expect, it } from 'vitest';
import {
  armarBorradorActa, calcularQuorum, evaluarPublicacion, extraerSugerencias, fechaExplicita, marcaTiempo, parsearTranscripcionManual, transicionActa,
  type DatosBorrador,
} from './reuniones';

describe('quórum', () => {
  it('suma coeficientes de los presentes', () => {
    expect(calcularQuorum([{ presente: true, coeficiente: 30.5 }, { presente: true, coeficiente: 25 }, { presente: false, coeficiente: 40 }])).toEqual({ presentes: 2, coeficientePresente: 55.5, porcentaje: 55.5 });
  });
  it('no rellena con cero: sin coeficiente o sin presentes no hay porcentaje', () => {
    expect(calcularQuorum([{ presente: true, coeficiente: null }, { presente: true, coeficiente: 20 }]).porcentaje).toBeNull();
    expect(calcularQuorum([{ presente: false, coeficiente: 20 }]).porcentaje).toBeNull();
  });
});

describe('transcripción manual', () => {
  it('lee hora e interlocutor y no inventa lo que falta', () => {
    const s = parsearTranscripcionManual('[01:05] Ana Pérez: Buenos días\nSin nombre ni hora\n[1:02:03] Luis: Se aprueba el presupuesto');
    expect(s).toHaveLength(3);
    expect(s[0]).toMatchObject({ orden: 1, inicioSeg: 65, interlocutor: 'Ana Pérez', texto: 'Buenos días' });
    expect(s[1]).toMatchObject({ inicioSeg: null, interlocutor: null });
    expect(s[2]?.inicioSeg).toBe(3723);
  });
  it('formatea marcas de tiempo', () => {
    expect(marcaTiempo(65)).toBe('01:05');
    expect(marcaTiempo(3723)).toBe('1:02:03');
    expect(marcaTiempo(null)).toBe('--:--');
  });
});

describe('sugerencias por reglas', () => {
  const seg = (orden: number, texto: string) => ({ orden, inicioSeg: null, finSeg: null, interlocutor: null, texto });
  it('detecta decisiones, votaciones y compromisos con su segmento de origen', () => {
    const r = extraerSugerencias([
      seg(1, 'Buenas tardes a todos'),
      seg(2, 'Se aprueba el presupuesto de 2027'),
      seg(3, 'Votación: 40 votos a favor, 5 en contra y 2 abstenciones'),
      seg(4, 'Pedro se compromete a entregar el informe antes del 15/03/2027'),
    ]);
    expect(r.decisiones.map((d) => [d.tipo, d.segmentoOrden])).toEqual([['DECISION', 2], ['VOTACION', 3]]);
    expect(r.decisiones[1]).toMatchObject({ votosFavor: 40, votosContra: 5, votosAbstencion: 2 });
    expect(r.compromisos).toEqual([{ texto: expect.any(String), segmentoOrden: 4, fechaLimite: '2027-03-15' }]);
  });
  it('una votación sin números deja los conteos en null', () => {
    const r = extraerSugerencias([seg(1, 'Pasamos a la votación del punto 4')]);
    expect(r.decisiones[0]).toMatchObject({ tipo: 'VOTACION', votosFavor: null, votosContra: null });
  });
  it('fecha explícita inválida o ausente es null', () => {
    expect(fechaExplicita('el 31/02/2027')).toBeNull();
    expect(fechaExplicita('pronto')).toBeNull();
  });
});

describe('borrador por plantilla', () => {
  const base: DatosBorrador = {
    tipo: 'ASAMBLEA_ORDINARIA', titulo: 'Asamblea 2027', fecha: '2027-03-01 18:00', lugar: null, ordenDelDia: null,
    participantes: [{ nombre: 'Ana', calidad: 'PROPIETARIO', presente: true, coeficiente: null }], decisiones: [], compromisos: [], segmentos: [],
  };
  it('marca como pendiente lo que no está sustentado', () => {
    const t = armarBorradorActa(base);
    expect(t).toContain('[PENDIENTE: lugar de la reunión]');
    expect(t).toContain('[PENDIENTE: quórum verificado');
    expect(t).toContain('[PENDIENTE: orden del día]');
    expect(t).toContain('[PENDIENTE: transcripción de la reunión]');
  });
  it('no inventa el resultado de una votación sin conteos', () => {
    const t = armarBorradorActa({ ...base, decisiones: [{ tipo: 'VOTACION', texto: 'Cuota extra', votosFavor: null, votosContra: null, votosAbstencion: null }] });
    expect(t).toContain('[PENDIENTE: resultado de la votación]');
  });
  it('incluye responsable y fecha solo si existen', () => {
    const t = armarBorradorActa({ ...base, compromisos: [{ texto: 'Entregar informe', responsable: 'Pedro', fechaLimite: null }] });
    expect(t).toContain('responsable: Pedro');
    expect(t).toContain('[PENDIENTE: fecha de cumplimiento]');
  });
});

describe('estados y publicación', () => {
  it('transiciones del acta', () => {
    expect(transicionActa('BORRADOR', 'enviar')).toBe('EN_REVISION');
    expect(transicionActa('EN_REVISION', 'aprobar')).toBe('APROBADA');
    expect(transicionActa('BORRADOR', 'publicar')).toBeNull();
    expect(transicionActa('PUBLICADA', 'anular')).toBeNull();
  });
  it('no publica sin aprobación, firmantes, firmas completas ni marcas resueltas', () => {
    const ok = { estado: 'APROBADA' as const, firmantes: 2, firmas: 2, marcasPendientes: 0 };
    expect(evaluarPublicacion(ok).ok).toBe(true);
    expect(evaluarPublicacion({ ...ok, estado: 'EN_REVISION' }).ok).toBe(false);
    expect(evaluarPublicacion({ ...ok, firmantes: 0, firmas: 0 }).mensaje).toBe('Defina al menos un firmante');
    expect(evaluarPublicacion({ ...ok, firmas: 1 }).mensaje).toBe('Faltan firmas');
    expect(evaluarPublicacion({ ...ok, marcasPendientes: 1 }).ok).toBe(false);
  });
});
