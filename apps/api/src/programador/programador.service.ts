import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Env } from '../config/env';
import type { Rol } from '@prisma/client';
import { ENV } from '../config/env';
import { contexto } from '../contexto/contexto-solicitud';
import { PrismaService } from '../prisma/prisma.service';
import { ContratosService } from '../contratos/contratos.service';
import { TareasService } from '../tareas/tareas.service';
import { MantenimientoService } from '../mantenimiento/mantenimiento.service';
import { ReservasService } from '../reservas/reservas.service';
import { InformesService } from '../informes/informes.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { AuditoriaAlertasService } from '../auditoria/auditoria-alertas.service';

const LOCK_ID = 7_260_120_071;
type Tenant = { id: string };
type SystemContext = { condominioId: string; usuarioId: string; roles: Rol[]; membresiaIds: string[]; userAgent: string };

@Injectable()
export class ProgramadorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProgramadorService.name);
  private timer?: NodeJS.Timeout;
  private enEjecucion?: Promise<unknown>;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly contratos: ContratosService,
    private readonly tareas: TareasService,
    private readonly mantenimiento: MantenimientoService,
    private readonly reservas: ReservasService,
    private readonly informes: InformesService,
    private readonly auditoria: AuditoriaService,
    private readonly alertasAuditoria: AuditoriaAlertasService,
  ) {}

  onModuleInit() {
    if (!this.env.SCHEDULER_ACTIVO) return;
    this.timer = setInterval(() => void this.ejecutarCiclo().catch((e: unknown) => this.logger.error('Falló el ciclo del programador', e instanceof Error ? e.stack : String(e))), this.env.SCHEDULER_INTERVALO_MIN * 60_000);
    this.timer.unref();
    void this.ejecutarCiclo().catch((e: unknown) => this.logger.error('Falló el ciclo inicial del programador', e instanceof Error ? e.stack : String(e)));
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Método público para disparo controlado y pruebas sin esperar el intervalo. */
  ejecutarCiclo(): Promise<{ adquirido: boolean; copropiedades: number; errores: number }> {
    if (this.enEjecucion) return this.enEjecucion as Promise<{ adquirido: boolean; copropiedades: number; errores: number }>;
    this.enEjecucion = this.ejecutarConCandado().finally(() => { this.enEjecucion = undefined; });
    return this.enEjecucion as Promise<{ adquirido: boolean; copropiedades: number; errores: number }>;
  }

  private async ejecutarConCandado() {
    return this.prisma.$transaction(async (tx) => {
      const [{ adquirido } = { adquirido: false }] = await tx.$queryRaw<{ adquirido: boolean }[]>`SELECT pg_try_advisory_lock(${LOCK_ID}) AS adquirido`;
      if (!adquirido) {
        this.logger.debug('Ciclo omitido: el candado del programador está tomado');
        return { adquirido: false, copropiedades: 0, errores: 0 };
      }
      try {
        await tx.$executeRaw`SELECT set_config('app.programador', 'true', true)`;
        const tenants = await tx.$queryRaw<Tenant[]>`SELECT id FROM app_programador_copropiedades()`;
        let errores = 0;
        for (const tenant of tenants) {
          try { errores += await this.ejecutarCopropiedad(tenant.id); }
          catch (e) { errores += 1; this.logger.error(`Falló copropiedad ${tenant.id}`, e instanceof Error ? e.stack : String(e)); }
        }
        this.logger.log(`Ciclo programador.*: ${tenants.length} copropiedades, ${errores} con error`);
        return { adquirido: true, copropiedades: tenants.length, errores };
      } finally {
        await tx.$queryRaw`SELECT pg_advisory_unlock(${LOCK_ID})`;
      }
    }, { timeout: 10 * 60_000, maxWait: 10_000 });
  }

  private async ejecutarCopropiedad(condominioId: string) {
    const usuario = await this.prisma.withTenant(condominioId, async (tx) => tx.membresia.findFirst({
      where: { condominioId, activo: true, usuario: { activo: true } }, orderBy: { createdAt: 'asc' }, select: { usuarioId: true },
    }));
    if (!usuario) return 0;
    const ctx: SystemContext = { condominioId, usuarioId: usuario.usuarioId, roles: [], membresiaIds: [], userAgent: 'programador.ciclo' };
    let errores = 0;
    const conteos: Record<string, unknown> = {};
    const ejecutar = async (nombre: string, fn: () => Promise<unknown>) => {
      try { conteos[nombre] = await contexto.ejecutar(ctx, fn); }
      catch (e) { errores += 1; conteos[nombre] = { error: true }; this.logger.error(`Falló ${nombre} en copropiedad ${condominioId}`, e instanceof Error ? e.stack : String(e)); }
    };
    await ejecutar('contratos.alertas', () => this.contratos.procesarAlertas());
    await ejecutar('tareas.alertas', () => this.tareas.procesarAlertas());
    await ejecutar('mantenimiento.alertas', () => this.mantenimiento.procesarAlertas());
    await ejecutar('reservas.recordatorios', () => this.reservas.procesarRecordatorios());
    await ejecutar('auditoria.alertas', () => this.alertasAuditoria.procesar());
    const informes = await this.ejecutarInformesDeCreadores(condominioId);
    errores += informes.errores;
    conteos['informes.programaciones'] = informes;
    await contexto.ejecutar(ctx, () => this.prisma.withTenant(condominioId, (tx) => this.auditoria.registrar(tx, {
      accion: 'programador.ciclo', objetoTipo: 'programador', objetoId: condominioId, condominioId, actorId: null,
      despues: { procesos: conteos, errores },
    })));
    return errores;
  }

  private async ejecutarInformesDeCreadores(condominioId: string) {
    let errores = 0;
    let ejecutadas = 0;
    const creadores = await this.prisma.withTenant(condominioId, async (tx) => {
      const programaciones = await tx.informeProgramacion.findMany({ where: { activa: true }, select: { creadoPor: true }, distinct: ['creadoPor'] });
      const ids = programaciones.map((p) => p.creadoPor);
      return ids.length ? tx.membresia.findMany({ where: { condominioId, activo: true, usuarioId: { in: ids }, usuario: { activo: true } }, select: { usuarioId: true, id: true, rol: true } }) : [];
    });
    for (const miembro of creadores) {
      const c: SystemContext = { condominioId, usuarioId: miembro.usuarioId, roles: [miembro.rol], membresiaIds: [miembro.id], userAgent: 'programador.informes' };
      try { ejecutadas += (await contexto.ejecutar(c, () => this.informes.ejecutarProgramaciones(miembro.usuarioId))).generados; }
      catch (e) { errores += 1; this.logger.error(`Falló informes.programaciones (${miembro.usuarioId}) en copropiedad ${condominioId}`, e instanceof Error ? e.stack : String(e)); }
    }
    return { ejecutadas, errores };
  }
}
