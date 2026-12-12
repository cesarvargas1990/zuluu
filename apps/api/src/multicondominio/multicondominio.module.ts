import { Module } from '@nestjs/common';
import { MulticondominioController } from './multicondominio.controller';
import { MulticondominioService } from './multicondominio.service';

@Module({
  controllers: [MulticondominioController],
  providers: [MulticondominioService],
  exports: [MulticondominioService],
})
export class MulticondominioModule {}
