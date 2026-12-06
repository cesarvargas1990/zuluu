import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import {
  actualizarContratoDto, actualizarProveedorDto, archivarDto, crearContratoDto, crearGarantiaDto, crearNovedadDto, crearObligacionDto,
  crearProveedorDto, estadoDto, evidenciaDto, filtrosDto, rechazarDto, terminarDto,
} from './contratos.dto';
import { ContratosService } from './contratos.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);

/** REQ-010 · Contratos de proveedores (área 03). Las rutas estáticas van antes que `:contratoId`. */
@Controller('contratos')
@RequiereCondominio()
export class ContratosController {
  constructor(private readonly contratos: ContratosService) {}

  @Get('tablero') @RequierePermiso('03', 'leer')
  tablero() { return this.contratos.tablero(); }

  @Get('agenda') @RequierePermiso('03', 'leer')
  agenda() { return this.contratos.agenda(); }

  @Post('alertas/procesar') @RequierePermiso('03', 'aprobar')
  procesarAlertas() { return this.contratos.procesarAlertas(); }

  @Get('reportes/listado') @RequierePermiso('03', 'exportar')
  async listado(@Query() q: unknown, @Res() res: Response) {
    const archivo = await this.contratos.listadoExcel(consulta(filtrosDto, q));
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="contratos.xlsx"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(archivo);
  }

  @Get('proveedores') @RequierePermiso('03', 'leer')
  proveedores() { return this.contratos.listarProveedores(); }

  @Post('proveedores') @RequierePermiso('03', 'crear')
  crearProveedor(@Body(new ZodPipe(crearProveedorDto)) dto: z.infer<typeof crearProveedorDto>) { return this.contratos.crearProveedor(dto); }

  @Patch('proveedores/:proveedorId') @RequierePermiso('03', 'editar')
  actualizarProveedor(@uuid('proveedorId') id: string, @Body(new ZodPipe(actualizarProveedorDto)) dto: z.infer<typeof actualizarProveedorDto>) { return this.contratos.actualizarProveedor(id, dto); }

  @Post('ocurrencias/:ocurrenciaId/evidencia') @RequierePermiso('03', 'editar')
  evidencia(@uuid('ocurrenciaId') id: string, @Body(new ZodPipe(evidenciaDto)) dto: z.infer<typeof evidenciaDto>) { return this.contratos.registrarEvidencia(id, dto.evidencia); }

  @Post('ocurrencias/:ocurrenciaId/aprobar') @RequierePermiso('03', 'aprobar')
  aprobarOcurrencia(@uuid('ocurrenciaId') id: string) { return this.contratos.aprobarCumplimiento(id); }

  @Post('garantias/:garantiaId/revisar') @RequierePermiso('03', 'editar')
  revisarGarantia(@uuid('garantiaId') id: string) { return this.contratos.revisarGarantia(id); }

  @Post('novedades/:novedadId/aprobar') @RequierePermiso('03', 'aprobar')
  aprobarNovedad(@uuid('novedadId') id: string) { return this.contratos.aprobarNovedad(id); }

  @Post('novedades/:novedadId/rechazar') @RequierePermiso('03', 'aprobar')
  rechazarNovedad(@uuid('novedadId') id: string, @Body(new ZodPipe(rechazarDto)) dto: z.infer<typeof rechazarDto>) { return this.contratos.rechazarNovedad(id, dto.motivo); }

  @Get() @RequierePermiso('03', 'leer')
  listar(@Query() q: unknown) { return this.contratos.listar(consulta(filtrosDto, q)); }

  @Post() @RequierePermiso('03', 'crear')
  crear(@Body(new ZodPipe(crearContratoDto)) dto: z.infer<typeof crearContratoDto>) { return this.contratos.crear(dto); }

  @Get(':contratoId') @RequierePermiso('03', 'leer')
  detalle(@uuid('contratoId') id: string) { return this.contratos.detalle(id); }

  @Patch(':contratoId') @RequierePermiso('03', 'editar')
  actualizar(@uuid('contratoId') id: string, @Body(new ZodPipe(actualizarContratoDto)) dto: z.infer<typeof actualizarContratoDto>) { return this.contratos.actualizar(id, dto); }

  @Post(':contratoId/activar') @RequierePermiso('03', 'aprobar')
  activar(@uuid('contratoId') id: string) { return this.contratos.activar(id); }

  @Post(':contratoId/estado') @RequierePermiso('03', 'editar')
  estado(@uuid('contratoId') id: string, @Body(new ZodPipe(estadoDto)) dto: z.infer<typeof estadoDto>) { return this.contratos.cambiarEstado(id, dto.estado, dto.motivo); }

  @Post(':contratoId/terminar') @RequierePermiso('03', 'aprobar')
  terminar(@uuid('contratoId') id: string, @Body(new ZodPipe(terminarDto)) dto: z.infer<typeof terminarDto>) { return this.contratos.terminar(id, dto); }

  @Post(':contratoId/archivar') @RequierePermiso('03', 'aprobar')
  archivar(@uuid('contratoId') id: string, @Body(new ZodPipe(archivarDto)) dto: z.infer<typeof archivarDto>) { return this.contratos.archivar(id, dto.motivo); }

  @Post(':contratoId/obligaciones') @RequierePermiso('03', 'crear')
  crearObligacion(@uuid('contratoId') id: string, @Body(new ZodPipe(crearObligacionDto)) dto: z.infer<typeof crearObligacionDto>) { return this.contratos.crearObligacion(id, dto); }

  @Post(':contratoId/obligaciones/regenerar') @RequierePermiso('03', 'editar')
  regenerar(@uuid('contratoId') id: string) { return this.contratos.regenerarOcurrencias(id); }

  @Post(':contratoId/garantias') @RequierePermiso('03', 'crear')
  crearGarantia(@uuid('contratoId') id: string, @Body(new ZodPipe(crearGarantiaDto)) dto: z.infer<typeof crearGarantiaDto>) { return this.contratos.crearGarantia(id, dto); }

  @Post(':contratoId/novedades') @RequierePermiso('03', 'editar')
  crearNovedad(@uuid('contratoId') id: string, @Body(new ZodPipe(crearNovedadDto)) dto: z.infer<typeof crearNovedadDto>) { return this.contratos.crearNovedad(id, dto); }
}
