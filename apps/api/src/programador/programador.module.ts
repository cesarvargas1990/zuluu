import { Module } from '@nestjs/common';
import { ConfigEnvModule } from '../config/config.module';
import { ContratosModule } from '../contratos/contratos.module';
import { InformesModule } from '../informes/informes.module';
import { MantenimientoModule } from '../mantenimiento/mantenimiento.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ReservasModule } from '../reservas/reservas.module';
import { TareasModule } from '../tareas/tareas.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { ProgramadorService } from './programador.service';

@Module({
  imports: [ConfigEnvModule, PrismaModule, AuditoriaModule, ContratosModule, TareasModule, MantenimientoModule, ReservasModule, InformesModule],
  providers: [ProgramadorService],
})
export class ProgramadorModule {}
