import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import {
  abrirConciliacionDto, actualizarCuentaDto, autoDto, crearCuentaDto, crearPartidaDto, crearTransferenciaDto, decisionConciliacionDto, deshacerDto, filtrosMovimientosDto,
  filtrosPartidasDto, importarExtractoDto, rangoDto, resolverPartidaDto, vincularDto,
} from './tesoreria.dto';
import { TesoreriaService, type ArchivoExtracto } from './tesoreria.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);
const DIEZ_MB = 10 * 1024 * 1024;

/**
 * REQ-018 · Conciliación bancaria y tesorería (área 02; solo ADMINISTRADOR y CONTADOR, por segregación de funciones). `leer` consulta · `crear` cuentas, extractos, cruces y partidas · `editar` resolver partidas,
 * transferencias y enviar a revisión · `aprobar` aprobar, devolver, cerrar y reabrir conciliaciones y deshacer cruces · `exportar` Excel.
 */
@Controller('tesoreria')
@RequiereCondominio({ roles: ['ADMINISTRADOR', 'CONTADOR'] })
export class TesoreriaController {
  constructor(private readonly tesoreria: TesoreriaService) {}

  @Get('cuentas') @RequierePermiso('02', 'leer') cuentas() { return this.tesoreria.listarCuentas(); }
  @Post('cuentas') @RequierePermiso('02', 'crear')
  crearCuenta(@Body(new ZodPipe(crearCuentaDto)) dto: z.infer<typeof crearCuentaDto>) { return this.tesoreria.crearCuenta(dto); }
  @Patch('cuentas/:cuentaId') @RequierePermiso('02', 'editar')
  actualizarCuenta(@uuid('cuentaId') id: string, @Body(new ZodPipe(actualizarCuentaDto)) dto: z.infer<typeof actualizarCuentaDto>) { return this.tesoreria.actualizarCuenta(id, dto); }

