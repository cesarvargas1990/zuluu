import { describe, expect, it } from 'vitest';
import {
  MESES_MINIMO_RETENCION_AUDITORIA,
  REGLAS_ALERTA_POR_DEFECTO,
  clasificarEvento,
  resumenEvento,
  validarReglaAlerta,
} from './auditoria-clasificacion';
import { TIPOS_REGLA_ALERTA } from './auditoria';

describe('clasificarEvento', () => {
  it('respaldos y datos personales (REQ-024)', () => {
    expect(clasificarEvento('respaldo.solicitado', 'solicitud_respaldo').modulo).toBe('ADMINISTRACION');
    expect(clasificarEvento('datos.solicitud_registrada', 'solicitud_titular').modulo).toBe('PROPIETARIOS');
  });
  it('accesos', () => {
    expect(clasificarEvento('auth.login_exitoso', 'sesion')).toEqual({ modulo: 'AUTENTICACION', tipoOperacion: 'ACCESO', criticidad: 'INFORMATIVO' });
    expect(clasificarEvento('auth.logout', 'sesion').tipoOperacion).toBe('ACCESO');
    expect(clasificarEvento('auth.login_fallido', 'usuario')).toMatchObject({ tipoOperacion: 'ACCESO_FALLIDO', criticidad: 'MEDIO' });
    expect(clasificarEvento('auth.login_bloqueado', 'usuario').criticidad).toBe('ALTO');
    expect(clasificarEvento('auth.reuso_renovacion', 'sesion').criticidad).toBe('CRITICO');
  });
  it('accesos no autorizados y seguridad', () => {
    expect(clasificarEvento('autorizacion.denegado', 'ruta')).toEqual({ modulo: 'SEGURIDAD', tipoOperacion: 'ACCESO_NO_AUTORIZADO', criticidad: 'ALTO' });
    expect(clasificarEvento('permiso.creado', 'permiso')).toMatchObject({ modulo: 'SEGURIDAD', tipoOperacion: 'SEGURIDAD', criticidad: 'ALTO' });
    expect(clasificarEvento('membresia.modificada', 'membresia').tipoOperacion).toBe('SEGURIDAD');
    expect(clasificarEvento('usuario.desactivado', 'usuario')).toMatchObject({ modulo: 'ADMINISTRACION', tipoOperacion: 'SEGURIDAD' });
    expect(clasificarEvento('parametros.mfa_global_cambiado', 'parametro_sistema').criticidad).toBe('CRITICO');
    expect(clasificarEvento('acceso_excepcional.usado', 'acceso_excepcional')).toMatchObject({ tipoOperacion: 'CONSULTA', criticidad: 'ALTO' });
  });
  it('finanzas: modificaciones altas y anulaciones críticas', () => {
    expect(clasificarEvento('recaudo.registrado', 'recaudo')).toEqual({ modulo: 'RECAUDOS', tipoOperacion: 'CREACION', criticidad: 'BAJO' });
    expect(clasificarEvento('recaudo.verificado', 'recaudo')).toMatchObject({ tipoOperacion: 'APROBACION', criticidad: 'ALTO' });
    expect(clasificarEvento('recaudo.anulado', 'recaudo')).toMatchObject({ tipoOperacion: 'ANULACION', criticidad: 'CRITICO' });
    expect(clasificarEvento('cartera.ajuste_aprobado', 'ajuste_cartera')).toMatchObject({ modulo: 'CARTERA', tipoOperacion: 'APROBACION', criticidad: 'ALTO' });
    expect(clasificarEvento('gasto.ejecucion_reversada', 'gasto_solicitud')).toMatchObject({ modulo: 'GASTOS', tipoOperacion: 'ANULACION', criticidad: 'CRITICO' });
    expect(clasificarEvento('presupuesto.aprobado', 'presupuesto').modulo).toBe('GASTOS');
    expect(clasificarEvento('cobro.anulada', 'cuenta_cobro').modulo).toBe('CUENTAS_COBRO');
  });
  it('exportaciones y consultas', () => {
    expect(clasificarEvento('cartera.reporte_exportado', 'cartera')).toMatchObject({ tipoOperacion: 'EXPORTACION', criticidad: 'ALTO' });
    expect(clasificarEvento('tarea.exportada', 'tarea')).toMatchObject({ tipoOperacion: 'EXPORTACION', criticidad: 'MEDIO' });
    expect(clasificarEvento('documentos.reporte.generado', 'expediente_digital').tipoOperacion).toBe('EXPORTACION');
    expect(clasificarEvento('juridico.expediente_consultado', 'expediente_juridico')).toMatchObject({ tipoOperacion: 'CONSULTA', modulo: 'JURIDICO' });
    expect(clasificarEvento('documentos.archivo.descargado', 'documento_digital').tipoOperacion).toBe('CONSULTA');
    expect(clasificarEvento('auditoria.consultada', 'auditoria')).toEqual({ modulo: 'AUDITORIA', tipoOperacion: 'CONSULTA', criticidad: 'INFORMATIVO' });
    expect(clasificarEvento('auditoria.exportada', 'auditoria')).toMatchObject({ modulo: 'AUDITORIA', tipoOperacion: 'EXPORTACION' });
  });
  it('creación, modificación, eliminación y desconocidos', () => {
    expect(clasificarEvento('propietario.creado', 'propietario')).toMatchObject({ modulo: 'PROPIETARIOS', tipoOperacion: 'CREACION', criticidad: 'BAJO' });
    expect(clasificarEvento('unidad.actualizada', 'unidad_privada')).toMatchObject({ tipoOperacion: 'MODIFICACION', criticidad: 'MEDIO' });
    expect(clasificarEvento('propietario.desactivado', 'propietario')).toMatchObject({ tipoOperacion: 'ELIMINACION', criticidad: 'ALTO' });
    expect(clasificarEvento('programador.ciclo', 'programador')).toMatchObject({ tipoOperacion: 'OTRO', criticidad: 'INFORMATIVO' });
    expect(clasificarEvento('cosa.rara', 'xyz')).toEqual({ modulo: 'OTRO', tipoOperacion: 'OTRO', criticidad: 'INFORMATIVO' });
  });
  it('el módulo cae al objetoTipo si la acción no lo identifica', () => {
    expect(clasificarEvento('x.creado', 'pqrs_caso').modulo).toBe('PQRS');
    expect(clasificarEvento('x.creado', 'mant_orden').modulo).toBe('MANTENIMIENTO');
  });
});

