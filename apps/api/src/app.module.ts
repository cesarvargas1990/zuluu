import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module';
import { CarteraModule } from './cartera/cartera.module';
import { AuditoriaModule } from './auditoria/auditoria.module';
import { PortalModule } from './portal/portal.module';
import { MulticondominioModule } from './multicondominio/multicondominio.module';
import { AuthModule } from './auth/auth.module';
import { JwtGuard } from './auth/jwt.guard';
import { MfaGuard } from './auth/mfa.guard';
import { AutorizacionModule } from './autorizacion/autorizacion.module';
import { CondominioGuard } from './autorizacion/condominio.guard';
import { PermisoGuard } from './autorizacion/permiso.guard';
import { ConfigEnvModule } from './config/config.module';
import { ContextoMiddleware } from './contexto/contexto-solicitud';
import { HealthModule } from './health/health.module';
import { PropietariosModule } from './propietarios/propietarios.module';
import { PrismaModule } from './prisma/prisma.module';
import { RecaudosModule } from './recaudos/recaudos.module';
import { CuentasCobroModule } from './cuentas-cobro/cuentas-cobro.module';
import { AmbientalModule } from './ambiental/ambiental.module';
import { DocumentosModule } from './documentos/documentos.module';
import { JuridicoModule } from './juridico/juridico.module';
import { PqrsModule } from './pqrs/pqrs.module';
import { ContratosModule } from './contratos/contratos.module';
import { GastosModule } from './gastos/gastos.module';
import { ReservasModule } from './reservas/reservas.module';
import { ReunionesModule } from './reuniones/reuniones.module';
import { TesoreriaModule } from './tesoreria/tesoreria.module';
import { GeneracionModule } from './generacion/generacion.module';
import { ReglamentoModule } from './reglamento/reglamento.module';
import { InformesModule } from './informes/informes.module';
import { MantenimientoModule } from './mantenimiento/mantenimiento.module';
import { TareasModule } from './tareas/tareas.module';
import { ProgramadorModule } from './programador/programador.module';
import { RespaldosModule } from './respaldos/respaldos.module';
import { DatosPersonalesModule } from './datos-personales/datos-personales.module';

@Module({
  imports: [
    ConfigEnvModule,
    PrismaModule,
    AuditoriaModule,
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 300 }]),
    HealthModule,
    AuthModule,
    AutorizacionModule,
    AdminModule,
    MulticondominioModule,
    PortalModule,
    CarteraModule,
    PropietariosModule,
    RecaudosModule,
    CuentasCobroModule,
    AmbientalModule,
    DocumentosModule,
    JuridicoModule,
    PqrsModule,
    ContratosModule,
    GastosModule,
    TareasModule,
    MantenimientoModule,
    InformesModule,
    ReservasModule,
    ReunionesModule,
    TesoreriaModule,
    GeneracionModule,
    ReglamentoModule,
    ProgramadorModule,
    RespaldosModule,
    DatosPersonalesModule,
  ],
  providers: [
    // Orden de ejecución: límite → identidad → MFA → condominio → permiso. Denegar por defecto.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: JwtGuard },
    { provide: APP_GUARD, useExisting: MfaGuard },
    { provide: APP_GUARD, useExisting: CondominioGuard },
    { provide: APP_GUARD, useExisting: PermisoGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(ContextoMiddleware).forRoutes('*path');
  }
}
