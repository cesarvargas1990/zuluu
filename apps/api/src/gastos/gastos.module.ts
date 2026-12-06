import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { GastosController } from './gastos.controller';
import { GastosService } from './gastos.service';

@Module({ imports: [AuditoriaModule], controllers: [GastosController], providers: [GastosService] })
export class GastosModule {}
