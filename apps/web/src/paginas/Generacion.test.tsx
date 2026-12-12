import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DocumentoDetalle } from '@/api/generacion';
import { renderApp, servidorFalso, yoDe } from '@/test/utilidades';

const sesion = (rol: 'ADMINISTRADOR' | 'CONTADOR' | 'CONSEJO') => ({
  'POST /auth/refresh': () => ({ status: 200, cuerpo: { accessToken: 't' } }),
  'GET /auth/yo': () => ({ status: 200, cuerpo: yoDe({ condominios: [{ condominioId: 'c1', razonSocial: 'Villa Uno', rol }], mfa: { requerido: false, configurado: true, verificado: true } }) }),
});
const doc = (extra: Partial<DocumentoDetalle> = {}): DocumentoDetalle => ({
  id: 'd1', codigo: 'DOC-0001', titulo: 'Comunicado de prueba', tipo: 'COMUNICADO', tipoEtiqueta: 'Comunicado', estado: 'EN_REVISION', version: 1, asunto: 'Asunto', contenido: 'Hola [PENDIENTE: correo]',
  pendientes: ['correo'], creadoPor: 'Ana', creadoPorId: 'u1', aprobadoPor: null, aprobadoEn: null, versionAprobada: null, firmado: false, motivoDecision: null,
  versiones: [{ numero: 1, origen: 'GENERADA', autor: 'Ana', creadoEn: '2026-12-11T10:00:00Z', asunto: 'Asunto', contenido: 'Hola' }], eventos: [], exportaciones: [], envios: [], ...extra,
});

describe('Generación de documentos', () => {
  it('lista documentos y plantillas', async () => {
    servidorFalso({
      ...sesion('ADMINISTRADOR'),
      'GET /generacion/documentos': () => ({ status: 200, cuerpo: [{ id: 'd1', codigo: 'DOC-0001', titulo: 'Comunicado de prueba', tipo: 'COMUNICADO', tipoEtiqueta: 'Comunicado', estado: 'BORRADOR', version: 1, creadoPor: 'Ana', creadoEn: '2026-12-11T10:00:00Z', aprobadoEn: null }] }),
      'GET /generacion/plantillas': () => ({ status: 200, cuerpo: [] }),
    });
    renderApp('/generacion');
    const tabla = await screen.findByRole('table', { name: 'Documentos' });
    expect(within(tabla).getByText('DOC-0001')).toBeInTheDocument();
  });

  it('con datos pendientes advierte y no deja aprobar', async () => {
    servidorFalso({ ...sesion('ADMINISTRADOR'), 'GET /generacion/documentos/d1': () => ({ status: 200, cuerpo: doc() }) });
    renderApp('/generacion/documentos/d1');
    expect(await screen.findByText(/Datos pendientes de verificación/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aprobar' })).toBeDisabled();
  });

  it('un documento aprobado ofrece descargar PDF y Word', async () => {
    servidorFalso({ ...sesion('ADMINISTRADOR'), 'GET /generacion/documentos/d1': () => ({ status: 200, cuerpo: doc({ estado: 'APROBADO', pendientes: [], versionAprobada: 1 }) }) });
    renderApp('/generacion/documentos/d1');
    expect(await screen.findByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Descargar Word' })).toBeInTheDocument();
  });
});
