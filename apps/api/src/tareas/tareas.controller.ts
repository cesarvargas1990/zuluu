import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import {
  avanceDto, calendarioDto, comentarioDto, configDto, crearSerieDto, crearTareaDto, estadoDto, filtrosDto, generarSerieDto, motivoDto, reasignarDto, reprogramarDto,
} from './tareas.dto';
import { TareasService } from './tareas.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);

/**
 * REQ-012 · Tareas y alertas (área 01). Permisos mixtos: `leer` ve todas · `crear` crea tareas y series · `editar` reasigna, reprograma,
 * cancela · `aprobar` procesa alertas y configura · `exportar` Excel. El responsable y el supervisor de una tarea la ven y actualizan
 * sin permiso de área (lo valida el servicio). Las rutas estáticas van antes que `:tareaId`.
 */
@Controller('tareas')
@RequiereCondominio()
export class TareasController {
  constructor(private readonly tareas: TareasService) {}

  @Get('tablero') tablero() { return this.tareas.tablero(); }

  @Get('calendario') calendario(@Query() q: unknown) { const f = consulta(calendarioDto, q); return this.tareas.calendario(f.desde, f.hasta); }

  @Get('alertas') alertas() { return this.tareas.listarAlertas(); }

  @Post('alertas/procesar') @RequierePermiso('01', 'aprobar')
  procesarAlertas() { return this.tareas.procesarAlertas(); }

  @Get('config') config() { return this.tareas.obtenerConfig(); }

  @Patch('config') @RequierePermiso('01', 'aprobar')
  actualizarConfig(@Body(new ZodPipe(configDto)) dto: z.infer<typeof configDto>) { return this.tareas.actualizarConfig(dto); }

  @Get('series') @RequierePermiso('01', 'leer')
  series() { return this.tareas.listarSeries(); }

  @Post('series') @RequierePermiso('01', 'crear')
  crearSerie(@Body(new ZodPipe(crearSerieDto)) dto: z.infer<typeof crearSerieDto>) { return this.tareas.crearSerie(dto); }

  @Post('series/:serieId/generar') @RequierePermiso('01', 'crear')
  generar(@uuid('serieId') id: string, @Body(new ZodPipe(generarSerieDto)) dto: z.infer<typeof generarSerieDto>) { return this.tareas.generarSerie(id, dto.hasta); }

  @Get('reportes/listado') @RequierePermiso('01', 'exportar')
  async listado(@Query() q: unknown, @Res() res: Response) {
    const archivo = await this.tareas.excel(consulta(filtrosDto, q));
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="tareas.xlsx"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(archivo);
  }

  @Get() listar(@Query() q: unknown) { return this.tareas.listar(consulta(filtrosDto, q)); }

  @Post() @RequierePermiso('01', 'crear')
  crear(@Body(new ZodPipe(crearTareaDto)) dto: z.infer<typeof crearTareaDto>) { return this.tareas.crear(dto); }

  @Get(':tareaId') detalle(@uuid('tareaId') id: string) { return this.tareas.detalle(id); }

  @Post(':tareaId/reasignar')
  reasignar(@uuid('tareaId') id: string, @Body(new ZodPipe(reasignarDto)) dto: z.infer<typeof reasignarDto>) { return this.tareas.reasignar(id, dto); }

  @Post(':tareaId/reprogramar')
  reprogramar(@uuid('tareaId') id: string, @Body(new ZodPipe(reprogramarDto)) dto: z.infer<typeof reprogramarDto>) { return this.tareas.reprogramar(id, dto); }

  @Post(':tareaId/estado')
  estado(@uuid('tareaId') id: string, @Body(new ZodPipe(estadoDto)) dto: z.infer<typeof estadoDto>) { return this.tareas.cambiarEstado(id, dto); }

  @Post(':tareaId/avance')
  avance(@uuid('tareaId') id: string, @Body(new ZodPipe(avanceDto)) dto: z.infer<typeof avanceDto>) { return this.tareas.registrarAvance(id, dto); }

  @Post(':tareaId/comentarios')
  comentar(@uuid('tareaId') id: string, @Body(new ZodPipe(comentarioDto)) dto: z.infer<typeof comentarioDto>) { return this.tareas.comentar(id, dto.texto); }

  @Post(':tareaId/revision') revision(@uuid('tareaId') id: string) { return this.tareas.enviarRevision(id); }

  @Post(':tareaId/cerrar') cerrar(@uuid('tareaId') id: string) { return this.tareas.cerrar(id); }

  @Post(':tareaId/reabrir')
  reabrir(@uuid('tareaId') id: string, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.tareas.reabrir(id, dto.motivo); }

  @Post(':tareaId/cancelar')
  cancelar(@uuid('tareaId') id: string, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.tareas.cancelar(id, dto.motivo); }
}
