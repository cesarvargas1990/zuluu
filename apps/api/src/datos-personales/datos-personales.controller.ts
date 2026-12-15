import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import { ESTADOS_SOLICITUD, TIPOS_SOLICITUD } from './datos-personales.reglas';
import { DatosPersonalesService } from './datos-personales.service';

const texto = (min: number, max: number, mensaje: string) =>
  z.string(mensaje).trim().min(min, mensaje).max(max);
const titular = {
  titular: texto(3, 180, 'Escriba el nombre del titular'),
  documento: texto(3, 40, 'Escriba el documento'),
};
const autorizacion = z
  .object({
    ...titular,
    finalidad: texto(5, 500, 'Describa la finalidad'),
    versionPolitica: texto(1, 40, 'Indique la versión de la política'),
    canal: z.enum(['PRESENCIAL', 'CORREO', 'FORMULARIO', 'TELEFONICO'], 'Canal no válido'),
  })
  .strict();
const textos = z
  .object({
    version: texto(1, 40, 'Indique la versión'),
    politica: texto(50, 20000, 'Escriba la política'),
    autorizacion: texto(20, 5000, 'Escriba el texto de autorización'),
    aprobadoPor: z.string().trim().max(180).optional(),
  })
  .strict();
const solicitud = z
  .object({
    ...titular,
    tipo: z.enum(TIPOS_SOLICITUD, 'Tipo no válido'),
    detalle: texto(5, 2000, 'Describa la solicitud'),
    fechaRecibida: z.iso.date('Fecha inválida'),
  })
  .strict();
const cambio = z
  .object({
    estado: z.enum(ESTADOS_SOLICITUD, 'Estado no válido'),
    respuesta: z.string().trim().max(2000).optional(),
    prorrogar: z.boolean().optional(),
  })
  .strict();

/** Protección de datos personales (Ley 1581), área 01 Administración. */
@Controller('datos-personales')
@RequiereCondominio()
export class DatosPersonalesController {
  constructor(private readonly datos: DatosPersonalesService) {}

  @Get('autorizaciones')
  @RequierePermiso('01', 'leer')
  autorizaciones() {
    return this.datos.autorizaciones();
  }

  @Post('autorizaciones')
  @RequierePermiso('01', 'crear')
  registrarAutorizacion(@Body(new ZodPipe(autorizacion)) body: z.infer<typeof autorizacion>) {
    return this.datos.registrarAutorizacion(body);
  }

  @Post('autorizaciones/:id/revocar')
  @RequierePermiso('01', 'editar')
  revocar(@Param('id', ParseUUIDPipe) id: string) {
    return this.datos.revocar(id);
  }

  @Get('textos')
  @RequierePermiso('01', 'leer')
  textos() {
    return this.datos.textos();
  }

  @Post('textos')
  @RequierePermiso('01', 'editar')
  guardarTexto(@Body(new ZodPipe(textos)) body: z.infer<typeof textos>) {
    return this.datos.guardarTexto(body);
  }

  @Get('solicitudes')
  @RequierePermiso('01', 'leer')
  solicitudes() {
    return this.datos.solicitudes();
  }

  @Post('solicitudes')
  @RequierePermiso('01', 'crear')
  registrarSolicitud(@Body(new ZodPipe(solicitud)) body: z.infer<typeof solicitud>) {
    return this.datos.registrarSolicitud(body);
  }

  @Patch('solicitudes/:id')
  @RequierePermiso('01', 'editar')
  actualizarSolicitud(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(cambio)) body: z.infer<typeof cambio>,
  ) {
    return this.datos.actualizarSolicitud(id, body);
  }
}
