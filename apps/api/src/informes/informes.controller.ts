import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import { crearProgramacionDto, editarDto, exportarDto, filtrosListaDto, generarDto, motivoDto, previaDto, publicarDto } from './informes.dto';
import { InformesService } from './informes.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);
const ver = Param('numero', ParseIntPipe);

/**
 * REQ-015 · Informes. Los permisos dependen del tipo de informe (administrativo → área 01, financiero → 02, operativo → 05) y los valida el
 * servicio; aprobar, publicar y archivar exigen `aprobar` en esa área y un revisor distinto del autor. Los destinatarios de una versión
 * publicada la consultan sin permiso de área. Las rutas estáticas van antes que `:informeId`.
 */
@Controller('informes')
@RequiereCondominio()
export class InformesController {
  constructor(private readonly informes: InformesService) {}

  @Get('catalogo') catalogo() { return this.informes.catalogo(); }

  @Post('previa')
  previa(@Body(new ZodPipe(previaDto)) dto: z.infer<typeof previaDto>) { return this.informes.previa(dto); }

  @Get('programaciones') programaciones() { return this.informes.listarProgramaciones(); }

  @Post('programaciones')
  crearProgramacion(@Body(new ZodPipe(crearProgramacionDto)) dto: z.infer<typeof crearProgramacionDto>) { return this.informes.crearProgramacion(dto); }

  @Post('programaciones/ejecutar') @RequierePermiso('09', 'aprobar')
  ejecutar() { return this.informes.ejecutarProgramaciones(); }

  @Get() listar(@Query() q: unknown) { return this.informes.listar(consulta(filtrosListaDto, q)); }

  @Post()
  generar(@Body(new ZodPipe(generarDto)) dto: z.infer<typeof generarDto>) { return this.informes.generar(dto); }

  @Get(':informeId') detalle(@uuid('informeId') id: string) { return this.informes.detalle(id); }
  @Get(':informeId/bitacora') bitacora(@uuid('informeId') id: string) { return this.informes.bitacora(id); }
  @Get(':informeId/versiones/:numero') version(@uuid('informeId') id: string, @ver n: number) { return this.informes.detalle(id, n); }

  @Post(':informeId/versiones/:numero/editar')
  editar(@uuid('informeId') id: string, @ver n: number, @Body(new ZodPipe(editarDto)) dto: z.infer<typeof editarDto>) { return this.informes.editar(id, n, dto); }
  @Post(':informeId/versiones/:numero/revision') enviar(@uuid('informeId') id: string, @ver n: number) { return this.informes.enviarRevision(id, n); }
  @Post(':informeId/versiones/:numero/devolver')
  devolver(@uuid('informeId') id: string, @ver n: number, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.informes.devolver(id, n, dto.motivo); }
  @Post(':informeId/versiones/:numero/aprobar') aprobar(@uuid('informeId') id: string, @ver n: number) { return this.informes.aprobar(id, n); }
  @Post(':informeId/versiones/:numero/publicar')
  publicar(@uuid('informeId') id: string, @ver n: number, @Body(new ZodPipe(publicarDto)) dto: z.infer<typeof publicarDto>) { return this.informes.publicar(id, n, dto.destinatarios); }
  @Post(':informeId/versiones/:numero/archivar') archivar(@uuid('informeId') id: string, @ver n: number) { return this.informes.archivar(id, n); }
  @Post(':informeId/nueva-version') nueva(@uuid('informeId') id: string) { return this.informes.nuevaVersion(id); }

  @Get(':informeId/versiones/:numero/exportar')
  async exportar(@uuid('informeId') id: string, @ver n: number, @Query() q: unknown, @Res() res: Response) {
    const f = consulta(exportarDto, q);
    const r = await this.informes.exportar(id, n, f.formato);
    res.set({ 'Content-Type': r.tipo, 'Content-Disposition': `attachment; filename="${r.nombre}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(r.archivo);
  }
}
