import { Module } from '@nestjs/common';
import { CombatService } from './combat.service';
import { CombatGateway } from './combat.gateway';
import { CombatController } from './combat.controller';
import { PrismaService } from '../prisma.service';
import { ContentModule } from '../content/content.module';
import { CharactersModule } from '../characters/characters.module';

@Module({
  imports: [ContentModule, CharactersModule],
  providers: [CombatService, CombatGateway, PrismaService],
  controllers: [CombatController],
  exports: [CombatService],
})
export class CombatModule {}
