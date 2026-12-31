import { Body, Controller, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AccessService } from '../access/access.service';
import { GameLockService } from '../realtime/game-lock.service';
import { DmGuard } from '../auth/dm.guard';
import { BuyItemDto, CraftDto, DiscardItemDto, DistributeLootDto, GiveGoldDto, GiveItemDto, SellItemDto, SetShopDto } from './economy.dto';
import { EconomyService } from './economy.service';
import { LootService } from './loot.service';

// Quien compra, vende, da o fabrica es siempre el personaje con el que el
// usuario juega en esa campaña: no se acepta un characterId del cliente.
@Controller()
export class EconomyController {
  constructor(
    private readonly economy: EconomyService,
    private readonly loot: LootService,
    private readonly access: AccessService,
    private readonly lock: GameLockService,
  ) {}

  /** Las tiendas que el máster puede abrir donde está el grupo, con lo que vende allí cada una */
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Get('campaigns/:id/shops')
  async shops(@Req() req, @Param('id') id: string) {
    await this.access.assertMaster({ id }, req.user.sub);
    return this.economy.shops(id);
  }

  /** La que está abierta, o null */
  @UseGuards(AuthGuard('jwt'))
  @Get('campaigns/:id/shop')
  async openShop(@Req() req, @Param('id') id: string) {
    await this.access.assertMember({ id }, req.user.sub);
    return { shop: await this.economy.openShop(id) };
  }

  // El máster abre una tienda para el grupo, o la cierra con `shopId: null`
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Put('campaigns/:id/shop')
  async setShop(@Req() req, @Param('id') id: string, @Body() dto: SetShopDto) {
    await this.access.assertMaster({ id }, req.user.sub);
    return this.lock.campaign(id, async () => {
      await this.access.assertNotFinished(id);
      return this.economy.setShop(id, dto.shopId ?? null, dto.audience);
    });
  }

  /** Botín de las victorias que el máster aún no ha repartido */
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Get('campaigns/:id/loot')
  async pendingLoot(@Req() req, @Param('id') id: string) {
    await this.access.assertMaster({ id }, req.user.sub);
    return this.loot.pending(id);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post('campaigns/:id/loot/:combatId')
  async distributeLoot(@Req() req, @Param('id') id: string, @Param('combatId') combatId: string, @Body() dto: DistributeLootDto) {
    await this.access.assertMaster({ id }, req.user.sub);
    return this.lock.campaign(id, async () => {
      await this.access.assertNotFinished(id);
      return this.loot.distribute(id, combatId, dto.shares);
    });
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('campaigns/:id/shop/buy')
  buy(@Req() req, @Param('id') id: string, @Body() dto: BuyItemDto) {
    return this.lock.campaign(id, () => this.economy.buy(id, req.user.sub, dto.itemId, dto.quantity));
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('campaigns/:id/shop/sell')
  sell(@Req() req, @Param('id') id: string, @Body() dto: SellItemDto) {
    return this.lock.campaign(id, () => this.economy.sell(id, req.user.sub, dto.inventoryItemId, dto.quantity));
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('campaigns/:id/give')
  give(@Req() req, @Param('id') id: string, @Body() dto: GiveItemDto) {
    return this.lock.campaign(id, () => this.economy.give(id, req.user.sub, dto.inventoryItemId, dto.toCharacterId, dto.quantity));
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('campaigns/:id/give-gold')
  giveGold(@Req() req, @Param('id') id: string, @Body() dto: GiveGoldDto) {
    return this.lock.campaign(id, () => this.economy.giveGold(id, req.user.sub, dto.toCharacterId, dto.amount));
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('campaigns/:id/craft')
  craft(@Req() req, @Param('id') id: string, @Body() dto: CraftDto) {
    return this.lock.campaign(id, () => this.economy.craft(id, req.user.sub, dto.recipeId));
  }

  // Tirar un objeto: el dueño, o el máster para quitárselo
  @UseGuards(AuthGuard('jwt'))
  @Post('characters/:id/inventory/:inventoryItemId/discard')
  async discard(@Req() req, @Param('id') id: string, @Param('inventoryItemId') inventoryItemId: string, @Body() dto: DiscardItemDto) {
    await this.access.assertCharacterOwnerOrMaster(id, req.user.sub);
    return this.lock.characters([id], () => this.economy.discard(id, inventoryItemId, dto.quantity));
  }
}
