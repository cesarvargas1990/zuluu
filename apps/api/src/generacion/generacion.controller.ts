import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AuditarConsulta } from '../auditoria/auditar-consulta';
import { RequiereCondominio } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import {
  activarDto, actualizarBorradorDto, aprobarDto, crearDocumentoDto, crearPlantillaDto, editarDocumentoDto, enviarDto, filtrosDocumentosDto, filtrosPlantillasDto, firmaDto, motivoDto,
} from './generacion.dto';
import { GeneracionService } from './generacion.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);

/**
 * REQ-019 · Generación de documentos. Sin área propia: cada tipo se rige por el área de su tema (comunicados 01, PQRS 08, cartera 02, jurídico 04)
 * y lo valida el servicio (`leer` consulta · `crear` genera · `editar` edita y envía a revisión · `aprobar` aprueba, devuelve, anula y distribuye · `exportar` PDF/Word).
 * Las plantillas y las firmas se administran con las acciones del área del tipo (firmas: área 01, `aprobar`).
 */
@Controller('generacion')
@RequiereCondominio({ roles: ['ADMINISTRADOR', 'ASISTENTE', 'CONTADOR', 'ASESOR_JURIDICO'] })
export class GeneracionController {
  constructor(private readonly generacion: GeneracionService) {}

  @Get('variables') variables() { return this.generacion.catalogo(); }

  @Get('plantillas') plantillas(@Query() q: unknown) { return this.generacion.listarPlantillas(consulta(filtrosPlantillasDto, q).tipo); }
  @Post('plantillas') crearPlantilla(@Body(new ZodPipe(crearPlantillaDto)) dto: z.infer<typeof crearPlantillaDto>) { return this.generacion.crearPlantilla(dto); }
  @Get('plantillas/:id') plantilla(@uuid('id') id: string) { return this.generacion.detallePlantilla(id); }
  @Patch('plantillas/:id/borrador') guardarBorrador(@uuid('id') id: string, @Body(new ZodPipe(actualizarBorradorDto)) dto: z.infer<typeof actualizarBorradorDto>) { return this.generacion.guardarBorrador(id, dto); }
  @Post('plantillas/:id/versiones') nuevaVersion(@uuid('id') id: string) { return this.generacion.nuevaVersion(id); }
  @Post('plantillas/:id/publicar') publicar(@uuid('id') id: string) { return this.generacion.publicarPlantilla(id); }
  @Patch('plantillas/:id/estado') activar(@uuid('id') id: string, @Body(new ZodPipe(activarDto)) dto: z.infer<typeof activarDto>) { return this.generacion.activarPlantilla(id, dto.activa); }

  @Get('firmas') firmas() { return this.generacion.listarFirmas(); }
  @Post('firmas') registrarFirma(@Body(new ZodPipe(firmaDto)) dto: z.infer<typeof firmaDto>) { return this.generacion.registrarFirma(dto); }
  @Get('firmas/:id/imagen') imagenFirma(@uuid('id') id: string) { return this.generacion.imagenFirma(id); }
  @Post('firmas/:id/inactivar') inactivarFirma(@uuid('id') id: string) { return this.generacion.inactivarFirma(id); }

  @Get('documentos') documentos(@Query() q: unknown) { return this.generacion.listarDocumentos(consulta(filtrosDocumentosDto, q)); }
  @Post('documentos') crearDocumento(@Body(new ZodPipe(crearDocumentoDto)) dto: z.infer<typeof crearDocumentoDto>) { return this.generacion.crearDocumento(dto); }
  @Get('documentos/:id') @AuditarConsulta('generacion.documento_consultado', 'gen_documento', 'id')
  documento(@uuid('id') id: string) { return this.generacion.detalleDocumento(id); }
  @Patch('documentos/:id') editar(@uuid('id') id: string, @Body(new ZodPipe(editarDocumentoDto)) dto: z.infer<typeof editarDocumentoDto>) { return this.generacion.editarDocumento(id, dto); }
  @Post('documentos/:id/enviar-revision') enviarRevision(@uuid('id') id: string) { return this.generacion.decidir(id, 'enviar'); }
  @Post('documentos/:id/aprobar') aprobar(@uuid('id') id: string, @Body(new ZodPipe(aprobarDto)) dto: z.infer<typeof aprobarDto>) { return this.generacion.decidir(id, 'aprobar', { firmar: dto.firmar }); }
  @Post('documentos/:id/devolver') devolver(@uuid('id') id: string, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.generacion.decidir(id, 'devolver', { motivo: dto.motivo }); }
  @Post('documentos/:id/anular') anular(@uuid('id') id: string, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.generacion.decidir(id, 'anular', { motivo: dto.motivo }); }
  @Post('documentos/:id/enviar-correo') enviarCorreo(@uuid('id') id: string, @Body(new ZodPipe(enviarDto)) dto: z.infer<typeof enviarDto>) { return this.generacion.enviar(id, dto); }

  @Get('documentos/:id/exportar')
  async exportar(@uuid('id') id: string, @Query('formato') formato: string | undefined, @Res() res: Response) {
    const f = formato?.toLowerCase();
    if (f !== 'pdf' && f !== 'word') throw new BadRequestException('Formato inválido (pdf o word).');
    const r = await this.generacion.exportar(id, f === 'pdf' ? 'PDF' : 'WORD');
    res.set({ 'Content-Type': r.mime, 'Content-Disposition': `attachment; filename="${r.nombre}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(r.archivo);
  }
}
