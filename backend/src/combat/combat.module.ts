import { Module } from '@nestjs/common';
import { CombatService } from './combat.service';
import { CombatGateway } from './combat.gateway';
import { CombatController } from './combat.controller';
import { PrismaService } from '../prisma.service';
import { ContentModule } from '../content/content.module';
import { CharactersModule } from '../characters/characters.module';
import { CombatMovementService } from './combat-movement.service';
import { StatusEffectsService } from './status-effects.service';
import { CombatLifecycleService } from './combat-lifecycle.service';
import { CombatAttackService } from './combat-attack.service';
import { EnemyAiService } from './enemy-ai.service';
import { CombatTurnService } from './combat-turn.service';

@Module({
  imports: [ContentModule, CharactersModule],
  providers: [
    CombatMovementService,
    StatusEffectsService,
    CombatLifecycleService,
    CombatAttackService,
    EnemyAiService,
    CombatTurnService,
    CombatService,
    CombatGateway,
    PrismaService,
  ],
  controllers: [CombatController],
  exports: [CombatService],
})
export class CombatModule {}
