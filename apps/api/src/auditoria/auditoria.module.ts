import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditarConsultaInterceptor } from './auditar-consulta';
import { AuditoriaAlertasService } from './auditoria-alertas.service';
import { AuditoriaConsultaService } from './auditoria-consulta.service';
import { AuditoriaIntegridadService } from './auditoria-integridad.service';
import { AuditoriaController } from './auditoria.controller';
import { AuditoriaService } from './auditoria.service';

@Global()
@Module({
  controllers: [AuditoriaController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: AuditarConsultaInterceptor },
    AuditoriaService, AuditoriaConsultaService, AuditoriaAlertasService, AuditoriaIntegridadService],
  exports: [AuditoriaService, AuditoriaAlertasService],
})
export class AuditoriaModule {}
