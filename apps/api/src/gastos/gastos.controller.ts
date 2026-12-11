import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import { AuditarConsulta } from '../auditoria/auditar-consulta';
import {
  actualizarRubroDto, cerrarPresupuestoDto, crearModificacionDto, crearNivelDto, crearPresupuestoDto, crearRubroDto, crearSolicitudDto,
  decisionDto, ejecutarDto, filtrosSolicitudDto, motivoDto,
} from './gastos.dto';
import { GastosService } from './gastos.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);

/**
 * REQ-011 · Gastos y presupuestos (área 02). `leer` consulta · `crear` radica solicitudes · `editar` formula presupuesto,
 * solicita modificaciones, registra ejecución y cancela · `aprobar` decide, configura niveles, reversa y cierra · `exportar` Excel.
 * Las rutas estáticas van antes que las paramétricas.
 */
@Controller('gastos')
@RequiereCondominio()
export class GastosController {
  constructor(private readonly gastos: GastosService) {}

  @Get('tablero') @RequierePermiso('02', 'leer')
  tablero(@Query('presupuestoId') presupuestoId?: string) {
    if (presupuestoId !== undefined && !z.uuid().safeParse(presupuestoId).success) throw new BadRequestException('Presupuesto inválido.');
    return this.gastos.tablero(presupuestoId);
  }

  // Presupuestos y rubros
  @Get('presupuestos') @RequierePermiso('02', 'leer')
  presupuestos() { return this.gastos.listarPresupuestos(); }

  @Post('presupuestos') @RequierePermiso('02', 'editar')
  crearPresupuesto(@Body(new ZodPipe(crearPresupuestoDto)) dto: z.infer<typeof crearPresupuestoDto>) { return this.gastos.crearPresupuesto(dto); }

  @Get('presupuestos/:presupuestoId/matriz') @RequierePermiso('02', 'leer')
  matriz(@uuid('presupuestoId') id: string) { return this.gastos.matriz(id); }

  @Get('presupuestos/:presupuestoId/movimientos') @RequierePermiso('02', 'leer')
  movimientos(@uuid('presupuestoId') id: string) { return this.gastos.movimientos(id); }

  @Get('presupuestos/:presupuestoId/conciliacion') @RequierePermiso('02', 'leer')
  conciliacion(@uuid('presupuestoId') id: string) { return this.gastos.conciliacion(id); }

  @Get('presupuestos/:presupuestoId/matriz.xlsx') @RequierePermiso('02', 'exportar')
  async excel(@uuid('presupuestoId') id: string, @Res() res: Response) {
    const archivo = await this.gastos.matrizExcel(id);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="matriz-presupuestal.xlsx"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(archivo);
  }

  @Post('presupuestos/:presupuestoId/rubros') @RequierePermiso('02', 'editar')
  crearRubro(@uuid('presupuestoId') id: string, @Body(new ZodPipe(crearRubroDto)) dto: z.infer<typeof crearRubroDto>) { return this.gastos.crearRubro(id, dto); }

  @Patch('rubros/:rubroId') @RequierePermiso('02', 'editar')
  actualizarRubro(@uuid('rubroId') id: string, @Body(new ZodPipe(actualizarRubroDto)) dto: z.infer<typeof actualizarRubroDto>) { return this.gastos.actualizarRubro(id, dto); }

  @Post('presupuestos/:presupuestoId/aprobar') @RequierePermiso('02', 'aprobar')
  aprobarPresupuesto(@uuid('presupuestoId') id: string) { return this.gastos.aprobarPresupuesto(id); }

  @Post('presupuestos/:presupuestoId/cerrar') @RequierePermiso('02', 'aprobar')
  cerrar(@uuid('presupuestoId') id: string, @Body(new ZodPipe(cerrarPresupuestoDto)) dto: z.infer<typeof cerrarPresupuestoDto>) { return this.gastos.cerrar(id, dto); }

  // Modificaciones
  @Get('presupuestos/:presupuestoId/modificaciones') @RequierePermiso('02', 'leer')
  modificaciones(@uuid('presupuestoId') id: string) { return this.gastos.listarModificaciones(id); }

  @Post('presupuestos/:presupuestoId/modificaciones') @RequierePermiso('02', 'editar')
  solicitarModificacion(@uuid('presupuestoId') id: string, @Body(new ZodPipe(crearModificacionDto)) dto: z.infer<typeof crearModificacionDto>) { return this.gastos.solicitarModificacion(id, dto); }

  @Post('modificaciones/:modificacionId/decision') @RequierePermiso('02', 'aprobar')
  decidirModificacion(@uuid('modificacionId') id: string, @Body(new ZodPipe(decisionDto)) dto: z.infer<typeof decisionDto>) { return this.gastos.decidirModificacion(id, dto); }

  // Niveles de autorización
  @Get('niveles') @RequierePermiso('02', 'leer')
  niveles() { return this.gastos.listarNiveles(); }

  @Post('niveles') @RequierePermiso('02', 'aprobar')
  crearNivel(@Body(new ZodPipe(crearNivelDto)) dto: z.infer<typeof crearNivelDto>) { return this.gastos.crearNivel(dto); }

  @Patch('niveles/:nivelId/desactivar') @RequierePermiso('02', 'aprobar')
  desactivarNivel(@uuid('nivelId') id: string) { return this.gastos.desactivarNivel(id); }

  // Solicitudes
  @Get('solicitudes') @RequierePermiso('02', 'leer')
  solicitudes(@Query() q: unknown) { return this.gastos.listarSolicitudes(consulta(filtrosSolicitudDto, q)); }

  @Post('solicitudes') @RequierePermiso('02', 'crear')
  crearSolicitud(@Body(new ZodPipe(crearSolicitudDto)) dto: z.infer<typeof crearSolicitudDto>) { return this.gastos.crearSolicitud(dto); }

  @Get('solicitudes/:solicitudId') @RequierePermiso('02', 'leer') @AuditarConsulta('gasto.solicitud_consultada', 'gasto_solicitud', 'solicitudId')
  solicitud(@uuid('solicitudId') id: string) { return this.gastos.detalleSolicitud(id); }

  @Post('solicitudes/:solicitudId/enviar') @RequierePermiso('02', 'crear')
  enviar(@uuid('solicitudId') id: string) { return this.gastos.enviar(id); }

  @Post('solicitudes/:solicitudId/decision') @RequierePermiso('02', 'aprobar')
  decidir(@uuid('solicitudId') id: string, @Body(new ZodPipe(decisionDto)) dto: z.infer<typeof decisionDto>) { return this.gastos.decidir(id, dto); }

  @Post('solicitudes/:solicitudId/ejecuciones') @RequierePermiso('02', 'editar')
  ejecutar(@uuid('solicitudId') id: string, @Body(new ZodPipe(ejecutarDto)) dto: z.infer<typeof ejecutarDto>) { return this.gastos.ejecutar(id, dto); }

  @Post('solicitudes/:solicitudId/cancelar') @RequierePermiso('02', 'editar')
  cancelar(@uuid('solicitudId') id: string, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.gastos.cancelar(id, dto.motivo); }

  @Post('movimientos/:movimientoId/reversar') @RequierePermiso('02', 'aprobar')
  reversar(@uuid('movimientoId') id: string, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.gastos.reversar(id, dto.motivo); }
}
