import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { ReglamentoController } from './reglamento.controller';
import { ReglamentoService } from './reglamento.service';

@Module({ imports: [AuditoriaModule], controllers: [ReglamentoController], providers: [ReglamentoService] })
export class ReglamentoModule {}
