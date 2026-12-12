import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { TesoreriaController } from './tesoreria.controller';
import { TesoreriaService } from './tesoreria.service';

@Module({ imports: [AuditoriaModule], controllers: [TesoreriaController], providers: [TesoreriaService], exports: [TesoreriaService] })
export class TesoreriaModule {}
