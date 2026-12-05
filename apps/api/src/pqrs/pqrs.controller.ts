import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { Publico } from '../auth/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import { actuacionDto, anularDto, asignarDto, cerrarDto, consultaPublicaDto, festivoDto, filtrosDto, plazoDto, radicarDto, respuestaDto } from './pqrs.dto';
import { PqrsService } from './pqrs.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);

/** REQ-009 · PQRS (área 08). */
@Controller('pqrs')
@RequiereCondominio()
export class PqrsController {
  constructor(private readonly pqrs: PqrsService) {}

  @Get('tablero') @RequierePermiso('08', 'leer')
  tablero() { return this.pqrs.tablero(); }

  @Get('reportes/listado') @RequierePermiso('08', 'exportar')
  async listado(@Query() q: unknown, @Res() res: Response) {
    const archivo = await this.pqrs.listadoExcel(consulta(filtrosDto, q));
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="pqrs.xlsx"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(archivo);
  }

  @Get('plazos') @RequierePermiso('08', 'leer')
  plazos() { return this.pqrs.listarPlazos(); }

  @Post('plazos') @RequierePermiso('08', 'aprobar')
  crearPlazo(@Body(new ZodPipe(plazoDto)) dto: z.infer<typeof plazoDto>) { return this.pqrs.configurarPlazo(dto); }

  @Get('festivos') @RequierePermiso('08', 'leer')
  festivos() { return this.pqrs.listarFestivos(); }

  @Post('festivos') @RequierePermiso('08', 'aprobar')
  crearFestivo(@Body(new ZodPipe(festivoDto)) dto: z.infer<typeof festivoDto>) { return this.pqrs.crearFestivo(dto); }

  @Get('casos') @RequierePermiso('08', 'leer')
  listar(@Query() q: unknown) { return this.pqrs.listar(consulta(filtrosDto, q)); }

  @Post('casos') @RequierePermiso('08', 'crear')
  radicar(@Body(new ZodPipe(radicarDto)) dto: z.infer<typeof radicarDto>) { return this.pqrs.radicar(dto); }

  @Get('casos/:casoId') @RequierePermiso('08', 'leer')
  detalle(@uuid('casoId') id: string) { return this.pqrs.detalle(id); }

  @Post('casos/:casoId/asignar') @RequierePermiso('08', 'aprobar')
  asignar(@uuid('casoId') id: string, @Body(new ZodPipe(asignarDto)) dto: z.infer<typeof asignarDto>) { return this.pqrs.asignar(id, dto); }

  @Post('casos/:casoId/actuaciones') @RequierePermiso('08', 'editar')
  actuacion(@uuid('casoId') id: string, @Body(new ZodPipe(actuacionDto)) dto: z.infer<typeof actuacionDto>) { return this.pqrs.registrarActuacion(id, dto.descripcion); }

  @Post('casos/:casoId/respuestas') @RequierePermiso('08', 'editar')
  responder(@uuid('casoId') id: string, @Body(new ZodPipe(respuestaDto)) dto: z.infer<typeof respuestaDto>) { return this.pqrs.responder(id, dto); }

  @Post('casos/:casoId/cerrar') @RequierePermiso('08', 'editar')
  cerrar(@uuid('casoId') id: string, @Body(new ZodPipe(cerrarDto)) dto: z.infer<typeof cerrarDto>) { return this.pqrs.cerrar(id, dto.evidencia); }

  @Post('casos/:casoId/anular') @RequierePermiso('08', 'aprobar')
  anular(@uuid('casoId') id: string, @Body(new ZodPipe(anularDto)) dto: z.infer<typeof anularDto>) { return this.pqrs.anular(id, dto.motivo); }
}

/** Consulta de estado para el solicitante: radicado + código de seguimiento. Sin sesión y con límite por IP. */
@Controller('publico/pqrs')
export class PqrsPublicoController {
  constructor(private readonly pqrs: PqrsService) {}

  @Publico()
  @Throttle({ default: { limit: () => Number(process.env.PQRS_PUBLICO_LIMITE ?? 20), ttl: 60_000 } })
  @Get(':condominioId/:radicado')
  consultar(@Param('condominioId', ParseUUIDPipe) condominioId: string, @Param('radicado') radicado: string, @Query() q: unknown) {
    const { codigo } = consulta(consultaPublicaDto, q);
    return this.pqrs.consultaPublica(condominioId, radicado, codigo);
  }
}
