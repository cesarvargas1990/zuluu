import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuthModule } from '../auth/auth.module';
import { MantenimientoController } from './mantenimiento.controller';
import { MantenimientoService } from './mantenimiento.service';

@Module({ imports: [AuditoriaModule, AuthModule], controllers: [MantenimientoController], providers: [MantenimientoService], exports: [MantenimientoService] })
export class MantenimientoModule {}
