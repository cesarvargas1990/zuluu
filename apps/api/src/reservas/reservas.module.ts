import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuthModule } from '../auth/auth.module';
import { ReservasController } from './reservas.controller';
import { ReservasService } from './reservas.service';

@Module({ imports: [AuditoriaModule, AuthModule], controllers: [ReservasController], providers: [ReservasService], exports: [ReservasService] })
export class ReservasModule {}
