import { BadRequestException, Body, Controller, Delete, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { RequiereCondominio, RequierePermiso } from '../autorizacion/decoradores';
import { ZodPipe } from '../common/zod.pipe';
import {
  actualizarDecisionDto, actualizarParticipanteDto, actualizarReunionDto, compromisoDto, crearReunionDto, decisionDto, editarActaDto, enviarActaDto, filtrosDto, finalidadDto,
  generarActaDto, grabacionDto, motivoDto, participanteDto, proveedorDto, segmentoDto, sugerenciasDto, transcripcionDto, transcripcionManualDto, validarCompromisoDto,
} from './reuniones.dto';
import { interpretarRango } from './reuniones.reglas';
import { ReunionesService } from './reuniones.service';

const consulta = <T>(esquema: z.ZodType<T>, q: unknown): T => {
  const r = esquema.safeParse(q);
  if (!r.success) throw new BadRequestException('Revise los filtros de la consulta.');
  return r.data;
};
const uuid = (n: string) => Param(n, ParseUUIDPipe);
const cuerpo = <T>(e: z.ZodType<T>) => Body(new ZodPipe(e));

/**
 * REQ-020 · Reuniones, transcripciones y actas (área 09, «Consejo y asambleas»). `leer` consulta y firma · `crear` radica reuniones y genera borradores ·
 * `editar` participantes, grabaciones, transcripción, decisiones, compromisos y edición del acta · `aprobar` aprueba, devuelve, publica y anula actas y
 * configura proveedores · `exportar` Word/PDF. Las rutas estáticas van antes que `:id`.
 */
@Controller('reuniones')
@RequiereCondominio()
export class ReunionesController {
  constructor(private readonly reuniones: ReunionesService) {}

  @Get('proveedores') @RequierePermiso('09', 'leer') proveedores() { return this.reuniones.listarProveedores(); }
  @Put('proveedores/:finalidad') @RequierePermiso('09', 'aprobar')
  guardarProveedor(@Param('finalidad') finalidad: string, @cuerpo(proveedorDto) dto: z.infer<typeof proveedorDto>) {
    const f = finalidadDto.safeParse(finalidad);
    if (!f.success) throw new BadRequestException('Finalidad inválida.');
    return this.reuniones.guardarProveedor(f.data, dto);
  }

  @Get() @RequierePermiso('09', 'leer') listar(@Query() q: unknown) { return this.reuniones.listar(consulta(filtrosDto, q)); }
  @Post() @RequierePermiso('09', 'crear') crear(@cuerpo(crearReunionDto) dto: z.infer<typeof crearReunionDto>) { return this.reuniones.crear(dto); }
  @Get(':id') @RequierePermiso('09', 'leer') detalle(@uuid('id') id: string) { return this.reuniones.detalle(id); }
  @Patch(':id') @RequierePermiso('09', 'editar') actualizar(@uuid('id') id: string, @cuerpo(actualizarReunionDto) dto: z.infer<typeof actualizarReunionDto>) { return this.reuniones.actualizar(id, dto); }
  @Post(':id/realizada') @RequierePermiso('09', 'editar') realizada(@uuid('id') id: string) { return this.reuniones.marcarRealizada(id); }
  @Post(':id/cancelar') @RequierePermiso('09', 'editar') cancelar(@uuid('id') id: string, @cuerpo(motivoDto) dto: z.infer<typeof motivoDto>) { return this.reuniones.cancelar(id, dto.motivo); }

  @Post(':id/participantes') @RequierePermiso('09', 'editar') agregarParticipante(@uuid('id') id: string, @cuerpo(participanteDto) dto: z.infer<typeof participanteDto>) { return this.reuniones.agregarParticipante(id, dto); }
  @Patch(':id/participantes/:pid') @RequierePermiso('09', 'editar')
  actualizarParticipante(@uuid('id') id: string, @uuid('pid') pid: string, @cuerpo(actualizarParticipanteDto) dto: z.infer<typeof actualizarParticipanteDto>) { return this.reuniones.actualizarParticipante(id, pid, dto); }
  @Delete(':id/participantes/:pid') @RequierePermiso('09', 'editar') quitarParticipante(@uuid('id') id: string, @uuid('pid') pid: string) { return this.reuniones.quitarParticipante(id, pid); }

  @Post(':id/grabaciones') @RequierePermiso('09', 'editar')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: 100 * 1024 * 1024 } }))
  subirGrabacion(@uuid('id') id: string, @UploadedFile() archivo?: { originalname: string; mimetype: string; size: number; buffer: Buffer }, @Body() body?: unknown) {
    if (!archivo) throw new BadRequestException('Seleccione la grabación.');
    const p = grabacionDto.safeParse(body ?? {});
    if (!p.success) throw new BadRequestException('Origen de la grabación inválido.');
    return this.reuniones.subirGrabacion(id, archivo, p.data.origen);
  }

  /** Reproducción con soporte de rangos (permite avanzar y retroceder en el audio para verificar el texto). */
  @Get(':id/grabaciones/:gid/archivo') @RequierePermiso('09', 'leer')
  async archivoGrabacion(@uuid('id') id: string, @uuid('gid') gid: string, @Headers('range') rango: string | undefined, @Res() res: Response) {
    const a = await this.reuniones.archivoGrabacion(id, gid);
    const base = { 'Content-Type': a.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `inline; filename="${encodeURIComponent(a.nombre)}"` };
    const r = interpretarRango(rango, a.buffer.length);
    if (rango && !r) { res.status(416).set({ 'Content-Range': `bytes */${a.buffer.length}` }).end(); return; }
    if (r) { res.status(206).set({ ...base, 'Content-Range': `bytes ${r.inicio}-${r.fin}/${a.buffer.length}`, 'Content-Length': String(r.fin - r.inicio + 1) }).send(a.buffer.subarray(r.inicio, r.fin + 1)); return; }
    res.set({ ...base, 'Content-Length': String(a.buffer.length) }).send(a.buffer);
  }

  @Post(':id/transcripciones') @RequierePermiso('09', 'editar') transcribir(@uuid('id') id: string, @cuerpo(transcripcionDto) dto: z.infer<typeof transcripcionDto>) { return this.reuniones.transcribir(id, dto.grabacionId); }
  @Post(':id/transcripciones/manual') @RequierePermiso('09', 'editar') transcripcionManual(@uuid('id') id: string, @cuerpo(transcripcionManualDto) dto: z.infer<typeof transcripcionManualDto>) { return this.reuniones.transcripcionManual(id, dto.texto); }
  @Patch(':id/segmentos/:sid') @RequierePermiso('09', 'editar') editarSegmento(@uuid('id') id: string, @uuid('sid') sid: string, @cuerpo(segmentoDto) dto: z.infer<typeof segmentoDto>) { return this.reuniones.editarSegmento(id, sid, dto); }

  @Post(':id/sugerencias') @RequierePermiso('09', 'editar') sugerencias(@uuid('id') id: string, @cuerpo(sugerenciasDto) dto: z.infer<typeof sugerenciasDto>) { return this.reuniones.generarSugerencias(id, dto.fuente); }
  @Post(':id/decisiones') @RequierePermiso('09', 'editar') crearDecision(@uuid('id') id: string, @cuerpo(decisionDto) dto: z.infer<typeof decisionDto>) { return this.reuniones.crearDecision(id, dto); }
  @Patch(':id/decisiones/:did') @RequierePermiso('09', 'editar') actualizarDecision(@uuid('id') id: string, @uuid('did') did: string, @cuerpo(actualizarDecisionDto) dto: z.infer<typeof actualizarDecisionDto>) { return this.reuniones.actualizarDecision(id, did, dto); }
  @Post(':id/compromisos') @RequierePermiso('09', 'editar') crearCompromiso(@uuid('id') id: string, @cuerpo(compromisoDto) dto: z.infer<typeof compromisoDto>) { return this.reuniones.crearCompromiso(id, dto); }
  @Post(':id/compromisos/:cid/validar') @RequierePermiso('09', 'editar') validarCompromiso(@uuid('id') id: string, @uuid('cid') cid: string, @cuerpo(validarCompromisoDto) dto: z.infer<typeof validarCompromisoDto>) { return this.reuniones.validarCompromiso(id, cid, dto); }
  @Post(':id/compromisos/:cid/descartar') @RequierePermiso('09', 'editar') descartarCompromiso(@uuid('id') id: string, @uuid('cid') cid: string) { return this.reuniones.descartarCompromiso(id, cid); }

  @Post(':id/acta/generar') @RequierePermiso('09', 'crear') generarActa(@uuid('id') id: string, @cuerpo(generarActaDto) dto: z.infer<typeof generarActaDto>) { return this.reuniones.generarActa(id, dto.modo); }
  @Patch(':id/acta/versiones/:vid') @RequierePermiso('09', 'editar') editarActa(@uuid('id') id: string, @uuid('vid') vid: string, @cuerpo(editarActaDto) dto: z.infer<typeof editarActaDto>) { return this.reuniones.editarActa(id, vid, dto.contenido); }
  @Post(':id/acta/versiones/:vid/enviar') @RequierePermiso('09', 'editar') enviarActa(@uuid('id') id: string, @uuid('vid') vid: string, @cuerpo(enviarActaDto) dto: z.infer<typeof enviarActaDto>) { return this.reuniones.enviarActa(id, vid, dto); }
  @Post(':id/acta/versiones/:vid/devolver') @RequierePermiso('09', 'aprobar') devolverActa(@uuid('id') id: string, @uuid('vid') vid: string, @cuerpo(motivoDto) dto: z.infer<typeof motivoDto>) { return this.reuniones.devolverActa(id, vid, dto.motivo); }
  @Post(':id/acta/versiones/:vid/aprobar') @RequierePermiso('09', 'aprobar') aprobarActa(@uuid('id') id: string, @uuid('vid') vid: string) { return this.reuniones.aprobarActa(id, vid); }
  @Post(':id/acta/versiones/:vid/firmar') @RequierePermiso('09', 'leer') firmarActa(@uuid('id') id: string, @uuid('vid') vid: string) { return this.reuniones.firmarActa(id, vid); }
  @Post(':id/acta/versiones/:vid/publicar') @RequierePermiso('09', 'aprobar') publicarActa(@uuid('id') id: string, @uuid('vid') vid: string) { return this.reuniones.publicarActa(id, vid); }
  @Post(':id/acta/versiones/:vid/anular') @RequierePermiso('09', 'aprobar') anularActa(@uuid('id') id: string, @uuid('vid') vid: string, @cuerpo(motivoDto) dto: z.infer<typeof motivoDto>) { return this.reuniones.anularActa(id, vid, dto.motivo); }

  @Get(':id/acta/versiones/:vid/exportar') @RequierePermiso('09', 'exportar')
  async exportarActa(@uuid('id') id: string, @uuid('vid') vid: string, @Query('formato') formato: string | undefined, @Res() res: Response) {
    const f = formato?.toLowerCase();
    if (f !== 'pdf' && f !== 'word') throw new BadRequestException('Formato inválido (pdf o word).');
    const r = await this.reuniones.exportarActa(id, vid, f === 'pdf' ? 'PDF' : 'WORD');
    res.set({ 'Content-Type': r.mime, 'Content-Disposition': `attachment; filename="${r.nombre}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(r.archivo);
  }
}
