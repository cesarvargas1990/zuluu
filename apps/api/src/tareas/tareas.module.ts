import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuthModule } from '../auth/auth.module';
import { TareasController } from './tareas.controller';
import { TareasService } from './tareas.service';

@Module({ imports: [AuditoriaModule, AuthModule], controllers: [TareasController], providers: [TareasService], exports: [TareasService] })
export class TareasModule {}
