import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { JuridicoController } from './juridico.controller';
import { JuridicoService } from './juridico.service';

@Module({ imports: [AuditoriaModule], controllers: [JuridicoController], providers: [JuridicoService] })
export class JuridicoModule {}
