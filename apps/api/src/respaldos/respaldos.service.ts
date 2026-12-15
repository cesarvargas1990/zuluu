import {
  ConflictException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Mailer } from '../auth/mailer';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { hoyEnBogota } from '../recaudos/recaudos.reglas';
import {
  alertasRespaldo,
  POLITICA_DEFECTO,
  RPO_HORAS,
  RTO_HORAS,
  type Politica,
} from './respaldos.reglas';

const PARAM_POLITICA = 'respaldo_politica';
const PARAM_ALERTA = 'respaldo_ultima_alerta';
const PARAM_DESTINOS = 'respaldo_destinos';

export interface Destinos {
  correo: string;
  s3Uri: string;
  s3Endpoint: string;
  latidoUrl: string;
}
const SIN_DESTINOS: Destinos = { correo: '', s3Uri: '', s3Endpoint: '', latidoUrl: '' };

@Injectable()
export class RespaldosService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(RespaldosService.name);
  private reloj?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly mailer: Mailer,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.reloj = setInterval(() => {
      this.avisar().catch((e) =>
        this.log.error(`No se pudo evaluar las alertas de respaldo: ${e}`),
      );
    }, 3_600_000);
    this.reloj.unref();
  }

  onModuleDestroy() {
    clearInterval(this.reloj);
  }

  async politica(): Promise<Politica> {
    const p = await this.prisma.parametroSistema.findUnique({ where: { clave: PARAM_POLITICA } });
    return { ...POLITICA_DEFECTO, ...(p?.valor as Partial<Politica> | undefined) };
  }

  async destinos(): Promise<Destinos> {
    const p = await this.prisma.parametroSistema.findUnique({ where: { clave: PARAM_DESTINOS } });
    return { ...SIN_DESTINOS, ...(p?.valor as Partial<Destinos> | undefined) };
  }

  async cambiarDestinos(nuevos: Destinos) {
    const antes = await this.destinos();
    await this.prisma.$transaction(async (tx) => {
      await tx.parametroSistema.update({
        where: { clave: PARAM_DESTINOS },
        data: { valor: { ...nuevos }, actualizadoPor: contexto.actual().usuarioId ?? null },
      });
      await this.auditoria.registrar(tx, {
        accion: 'respaldo.destinos_cambiados',
        objetoTipo: 'parametro_sistema',
        objetoId: PARAM_DESTINOS,
        antes,
        despues: nuevos,
      });
    });
    return this.panel();
  }

  private historial() {
    return this.prisma.respaldoEjecucion.findMany({ orderBy: { inicio: 'desc' }, take: 100 });
  }

  async panel() {
    const [politica, destinos, ejecuciones, pendiente] = await Promise.all([
      this.politica(),
      this.destinos(),
      this.historial(),
      this.prisma.solicitudRespaldo.findFirst({ where: { atendidaEn: null } }),
    ]);
    return {
      politica,
      destinos,
      rpoHoras: RPO_HORAS,
      rtoHoras: RTO_HORAS,
      pendiente,
      alertas: alertasRespaldo(ejecuciones),
      ejecuciones: ejecuciones.map((e) => ({
        ...e,
        tamanoBytes: e.tamanoBytes === null ? null : Number(e.tamanoBytes),
      })),
    };
  }

  async cambiarPolitica(nueva: Politica) {
    const antes = await this.politica();
    await this.prisma.$transaction(async (tx) => {
      await tx.parametroSistema.update({
        where: { clave: PARAM_POLITICA },
        data: { valor: { ...nueva }, actualizadoPor: contexto.actual().usuarioId ?? null },
      });
      await this.auditoria.registrar(tx, {
        accion: 'respaldo.politica_cambiada',
        objetoTipo: 'parametro_sistema',
        objetoId: PARAM_POLITICA,
        antes,
        despues: nueva,
      });
    });
    return this.panel();
  }

  async solicitar(motivo: string, usuarioId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const s = await tx.solicitudRespaldo.create({ data: { motivo, solicitadoPor: usuarioId } });
        await this.auditoria.registrar(tx, {
          accion: 'respaldo.solicitado',
          objetoTipo: 'solicitud_respaldo',
          objetoId: s.id,
          despues: { motivo },
        });
        return s;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException('Ya hay un respaldo manual pendiente de ejecución.');
      throw e;
    }
  }

  /** Correo a los superadministradores; como máximo uno al día por tipo de alerta. */
  async avisar(ahora = new Date()) {
    const alertas = alertasRespaldo(await this.historial(), ahora);
    if (alertas.length === 0) return;
    const huella = `${hoyEnBogota(ahora)}:${alertas.map((a) => a.codigo).join(',')}`;
    const previa = await this.prisma.parametroSistema.findUnique({
      where: { clave: PARAM_ALERTA },
    });
    if ((previa?.valor as { huella?: string } | undefined)?.huella === huella) return;
    const destinatarios = await this.prisma.usuario.findMany({
      where: { esSuperadmin: true, activo: true },
    });
    for (const d of destinatarios) {
      await this.mailer.enviar({
        para: d.email,
        asunto: 'ZULU ADMIN · Alerta de respaldos',
        texto: `${alertas.map((a) => `- ${a.mensaje}`).join('\n')}\n\nRevise Administración ZULU > Respaldos.`,
      });
    }
    // Se marca después de enviar: si el correo falla, se reintenta en la próxima hora.
    await this.prisma.parametroSistema.update({
      where: { clave: PARAM_ALERTA },
      data: { valor: { huella } },
    });
  }
}
