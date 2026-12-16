import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuthModule } from '../auth/auth.module';
import { TareasModule } from '../tareas/tareas.module';
import { ReunionesController } from './reuniones.controller';
import { ReunionesService } from './reuniones.service';

@Module({ imports: [AuditoriaModule, AuthModule, TareasModule], controllers: [ReunionesController], providers: [ReunionesService], exports: [ReunionesService] })
export class ReunionesModule {}
