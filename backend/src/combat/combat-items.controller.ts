import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CharactersService } from '../characters/characters.service';
import { CombatItemsService } from './combat-items.service';
import { UseItemDto } from './dto/use-item.dto';

// Vive en combat/ y no en characters/ porque un objeto puede dañar enemigos o
// acabar el combate, y CharactersModule no puede depender de CombatModule.
@UseGuards(AuthGuard('jwt'))
@Controller('characters')
export class CombatItemsController {
  constructor(
    private readonly characters: CharactersService,
    private readonly items: CombatItemsService,
  ) {}

  // El propio jugador (o el máster) usa un objeto consumible de su inventario
  @Post(':id/inventory/:inventoryItemId/use')
  async useItem(@Req() req, @Param('id') id: string, @Param('inventoryItemId') inventoryItemId: string, @Body() dto: UseItemDto) {
    await this.characters.assertOwnership(id, req.user.sub, req.user.role);
    return this.items.useItem(id, inventoryItemId, dto.targetId);
  }
}
