import { Module } from '@nestjs/common';
import { CharactersModule } from '../characters/characters.module';
import { ContentModule } from '../content/content.module';
import { EconomyController } from './economy.controller';
import { EconomyService } from './economy.service';
import { LootService } from './loot.service';

@Module({
  imports: [ContentModule, CharactersModule],
  providers: [EconomyService, LootService],
  controllers: [EconomyController],
})
export class EconomyModule {}
