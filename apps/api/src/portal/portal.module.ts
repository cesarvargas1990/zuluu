import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuthModule } from '../auth/auth.module';
import { CarteraModule } from '../cartera/cartera.module';
import { PqrsModule } from '../pqrs/pqrs.module';
import { RecaudosModule } from '../recaudos/recaudos.module';
import { ReservasModule } from '../reservas/reservas.module';
import { PortalAdminController } from './portal-admin.controller';
import { PortalAdminService } from './portal-admin.service';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';

@Module({
  imports: [AuditoriaModule, AuthModule, CarteraModule, RecaudosModule, PqrsModule, ReservasModule],
  controllers: [PortalController, PortalAdminController],
  providers: [PortalService, PortalAdminService],
})
export class PortalModule {}
