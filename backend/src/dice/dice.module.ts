import { Module } from '@nestjs/common';
import { DiceService } from './dice.service';
import { DiceGateway } from './dice.gateway';

@Module({
  providers: [DiceService, DiceGateway],
  exports: [DiceService],
})
export class DiceModule {}
