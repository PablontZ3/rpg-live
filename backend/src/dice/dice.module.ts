import { Module } from '@nestjs/common';
import { DiceService } from './dice.service';
import { DiceGateway } from './dice.gateway';
import { CheckService } from './check.service';
import { CharactersModule } from '../characters/characters.module';
import { ContentModule } from '../content/content.module';
import { DiceController } from './dice.controller';

@Module({
  imports: [CharactersModule, ContentModule],
  controllers: [DiceController],
  providers: [DiceService, CheckService, DiceGateway],
  exports: [DiceService],
})
export class DiceModule {}
