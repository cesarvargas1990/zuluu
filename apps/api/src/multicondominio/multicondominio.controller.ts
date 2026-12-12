import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import type { z } from 'zod';
import { RequiereCondominio } from '../autorizacion/decoradores';
import type { RequestAutenticado } from '../auth/jwt.guard';
import { ZodPipe } from '../common/zod.pipe';
import { MulticondominioService } from './multicondominio.service';
import { perfilDto } from './multicondominio.reglas';

/**
 * REQ-022 · Perfil de la copropiedad activa y panel consolidado.
 * El panel no usa `X-Condominio-Id`: recorre las copropiedades del usuario y consulta cada una aislada.
 */
@Controller('multicondominio')
export class MulticondominioController {
  constructor(private readonly servicio: MulticondominioService) {}

  @Get('perfil')
  @RequiereCondominio()
  perfil() {
    return this.servicio.perfil();
  }

  @Patch('perfil')
  @RequiereCondominio({ roles: ['ADMINISTRADOR'] })
  actualizar(@Body(new ZodPipe(perfilDto)) body: z.infer<typeof perfilDto>) {
    return this.servicio.actualizarPerfil(body);
  }

  @Get('panel')
  panel(@Req() req: RequestAutenticado) {
    return this.servicio.panel(req.auth.sub);
  }
}
