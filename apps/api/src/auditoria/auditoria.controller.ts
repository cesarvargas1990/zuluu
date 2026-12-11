import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import { AuditoriaAlertasService } from './auditoria-alertas.service';
import { AuditoriaConsultaService } from './auditoria-consulta.service';
import { AuditoriaIntegridadService } from './auditoria-integridad.service';
import { atenderAlertaDto, estadoAlertaDto, exportarDto, filtrosEventosDto, reglasDto, resumenDto, retencionDto } from './auditoria.dto';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) {
    throw new BadRequestException({
      mensaje: 'Revise los filtros de la consulta.',
      errores: r.error.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })),
    });
  }
  return r.data;
};

/**
 * REQ-023 · Auditoría (área 01). `leer` consulta, historial, resumen, alertas y reglas · `exportar` informes Excel/PDF ·
 * `aprobar` procesa y atiende alertas, configura reglas y conservación y verifica la integridad.
 * No existe ningún endpoint que modifique o elimine eventos. Las rutas estáticas van antes que las parametrizadas.
 */
@Controller('auditoria')
// La bitácora expone actores e IP: solo el administrador (el rol Auditor/Revisoría Fiscal está pendiente, P-GEN-1).
@RequiereCondominio({ roles: ['ADMINISTRADOR'] })
export class AuditoriaController {
  constructor(
    private readonly consultas: AuditoriaConsultaService,
    private readonly alertas: AuditoriaAlertasService,
    private readonly integridad: AuditoriaIntegridadService,
  ) {}

  @Get('eventos') @RequierePermiso('01', 'leer')
  eventos(@Query() q: unknown) { return this.consultas.listar(consulta(filtrosEventosDto, q)); }

  @Get('objetos/:objetoTipo/:objetoId/historial') @RequierePermiso('01', 'leer')
  historial(@Param('objetoTipo') tipo: string, @Param('objetoId') id: string) { return this.consultas.historial(tipo, id); }

  @Get('resumen') @RequierePermiso('01', 'leer')
  resumen(@Query() q: unknown) { const f = consulta(resumenDto, q); return this.consultas.resumen(f.desde, f.hasta); }

  @Get('exportar') @RequierePermiso('01', 'exportar')
  async exportar(@Query() q: unknown, @Res() res: Response) {
    const { formato, ...filtros } = consulta(exportarDto, q);
    const a = await this.consultas.exportar(filtros, formato);
    res.set({
      'Content-Type': a.tipo,
      'Content-Disposition': `attachment; filename="${a.nombre}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(a.datos);
  }

  @Get('alertas/reglas') @RequierePermiso('01', 'leer')
  reglas() { return this.alertas.obtenerReglas(); }

  @Put('alertas/reglas') @RequierePermiso('01', 'aprobar')
  actualizarReglas(@Body(new ZodPipe(reglasDto)) dto: z.infer<typeof reglasDto>) { return this.alertas.actualizarReglas(dto); }

  @Post('alertas/procesar') @RequierePermiso('01', 'aprobar')
  procesar() { return this.alertas.procesar(); }

  @Get('alertas') @RequierePermiso('01', 'leer')
  listarAlertas(@Query() q: unknown) { return this.alertas.listar(consulta(estadoAlertaDto, q).estado); }

  @Post('alertas/:id/atender') @RequierePermiso('01', 'aprobar')
  atender(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(atenderAlertaDto)) dto: z.infer<typeof atenderAlertaDto>) {
    return this.alertas.atender(id, dto.estado, dto.nota);
  }

  @Post('integridad/verificar') @RequierePermiso('01', 'aprobar')
  verificar() { return this.integridad.verificar(); }

  /** Responde `null` (JSON) si nunca se ha verificado. */
  @Get('integridad/ultima') @RequierePermiso('01', 'leer')
  async ultima(@Res() res: Response) { res.json(await this.integridad.ultima()); }

  @Get('retencion') @RequierePermiso('01', 'leer')
  retencion() { return this.integridad.obtenerRetencion(); }

  @Put('retencion') @RequierePermiso('01', 'aprobar')
  actualizarRetencion(@Body(new ZodPipe(retencionDto)) dto: z.infer<typeof retencionDto>) { return this.integridad.actualizarRetencion(dto.meses); }
}
