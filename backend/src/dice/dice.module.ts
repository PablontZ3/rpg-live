import { Module } from '@nestjs/common';
import { DiceService } from './dice.service';
import { DiceGateway } from './dice.gateway';
import { DiceController } from './dice.controller';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [DiceController],
  providers: [DiceService, DiceGateway, PrismaService],
  exports: [DiceService],
})
export class DiceModule {}
