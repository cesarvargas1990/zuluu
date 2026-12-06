import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuthModule } from '../auth/auth.module';
import { ContratosController } from './contratos.controller';
import { ContratosService } from './contratos.service';

@Module({ imports: [AuditoriaModule, AuthModule], controllers: [ContratosController], providers: [ContratosService], exports: [ContratosService] })
export class ContratosModule {}
