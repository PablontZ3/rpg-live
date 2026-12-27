import { Module } from '@nestjs/common';
import { CombatService } from './combat.service';
import { CombatGateway } from './combat.gateway';
import { CombatController } from './combat.controller';
import { ContentModule } from '../content/content.module';
import { CharactersModule } from '../characters/characters.module';
import { CombatMovementService } from './combat-movement.service';
import { StatusEffectsService } from './status-effects.service';
import { CombatLifecycleService } from './combat-lifecycle.service';
import { CombatAttackService } from './combat-attack.service';
import { EnemyAiService } from './enemy-ai.service';
import { CombatItemsService } from './combat-items.service';
import { CombatItemsController } from './combat-items.controller';
import { CombatObjectivesService } from './combat-objectives.service';
import { FieldHealingService } from './field-healing.service';
import { CombatLogService } from './combat-log.service';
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
    CombatItemsService,
    CombatObjectivesService,
    FieldHealingService,
    CombatLogService,
    CombatService,
    CombatGateway,
  ],
  controllers: [CombatController, CombatItemsController],
  exports: [CombatService],
})
export class CombatModule {}
