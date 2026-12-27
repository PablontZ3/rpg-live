import { Module } from '@nestjs/common';
import { CharactersModule } from '../characters/characters.module';
import { ContentModule } from '../content/content.module';
import { EconomyController } from './economy.controller';
import { EconomyService } from './economy.service';

@Module({
  imports: [ContentModule, CharactersModule],
  providers: [EconomyService],
  controllers: [EconomyController],
})
export class EconomyModule {}
