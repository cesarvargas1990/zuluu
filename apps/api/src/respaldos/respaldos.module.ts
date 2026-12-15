import { Module } from '@nestjs/common';
import { SuperadminGuard } from '../admin/superadmin.guard';
import { AuthModule } from '../auth/auth.module';
import { RespaldosController } from './respaldos.controller';
import { RespaldosService } from './respaldos.service';

@Module({
  imports: [AuthModule],
  controllers: [RespaldosController],
  providers: [RespaldosService, SuperadminGuard],
})
export class RespaldosModule {}