  @Post('cuentas/:cuentaId/extractos') @RequierePermiso('02', 'crear')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: DIEZ_MB } }))
  importar(@uuid('cuentaId') id: string, @UploadedFile() archivo: ArchivoExtracto | undefined, @Body() body: unknown) {
    if (!archivo) throw new BadRequestException('Seleccione un archivo Excel o CSV.');
    const r = importarExtractoDto.safeParse(body);
    if (!r.success) throw new BadRequestException(r.error.issues[0]?.message ?? 'Revise el período y los saldos del extracto.');
    return this.tesoreria.importarExtracto(id, archivo, r.data);
  }
  @Get('extractos') @RequierePermiso('02', 'leer')
  extractos(@Query('cuentaId') cuentaId?: string) { return this.tesoreria.listarExtractos(cuentaId && /^[0-9a-f-]{36}$/i.test(cuentaId) ? cuentaId : undefined); }

  @Get('movimientos') @RequierePermiso('02', 'leer') movimientos(@Query() q: unknown) { return this.tesoreria.listarMovimientos(consulta(filtrosMovimientosDto, q)); }
  @Get('movimientos/:movimientoId/candidatos') @RequierePermiso('02', 'leer') candidatos(@uuid('movimientoId') id: string) { return this.tesoreria.candidatos(id); }
  @Post('movimientos/:movimientoId/vincular') @RequierePermiso('02', 'crear')
  vincular(@uuid('movimientoId') id: string, @Body(new ZodPipe(vincularDto)) dto: z.infer<typeof vincularDto>) { return this.tesoreria.vincular(id, dto); }
  @Post('vinculos/:vinculoId/deshacer') @RequierePermiso('02', 'aprobar')
  deshacer(@uuid('vinculoId') id: string, @Body(new ZodPipe(deshacerDto)) dto: z.infer<typeof deshacerDto>) { return this.tesoreria.deshacerVinculo(id, dto.motivo); }
  @Post('conciliacion-automatica') @RequierePermiso('02', 'crear')
  auto(@Body(new ZodPipe(autoDto)) dto: z.infer<typeof autoDto>) { return this.tesoreria.conciliarAutomaticamente(dto.cuentaId, dto.periodo); }

  @Get('partidas') @RequierePermiso('02', 'leer') partidas(@Query() q: unknown) { return this.tesoreria.listarPartidas(consulta(filtrosPartidasDto, q)); }
  @Post('partidas') @RequierePermiso('02', 'crear')
  crearPartida(@Body(new ZodPipe(crearPartidaDto)) dto: z.infer<typeof crearPartidaDto>) { return this.tesoreria.crearPartida(dto); }
  @Post('partidas/:partidaId/resolver') @RequierePermiso('02', 'editar')
  resolver(@uuid('partidaId') id: string, @Body(new ZodPipe(resolverPartidaDto)) dto: z.infer<typeof resolverPartidaDto>) { return this.tesoreria.resolverPartida(id, dto.resolucion); }

  @Get('transferencias') @RequierePermiso('02', 'leer') transferencias() { return this.tesoreria.listarTransferencias(); }
  @Post('transferencias') @RequierePermiso('02', 'editar')
  transferir(@Body(new ZodPipe(crearTransferenciaDto)) dto: z.infer<typeof crearTransferenciaDto>) { return this.tesoreria.crearTransferencia(dto); }

  @Get('panel') @RequierePermiso('02', 'leer')
  panel(@Query() q: unknown) {
    const f = consulta(rangoDto, q);
    const hasta = f.hasta ?? hoyEnBogota();
    return this.tesoreria.panel(f.desde ?? `${hasta.slice(0, 4)}-01-01`, hasta, f.cuentaId);
  }
  @Get('reportes/tesoreria') @RequierePermiso('02', 'exportar')
  async excel(@Query() q: unknown, @Res() res: Response) {
    const f = consulta(rangoDto, q);
    const hasta = f.hasta ?? hoyEnBogota();
    const archivo = await this.tesoreria.excel(f.desde ?? `${hasta.slice(0, 4)}-01-01`, hasta, f.cuentaId);
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="tesoreria.xlsx"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(archivo);
  }

  @Get('conciliaciones') @RequierePermiso('02', 'leer')
  conciliaciones(@Query('cuentaId') cuentaId?: string) { return this.tesoreria.listarConciliaciones(cuentaId && /^[0-9a-f-]{36}$/i.test(cuentaId) ? cuentaId : undefined); }
  @Post('conciliaciones') @RequierePermiso('02', 'crear')
  abrir(@Body(new ZodPipe(abrirConciliacionDto)) dto: z.infer<typeof abrirConciliacionDto>) { return this.tesoreria.abrirConciliacion(dto.cuentaId, dto.periodo); }
  @Get('conciliaciones/:id') @RequierePermiso('02', 'leer') detalle(@uuid('id') id: string) { return this.tesoreria.detalleConciliacion(id); }
  @Post('conciliaciones/:id/enviar') @RequierePermiso('02', 'editar')
  enviar(@uuid('id') id: string) { return this.tesoreria.transicionar(id, 'enviar'); }
  @Post('conciliaciones/:id/aprobar') @RequierePermiso('02', 'aprobar')
  aprobar(@uuid('id') id: string) { return this.tesoreria.transicionar(id, 'aprobar'); }
  @Post('conciliaciones/:id/devolver') @RequierePermiso('02', 'aprobar')
  devolver(@uuid('id') id: string, @Body(new ZodPipe(decisionConciliacionDto)) dto: z.infer<typeof decisionConciliacionDto>) { return this.tesoreria.transicionar(id, 'devolver', dto.motivo); }
  @Post('conciliaciones/:id/cerrar') @RequierePermiso('02', 'aprobar')
  cerrar(@uuid('id') id: string) { return this.tesoreria.transicionar(id, 'cerrar'); }
  @Post('conciliaciones/:id/reabrir') @RequierePermiso('02', 'aprobar')
  reabrir(@uuid('id') id: string, @Body(new ZodPipe(decisionConciliacionDto)) dto: z.infer<typeof decisionConciliacionDto>) { return this.tesoreria.transicionar(id, 'reabrir', dto.motivo); }
}
