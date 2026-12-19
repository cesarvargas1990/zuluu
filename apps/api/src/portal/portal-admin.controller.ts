import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import { PortalAdminService } from './portal-admin.service';
import {
  anularComunicadoDto,
  comunicadoDto,
  crearAccesoDto,
  enlacePagoDto,
  estadoAccesoDto,
  mediosPagoDto,
  resolverVisitanteDto,
} from './portal.reglas';

/** REQ-021 · Administración del portal de propietarios (área 01): `leer` consulta · `crear` otorga/publica · `editar` revoca/configura. */
@Controller('portal-admin')
@RequiereCondominio()
export class PortalAdminController {
  constructor(private readonly servicio: PortalAdminService) {}

  @Get('accesos') @RequierePermiso('01', 'leer')
  accesos() { return this.servicio.listarAccesos(); }

  @Get('visitantes') @RequierePermiso('01', 'leer')
  visitantes(@Query('unidadId') unidadId?: string, @Query('desde') desde?: string, @Query('hasta') hasta?: string, @Query('estado') estado?: string) {
    return this.servicio.listarVisitantes({ unidadId, desde, hasta, estado });
  }

  /** Autorizar o rechazar la solicitud de un visitante (editar el área 01). */
  @Post('visitantes/:id/resolver') @RequierePermiso('01', 'editar')
  resolverVisitante(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(resolverVisitanteDto)) b: z.infer<typeof resolverVisitanteDto>) {
    return this.servicio.resolverVisitante(id, b);
  }

  @Post('accesos') @RequierePermiso('01', 'crear')
  crear(@Body(new ZodPipe(crearAccesoDto)) b: z.infer<typeof crearAccesoDto>) { return this.servicio.crearAcceso(b); }

  @Patch('accesos/:id') @RequierePermiso('01', 'editar')
  estado(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(estadoAccesoDto)) b: z.infer<typeof estadoAccesoDto>) {
    return this.servicio.cambiarEstadoAcceso(id, b.activo);
  }

  @Get('comunicados') @RequierePermiso('01', 'leer')
  comunicados() { return this.servicio.listarComunicados(); }

  @Post('comunicados') @RequierePermiso('01', 'crear')
  publicar(@Body(new ZodPipe(comunicadoDto)) b: z.infer<typeof comunicadoDto>) { return this.servicio.publicarComunicado(b); }

  @Post('comunicados/:id/anular') @RequierePermiso('01', 'editar')
  anular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(anularComunicadoDto)) b: z.infer<typeof anularComunicadoDto>) {
    return this.servicio.anularComunicado(id, b.motivo);
  }

  @Get('medios-pago') @RequierePermiso('01', 'leer')
  medios() { return this.servicio.mediosPago(); }

  @Get('enlace-pago') @RequierePermiso('01', 'leer')
  enlace() { return this.servicio.enlacePago(); }

  @Put('enlace-pago') @RequierePermiso('01', 'editar')
  guardarEnlace(@Body(new ZodPipe(enlacePagoDto)) b: z.infer<typeof enlacePagoDto>) { return this.servicio.guardarEnlacePago(b.url); }

  @Put('medios-pago') @RequierePermiso('01', 'editar')
  guardarMedios(@Body(new ZodPipe(mediosPagoDto)) b: z.infer<typeof mediosPagoDto>) { return this.servicio.guardarMediosPago(b.medios); }
}
