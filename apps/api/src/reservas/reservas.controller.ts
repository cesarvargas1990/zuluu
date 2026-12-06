import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import {
  actualizarZonaDto, bloqueoDto, crearZonaDto, decisionPagoDto, disponibilidadDto, filtrosDto, motivoDto, novedadDto, pagoDto, radicarDto, rangoDto, reprogramarDto,
} from './reservas.dto';
import { ReservasService } from './reservas.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);

/**
 * REQ-016 · Reserva de zonas comunes (área 01). `leer` consulta · `crear` radica · `editar` zonas, bloqueos, cancela, reprograma, finaliza y registra
 * novedades · `aprobar` autoriza, rechaza y confirma reprogramaciones · `exportar` Excel. Validar o devolver pagos exige `aprobar` en el área 02
 * (lo valida el servicio). Las rutas estáticas van antes que `:reservaId`.
 */
@Controller('reservas')
@RequiereCondominio()
export class ReservasController {
  constructor(private readonly reservas: ReservasService) {}

  @Get('zonas') @RequierePermiso('01', 'leer') zonas() { return this.reservas.listarZonas(); }
  @Post('zonas') @RequierePermiso('01', 'editar')
  crearZona(@Body(new ZodPipe(crearZonaDto)) dto: z.infer<typeof crearZonaDto>) { return this.reservas.crearZona(dto); }
  @Patch('zonas/:zonaId') @RequierePermiso('01', 'editar')
  actualizarZona(@uuid('zonaId') id: string, @Body(new ZodPipe(actualizarZonaDto)) dto: z.infer<typeof actualizarZonaDto>) { return this.reservas.actualizarZona(id, dto); }

  @Get('disponibilidad') @RequierePermiso('01', 'leer')
  disponibilidad(@Query() q: unknown) { const f = consulta(disponibilidadDto, q); return this.reservas.disponibilidad(f.zonaId, f.fecha); }
  @Get('calendario') @RequierePermiso('01', 'leer')
  calendario(@Query() q: unknown) { const f = consulta(rangoDto, q); return this.reservas.calendario(f.desde, f.hasta); }
  @Get('tablero') @RequierePermiso('01', 'leer')
  tablero(@Query() q: unknown) { const f = consulta(rangoDto, q); return this.reservas.tablero(f.desde, f.hasta); }

  @Get('bloqueos') @RequierePermiso('01', 'leer')
  bloqueos(@Query('zonaId') zonaId?: string) { return this.reservas.listarBloqueos(zonaId && /^[0-9a-f-]{36}$/i.test(zonaId) ? zonaId : undefined); }
  @Post('bloqueos') @RequierePermiso('01', 'editar')
  crearBloqueo(@Body(new ZodPipe(bloqueoDto)) dto: z.infer<typeof bloqueoDto>) { return this.reservas.crearBloqueo(dto); }
  @Post('bloqueos/:bloqueoId/liberar') @RequierePermiso('01', 'editar')
  liberar(@uuid('bloqueoId') id: string) { return this.reservas.liberarBloqueo(id); }

  @Post('recordatorios/procesar') @RequierePermiso('01', 'aprobar') recordatorios() { return this.reservas.procesarRecordatorios(); }

  @Get('reportes/listado') @RequierePermiso('01', 'exportar')
  async listado(@Query() q: unknown, @Res() res: Response) {
    const archivo = await this.reservas.excel(consulta(filtrosDto, q));
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="reservas.xlsx"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(archivo);
  }

  @Get() @RequierePermiso('01', 'leer') listar(@Query() q: unknown) { return this.reservas.listar(consulta(filtrosDto, q)); }
  @Post() @RequierePermiso('01', 'crear')
  radicar(@Body(new ZodPipe(radicarDto)) dto: z.infer<typeof radicarDto>) { return this.reservas.radicar(dto); }
  @Get(':reservaId') @RequierePermiso('01', 'leer') detalle(@uuid('reservaId') id: string) { return this.reservas.detalle(id); }

  @Post(':reservaId/autorizar') @RequierePermiso('01', 'aprobar') autorizar(@uuid('reservaId') id: string) { return this.reservas.autorizar(id); }
  @Post(':reservaId/rechazar') @RequierePermiso('01', 'aprobar')
  rechazar(@uuid('reservaId') id: string, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.reservas.rechazar(id, dto.motivo); }
  @Post(':reservaId/cancelar') @RequierePermiso('01', 'editar')
  cancelar(@uuid('reservaId') id: string, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.reservas.cancelar(id, dto.motivo); }
  @Post(':reservaId/finalizar') @RequierePermiso('01', 'editar') finalizar(@uuid('reservaId') id: string) { return this.reservas.finalizar(id); }
  @Post(':reservaId/reprogramar') @RequierePermiso('01', 'editar')
  reprogramar(@uuid('reservaId') id: string, @Body(new ZodPipe(reprogramarDto)) dto: z.infer<typeof reprogramarDto>) { return this.reservas.reprogramar(id, dto); }
  @Post(':reservaId/reprogramacion/confirmar') @RequierePermiso('01', 'aprobar') confirmar(@uuid('reservaId') id: string) { return this.reservas.confirmarReprogramacion(id); }
  @Post(':reservaId/reprogramacion/descartar') @RequierePermiso('01', 'editar')
  descartar(@uuid('reservaId') id: string, @Body(new ZodPipe(motivoDto)) dto: z.infer<typeof motivoDto>) { return this.reservas.descartarReprogramacion(id, dto.motivo); }
  @Post(':reservaId/pagos') @RequierePermiso('01', 'editar')
  pago(@uuid('reservaId') id: string, @Body(new ZodPipe(pagoDto)) dto: z.infer<typeof pagoDto>) { return this.reservas.registrarPago(id, dto); }
  @Post(':reservaId/pagos/decision') @RequierePermiso('01', 'leer')
  decidir(@uuid('reservaId') id: string, @Body(new ZodPipe(decisionPagoDto)) dto: z.infer<typeof decisionPagoDto>) { return this.reservas.decidirPago(id, dto); }
  @Post(':reservaId/novedades') @RequierePermiso('01', 'editar')
  novedad(@uuid('reservaId') id: string, @Body(new ZodPipe(novedadDto)) dto: z.infer<typeof novedadDto>) { return this.reservas.registrarNovedad(id, dto); }
}
