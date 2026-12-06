import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import {
  actuacionDto, aprobarVersionDto, cerrarDto, compromisoDto, crearArticuloDto, crearNormaDto, decisionDto, filtrosDto, notificacionDto, radicarCasoDto, recursoDto, resolverRecursoDto, revisionDto, verificarCompromisoDto, vigentesDto,
} from './reglamento.dto';
import { ReglamentoService } from './reglamento.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);
type B<T extends z.ZodTypeAny> = z.infer<T>;

/**
 * REQ-017 · Reglamento y cumplimiento (área 04). `leer` consulta · `crear` radica casos, actuaciones y notificaciones · `editar` normativa en borrador,
 * descargos, recursos y compromisos · `aprobar` aprueba/publica normativa, revisa garantías, decide, resuelve recursos, declara firmeza y cierra · `exportar` Excel.
 */
@Controller('reglamento')
@RequiereCondominio()
export class ReglamentoController {
  constructor(private readonly reg: ReglamentoService) {}

  @Get('normas') @RequierePermiso('04', 'leer') normas() { return this.reg.listarNormas(); }
  @Post('normas') @RequierePermiso('04', 'editar')
  crearNorma(@Body(new ZodPipe(crearNormaDto)) dto: B<typeof crearNormaDto>) { return this.reg.crearNorma(dto); }
  @Post('normas/:normaId/versiones') @RequierePermiso('04', 'editar')
  nuevaVersion(@uuid('normaId') id: string) { return this.reg.nuevaVersion(id); }
  @Post('versiones/:versionId/articulos') @RequierePermiso('04', 'editar')
  articulo(@uuid('versionId') id: string, @Body(new ZodPipe(crearArticuloDto)) dto: B<typeof crearArticuloDto>) { return this.reg.agregarArticulo(id, dto); }
  @Post('versiones/:versionId/aprobar') @RequierePermiso('04', 'aprobar')
  aprobarVersion(@uuid('versionId') id: string, @Body(new ZodPipe(aprobarVersionDto)) dto: B<typeof aprobarVersionDto>) { return this.reg.aprobarVersion(id, dto); }
  @Post('versiones/:versionId/publicar') @RequierePermiso('04', 'aprobar')
  publicar(@uuid('versionId') id: string) { return this.reg.publicarVersion(id); }
  @Get('articulos/vigentes') @RequierePermiso('04', 'leer')
  vigentes(@Query() q: unknown) { return this.reg.articulosVigentes(consulta(vigentesDto, q).fechaHechos); }

  @Get('tablero') @RequierePermiso('04', 'leer') tablero() { return this.reg.tablero(); }
  @Get('reportes/listado') @RequierePermiso('04', 'exportar')
  async listado(@Query() q: unknown, @Res() res: Response) {
    const archivo = await this.reg.excel(consulta(filtrosDto, q));
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="reglamento-casos.xlsx"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(archivo);
  }

  @Get('casos') @RequierePermiso('04', 'leer') listar(@Query() q: unknown) { return this.reg.listar(consulta(filtrosDto, q)); }
  @Post('casos') @RequierePermiso('04', 'crear')
  radicar(@Body(new ZodPipe(radicarCasoDto)) dto: B<typeof radicarCasoDto>) { return this.reg.radicar(dto); }
  @Get('casos/:casoId') @RequierePermiso('04', 'leer') detalle(@uuid('casoId') id: string) { return this.reg.detalle(id); }
  @Post('casos/:casoId/actuaciones') @RequierePermiso('04', 'crear')
  actuacion(@uuid('casoId') id: string, @Body(new ZodPipe(actuacionDto)) dto: B<typeof actuacionDto>) { return this.reg.actuacion(id, dto); }
  @Post('casos/:casoId/notificaciones') @RequierePermiso('04', 'crear')
  notificar(@uuid('casoId') id: string, @Body(new ZodPipe(notificacionDto)) dto: B<typeof notificacionDto>) { return this.reg.notificar(id, dto); }
  @Post('casos/:casoId/revisiones') @RequierePermiso('04', 'aprobar')
  revisar(@uuid('casoId') id: string, @Body(new ZodPipe(revisionDto)) dto: B<typeof revisionDto>) { return this.reg.revisar(id, dto); }
  @Post('casos/:casoId/decisiones') @RequierePermiso('04', 'aprobar')
  decidir(@uuid('casoId') id: string, @Body(new ZodPipe(decisionDto)) dto: B<typeof decisionDto>) { return this.reg.decidir(id, dto); }
  @Post('casos/:casoId/recursos') @RequierePermiso('04', 'editar')
  recurso(@uuid('casoId') id: string, @Body(new ZodPipe(recursoDto)) dto: B<typeof recursoDto>) { return this.reg.recurso(id, dto); }
  @Post('recursos/:recursoId/resolver') @RequierePermiso('04', 'aprobar')
  resolver(@uuid('recursoId') id: string, @Body(new ZodPipe(resolverRecursoDto)) dto: B<typeof resolverRecursoDto>) { return this.reg.resolverRecurso(id, dto); }
  @Post('casos/:casoId/firmeza') @RequierePermiso('04', 'aprobar')
  firmeza(@uuid('casoId') id: string) { return this.reg.declararFirmeza(id); }
  @Post('casos/:casoId/compromisos') @RequierePermiso('04', 'editar')
  compromiso(@uuid('casoId') id: string, @Body(new ZodPipe(compromisoDto)) dto: B<typeof compromisoDto>) { return this.reg.compromiso(id, dto); }
  @Post('compromisos/:compromisoId/verificar') @RequierePermiso('04', 'editar')
  verificar(@uuid('compromisoId') id: string, @Body(new ZodPipe(verificarCompromisoDto)) dto: B<typeof verificarCompromisoDto>) { return this.reg.verificarCompromiso(id, dto); }
  @Post('casos/:casoId/cerrar') @RequierePermiso('04', 'aprobar')
  cerrar(@uuid('casoId') id: string, @Body(new ZodPipe(cerrarDto)) dto: B<typeof cerrarDto>) { return this.reg.cerrar(id, dto); }
}