describe('atención de alertas', () => {
  it('«alerta_atendida» se clasifica como modificación del módulo de auditoría', () => {
    expect(clasificarEvento('auditoria.alerta_atendida', 'auditoria_alerta')).toMatchObject({ modulo: 'AUDITORIA', tipoOperacion: 'MODIFICACION' });
  });
});

describe('resumenEvento', () => {
  it('usa frases conocidas y, si no, una frase genérica en español', () => {
    expect(resumenEvento('auth.login_exitoso', 'sesion')).toBe('Inicio de sesión exitoso');
    expect(resumenEvento('autorizacion.denegado', 'ruta')).toBe('Acceso no autorizado');
    expect(resumenEvento('recaudo.verificado', 'recaudo')).toBe('Recaudos: verificado');
    expect(resumenEvento('cobro.periodo_creado', 'periodo_cobro')).toBe('Cuentas de cobro: periodo creado');
  });
});

describe('reglas de alerta', () => {
  it('hay una regla por defecto para cada tipo, dentro de límites', () => {
    for (const t of TIPOS_REGLA_ALERTA) {
      const r = REGLAS_ALERTA_POR_DEFECTO.find((x) => x.regla === t);
      expect(r, t).toBeDefined();
      expect(validarReglaAlerta(r!)).toEqual([]);
    }
  });
  it('rechaza umbrales y ventanas fuera de rango', () => {
    const base = REGLAS_ALERTA_POR_DEFECTO[0]!;
    expect(validarReglaAlerta({ ...base, umbral: 0 })).not.toEqual([]);
    expect(validarReglaAlerta({ ...base, umbral: 100001 })).not.toEqual([]);
    expect(validarReglaAlerta({ ...base, ventanaMinutos: 0 })).not.toEqual([]);
    expect(validarReglaAlerta({ ...base, ventanaMinutos: 60 * 24 * 8 })).not.toEqual([]);
  });
  it('la retención mínima es de 60 meses (supuesto)', () => expect(MESES_MINIMO_RETENCION_AUDITORIA).toBe(60));
});
