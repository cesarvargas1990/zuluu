import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuthModule } from '../auth/auth.module';
import { GeneracionController } from './generacion.controller';
import { GeneracionService } from './generacion.service';

@Module({ imports: [AuditoriaModule, AuthModule], controllers: [GeneracionController], providers: [GeneracionService], exports: [GeneracionService] })
export class GeneracionModule {}
