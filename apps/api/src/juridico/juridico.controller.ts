import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import {
  actualizarAbogadoDto, actualizarExpedienteDto, actualizarObligacionDto, asignarDto, cambiarEstadoDto,
  crearAbogadoDto, crearActuacionDto, crearExpedienteDto, crearObligacionDto, filtrosDto, ventanaDto,
} from './juridico.dto';
import { JuridicoService } from './juridico.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};

/** REQ-008 · Gestión jurídica (área 04). Permisos por acción; la visibilidad por asignación vive en el servicio. */
@Controller('juridico')
@RequiereCondominio()
export class JuridicoController {
  constructor(private readonly juridico: JuridicoService) {}

  @Get('tablero') @RequierePermiso('04', 'leer')
  tablero() { return this.juridico.tablero(); }

  @Get('agenda') @RequierePermiso('04', 'leer')
  agenda(@Query() q: unknown) { return this.juridico.agenda(consulta(ventanaDto, q).dias); }

  @Get('reportes/listado') @RequierePermiso('04', 'exportar')
  async listado(@Query() q: unknown, @Res() res: Response) {
    const archivo = await this.juridico.listadoExcel(consulta(filtrosDto, q));
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="expedientes-juridicos.xlsx"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(archivo);
  }

  @Get('abogados') @RequierePermiso('04', 'leer')
  abogados() { return this.juridico.listarAbogados(); }

  @Post('abogados') @RequierePermiso('04', 'aprobar')
  crearAbogado(@Body(new ZodPipe(crearAbogadoDto)) dto: z.infer<typeof crearAbogadoDto>) { return this.juridico.crearAbogado(dto); }

  @Patch('abogados/:abogadoId') @RequierePermiso('04', 'aprobar')
  actualizarAbogado(@Param('abogadoId', ParseUUIDPipe) id: string, @Body(new ZodPipe(actualizarAbogadoDto)) dto: z.infer<typeof actualizarAbogadoDto>) { return this.juridico.actualizarAbogado(id, dto); }

  @Get('expedientes') @RequierePermiso('04', 'leer')
  listar(@Query() q: unknown) { return this.juridico.listar(consulta(filtrosDto, q)); }

  @Post('expedientes') @RequierePermiso('04', 'crear')
  crear(@Body(new ZodPipe(crearExpedienteDto)) dto: z.infer<typeof crearExpedienteDto>) { return this.juridico.crearExpediente(dto); }

  @Get('expedientes/:expedienteId') @RequierePermiso('04', 'leer')
  detalle(@Param('expedienteId', ParseUUIDPipe) id: string) { return this.juridico.detalle(id); }

  @Patch('expedientes/:expedienteId') @RequierePermiso('04', 'editar')
  actualizar(@Param('expedienteId', ParseUUIDPipe) id: string, @Body(new ZodPipe(actualizarExpedienteDto)) dto: z.infer<typeof actualizarExpedienteDto>) { return this.juridico.actualizarExpediente(id, dto); }

  @Post('expedientes/:expedienteId/estado') @RequierePermiso('04', 'editar')
  estado(@Param('expedienteId', ParseUUIDPipe) id: string, @Body(new ZodPipe(cambiarEstadoDto)) dto: z.infer<typeof cambiarEstadoDto>) { return this.juridico.cambiarEstado(id, dto); }

  @Post('expedientes/:expedienteId/asignaciones') @RequierePermiso('04', 'aprobar')
  asignar(@Param('expedienteId', ParseUUIDPipe) id: string, @Body(new ZodPipe(asignarDto)) dto: z.infer<typeof asignarDto>) { return this.juridico.asignar(id, dto); }

  @Post('expedientes/:expedienteId/actuaciones') @RequierePermiso('04', 'crear')
  actuacion(@Param('expedienteId', ParseUUIDPipe) id: string, @Body(new ZodPipe(crearActuacionDto)) dto: z.infer<typeof crearActuacionDto>) { return this.juridico.registrarActuacion(id, dto); }

  @Post('expedientes/:expedienteId/obligaciones') @RequierePermiso('04', 'crear')
  obligacion(@Param('expedienteId', ParseUUIDPipe) id: string, @Body(new ZodPipe(crearObligacionDto)) dto: z.infer<typeof crearObligacionDto>) { return this.juridico.crearObligacion(id, dto); }

  @Patch('expedientes/:expedienteId/obligaciones/:obligacionId') @RequierePermiso('04', 'editar')
  actualizarObligacion(@Param('expedienteId', ParseUUIDPipe) id: string, @Param('obligacionId', ParseUUIDPipe) obligacionId: string, @Body(new ZodPipe(actualizarObligacionDto)) dto: z.infer<typeof actualizarObligacionDto>) { return this.juridico.actualizarObligacion(id, obligacionId, dto); }
}
