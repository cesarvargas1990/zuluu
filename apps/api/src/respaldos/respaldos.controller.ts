import { Body, Controller, Get, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { SuperadminGuard } from '../admin/superadmin.guard';
import type { RequestAutenticado } from '../auth/jwt.guard';
import { ZodPipe } from '../common/zod.pipe';
import { RespaldosService } from './respaldos.service';

const entero = (min: number, max: number) =>
  z.number().int().min(min, `Mínimo ${min}`).max(max, `Máximo ${max}`);
const politica = z
  .object({
    frecuenciaHoras: entero(1, 24),
    diarios: entero(1, 90),
    semanales: entero(0, 52),
    mensuales: entero(0, 120),
  })
  .strict();
const vacioO = (esquema: z.ZodType<string>) => z.union([z.literal(''), esquema]);
const destinos = z
  .object({
    correo: vacioO(z.email('Correo inválido').max(254)),
    s3Uri: vacioO(
      z
        .string()
        .regex(/^s3:\/\/[a-z0-9][a-z0-9.-]+(\/[\w./-]*)?$/, 'Use el formato s3://bucket/carpeta'),
    ),
    s3Endpoint: vacioO(z.url({ protocol: /^https$/, error: 'Debe empezar por https://' })),
    latidoUrl: vacioO(z.url({ protocol: /^https$/, error: 'Debe empezar por https://' })),
  })
  .strict();
const solicitud = z
  .object({ motivo: z.string('Escriba el motivo').trim().min(3, 'Escriba el motivo').max(300) })
  .strict();

@Controller('admin/respaldos')
@UseGuards(SuperadminGuard)
export class RespaldosController {
  constructor(private readonly respaldos: RespaldosService) {}

  @Get()
  panel() {
    return this.respaldos.panel();
  }

  @Patch('politica')
  cambiarPolitica(@Body(new ZodPipe(politica)) body: z.infer<typeof politica>) {
    return this.respaldos.cambiarPolitica(body);
  }

  @Patch('destinos')
  cambiarDestinos(@Body(new ZodPipe(destinos)) body: z.infer<typeof destinos>) {
    return this.respaldos.cambiarDestinos(body);
  }

  @Post('solicitudes')
  solicitar(
    @Body(new ZodPipe(solicitud)) body: z.infer<typeof solicitud>,
    @Req() req: RequestAutenticado,
  ) {
    return this.respaldos.solicitar(body.motivo, req.auth.sub);
  }
}
