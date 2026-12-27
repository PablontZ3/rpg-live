import { Module } from '@nestjs/common';
import { DiceService } from './dice.service';
import { DiceGateway } from './dice.gateway';
import { DiceController } from './dice.controller';

@Module({
  controllers: [DiceController],
  providers: [DiceService, DiceGateway],
  exports: [DiceService],
})
export class DiceModule {}
