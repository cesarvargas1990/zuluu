import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { z } from 'zod';
import { RequiereCondominio } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import type { ArchivoCargado } from '../recaudos/recaudos.service';
import { PortalService } from './portal.service';
import {
  cancelarReservaDto,
  consultaFechaDto,
  radicarPqrsDto,
  reportarPagoDto,
  solicitarReservaDto,
  visitanteDto,
} from './portal.reglas';

const DIEZ_MB = 10 * 1024 * 1024;

/**
 * REQ-021 · Portal del propietario. Solo el rol PROPIETARIO; cada operación se acota a las unidades
 * vinculadas al usuario (ver `PortalService`). No usa permisos de área.
 */
@Controller('portal')
@RequiereCondominio({ roles: ['PROPIETARIO'] })
export class PortalController {
  constructor(private readonly servicio: PortalService) {}

  @Get('yo') yo() { return this.servicio.yo(); }

  @Get('unidades/:unidadId/estado-cuenta')
  estadoCuenta(@Param('unidadId', ParseUUIDPipe) id: string) { return this.servicio.estadoCuenta(id); }

  @Get('unidades/:unidadId/pagos')
  pagos(@Param('unidadId', ParseUUIDPipe) id: string) { return this.servicio.pagos(id); }

  @Get('unidades/:unidadId/meses')
  meses(@Param('unidadId', ParseUUIDPipe) id: string) { return this.servicio.meses(id); }

  @Post('pagos')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: DIEZ_MB } }))
  reportarPago(@Body(new ZodPipe(reportarPagoDto)) b: z.infer<typeof reportarPagoDto>, @UploadedFile() archivo?: ArchivoCargado) {
    return this.servicio.reportarPago(b, archivo);
  }

  @Post('pagos/:id/soporte')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: DIEZ_MB } }))
  soporte(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() archivo?: ArchivoCargado) {
    if (!archivo) throw new BadRequestException('Seleccione el comprobante.');
    return this.servicio.subirSoporte(id, archivo);
  }

  @Get('pqrs') pqrs() { return this.servicio.misPqrs(); }
  @Post('pqrs') radicar(@Body(new ZodPipe(radicarPqrsDto)) b: z.infer<typeof radicarPqrsDto>) { return this.servicio.radicarPqrs(b); }
  @Get('pqrs/:id') detalle(@Param('id', ParseUUIDPipe) id: string) { return this.servicio.detallePqrs(id); }

  @Get('zonas') zonas() { return this.servicio.zonas(); }
  @Get('zonas/:id/disponibilidad')
  disponibilidad(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(consultaFechaDto)) q: z.infer<typeof consultaFechaDto>) {
    return this.servicio.disponibilidad(id, q.fecha);
  }
  @Get('reservas') reservas() { return this.servicio.misReservas(); }
  @Post('reservas') reservar(@Body(new ZodPipe(solicitarReservaDto)) b: z.infer<typeof solicitarReservaDto>) { return this.servicio.solicitarReserva(b); }
  @Post('reservas/:id/cancelar')
  cancelar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(cancelarReservaDto)) b: z.infer<typeof cancelarReservaDto>) {
    return this.servicio.cancelarReserva(id, b);
  }

  @Get('visitantes') visitantes() { return this.servicio.visitantes(); }
  @Post('visitantes') solicitarVisita(@Body(new ZodPipe(visitanteDto)) b: z.infer<typeof visitanteDto>) { return this.servicio.solicitarVisitante(b); }
  @Post('visitantes/:id/cancelar') cancelarVisita(@Param('id', ParseUUIDPipe) id: string) { return this.servicio.cancelarVisitante(id); }

  @Get('comunicados') comunicados() { return this.servicio.comunicados(); }
  @Get('novedades') novedades() { return this.servicio.novedades(); }
}
