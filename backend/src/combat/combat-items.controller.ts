import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AccessService } from '../access/access.service';
import { GameLockService } from '../realtime/game-lock.service';
import { CombatItemsService } from './combat-items.service';
import { FieldHealingService } from './field-healing.service';
import { UseHealingDto } from './dto/use-healing.dto';
import { UseItemDto } from './dto/use-item.dto';

// Vive en combat/ y no en characters/ porque un objeto puede dañar enemigos o
// acabar el combate, y CharactersModule no puede depender de CombatModule.
@UseGuards(AuthGuard('jwt'))
@Controller('characters')
export class CombatItemsController {
  constructor(
    private readonly access: AccessService,
    private readonly items: CombatItemsService,
    private readonly healing: FieldHealingService,
    private readonly lock: GameLockService,
  ) {}

  // El propio jugador (o el máster) usa un objeto consumible de su inventario
  @Post(':id/inventory/:inventoryItemId/use')
  async useItem(@Req() req, @Param('id') id: string, @Param('inventoryItemId') inventoryItemId: string, @Body() dto: UseItemDto) {
    await this.access.assertCharacterOwnerOrMaster(id, req.user.sub);
    // Puede afectar a un compañero (reanimarlo), que quizá juegue también en otra campaña
    return this.lock.characters([id, ...(dto.targetId ? [dto.targetId] : [])], () => this.items.useItem(id, inventoryItemId, dto.targetId));
  }

  // El propio jugador cura o reanima con una habilidad, fuera de combate
  @Post(':id/skills/:skillId/use')
  async useSkill(@Req() req, @Param('id') id: string, @Param('skillId') skillId: string, @Body() dto: UseHealingDto) {
    await this.access.assertCharacterOwner(id, req.user.sub);
    const companions = await this.healing.companions(dto.campaignId, id);
    return this.lock.characters(companions, () => this.healing.use(dto.campaignId, id, skillId, dto.targetId), dto.campaignId);
  }
}
