import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuthModule } from '../auth/auth.module';
import { InformesController } from './informes.controller';
import { InformesService } from './informes.service';

@Module({ imports: [AuditoriaModule, AuthModule], controllers: [InformesController], providers: [InformesService], exports: [InformesService] })
export class InformesModule {}
