import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuthModule } from '../auth/auth.module';
import { PqrsController, PqrsPublicoController } from './pqrs.controller';
import { PqrsService } from './pqrs.service';

@Module({
  imports: [AuditoriaModule, AuthModule],
  controllers: [PqrsController, PqrsPublicoController],
  providers: [PqrsService],
  exports: [PqrsService],
})
export class PqrsModule {}
