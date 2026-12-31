import { Module } from '@nestjs/common';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { CharactersModule } from '../characters/characters.module';
import { ContentModule } from '../content/content.module';
import { WorldModule } from '../world/world.module';
import { EconomyController } from './economy.controller';
import { EconomyService } from './economy.service';
import { LootService } from './loot.service';

@Module({
  imports: [ContentModule, CharactersModule, CampaignsModule, WorldModule],
  providers: [EconomyService, LootService],
  controllers: [EconomyController],
})
export class EconomyModule {}
