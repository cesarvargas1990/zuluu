import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import {
  avanceDto, calendarioDto, costoDto, crearActivoDto, crearOrdenDto, crearPlanDto, filtrosDto, generarPlanDto, motivoDto, reasignarDto, reprogramarDto, revisionDto, vincularGastoDto,
} from './mantenimiento.dto';
import { MantenimientoService } from './mantenimiento.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);
const comentarioDto = z.object({ texto: z.string().trim().min(1).max(2000) }).strict();

/**
 * REQ-014 · Mantenimiento (área 05). `leer` ve todo · `crear` activos, planes y órdenes · `editar` programa, reasigna, reprograma, cancela ·
 * `aprobar` aprueba el cierre y procesa alertas · `exportar` Excel. El responsable y el supervisor de una orden la ven y actualizan sin
 * permiso de área (lo valida el servicio). Las rutas estáticas van antes que `ordenes/:ordenId`.
 */
@Controller('mantenimiento')
@RequiereCondominio()
export class MantenimientoController {
  constructor(private readonly mant: MantenimientoService) {}

  @Get('tablero') tablero() { return this.mant.tablero(); }
  @Get('calendario') calendario(@Query() q: unknown) { const f = consulta(calendarioDto, q); return this.mant.calendario(f.desde, f.hasta); }
  @Get('alertas') alertas() { return this.mant.listarAlertas(); }
  @Post('alertas/procesar') @RequierePermiso('05', 'aprobar') procesarAlertas() { return this.mant.procesarAlertas(); }

  @Get('activos') @RequierePermiso('05', 'leer') activos() { return this.mant.listarActivos(); }
  @Post('activos') @RequierePermiso('05', 'crear')
  crearActivo(@Body(new ZodPipe(crearActivoDto)) dto: z.infer<typeof crearActivoDto>) { return this.mant.crearActivo(dto); }
  @Get('activos/:activoId/historial') historial(@uuid('activoId') id: string) { return this.mant.historialActivo(id); }

  @Get('planes') @RequierePermiso('05', 'leer') planes() { return this.mant.listarPlanes(); }
  @Post('planes') @RequierePermiso('05', 'crear')
  crearPlan(@Body(new ZodPipe(crearPlanDto)) dto: z.infer<typeof crearPlanDto>) { return this.mant.crearPlan(dto); }
  @Post('planes/:planId/generar') @RequierePermiso('05', 'crear')
  generar(@uuid('planId') id: string, @Body(new ZodPipe(generarPlanDto)) dto: z.infer<typeof generarPlanDto>) { return this.mant.generarPlan(id, dto.hasta); }

  @Get('reportes/listado') @RequierePermiso('05', 'exportar')
  async listado(@Query() q: unknown, @Res() res: Response) {
    const archivo = await this.mant.excel(consulta(filtrosDto, q));
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="mantenimiento.xlsx"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(archivo);
  }

  @Get('ordenes') listar(@Query() q: unknown) { return this.mant.listar(consulta(filtrosDto, q)); }
  @Post('ordenes') @RequierePermiso('05', 'crear')
  crear(@Body(new ZodPipe(crearOrdenDto)) dto: z.infer<typeof crearOrdenDto>) { return this.mant.crear(dto); }
  @Get('ordenes/:ordenId') detalle(@uuid('ordenId') id: string) { return this.mant.detalle(id); }

  @Post('ordenes/:ordenId/reprogramar')
  reprogramar(@uuid('ordenId') id: string, @Body(new ZodPipe(reprogramarDto)) dto: z.infer<typeof reprogramarDto>) { return this.mant.reprogramar(id, dto); }
  @Post('ordenes/:ordenId/reasignar')
  reasignar(@uuid('ordenId') id: string, @Body(new ZodPipe(reasignarDto)) dto: z.infer<typeof reasignarDto>) { return this.mant.reasignar(id, dto); }
  @Post('ordenes/:ordenId/gasto')
  gasto(@uuid('ordenId') id: string, @Body(new ZodPipe(vincularGastoDto)) dto: z.infer<typeof vincularGastoDto>) { return this.mant.vincularGasto(id, dto.gastoSolicitudId); }
  @Post('ordenes/:ordenId/iniciar') iniciar(@uuid('ordenId') id: string) { return this.mant.iniciar(id); }
  @Post('ordenes/:ordenId/avance')
  avance(@uuid('ordenId') id: string, @Body(new ZodPipe(avanceDto)) dto: z.infer<typeof avanceDto>) { return this.mant.registrarAvance(id, dto); }
  @Post('ordenes/:ordenId/costos')
  costo(@uuid('ordenId') id: string, @Body(new ZodPipe(costoDto)) dto: z.infer<typeof costoDto>) { return this.mant.agregarCosto(id, dto); }
  @Post('ordenes/:ordenId/comentarios')
  comentar(@uuid('ordenId') id: string, @Body(new ZodPipe(comentarioDto)) dto: z.infer<typeof comentarioDto>) { return this.mant.comentar(id, dto.texto); }
  @Post('ordenes/:ordenId/revision') enviarRevision(@uuid('ordenId') id: string) { return this.mant.enviarRevision(id); }
  @Post('ordenes/:ordenId/revisar')
  revisar(@uuid('ordenId') id: string, @Body(new ZodPipe(revisionDto)) dto: z.infer<typeof revisionDto>) { return this.mant.revisar(id, dto); }
  @Post('ordenes/:ordenId/cancelar')
  cancelar(@uuid('ordenId') id: string, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.mant.cancelar(id, dto.motivo); }
}
