import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { CharactersService, MAX_TOTAL } from '../characters/characters.service';
import { resolveItemDefinition } from '../characters/equipment.util';
import { addItem, lockCharacters, takeFromStack } from '../characters/inventory.util';
import { ContentService } from '../content/content.service';
import { PrismaService } from '../prisma.service';
import { PlacesService } from '../campaigns/places.service';
import { Site } from '../world/sites.rules';
import { WorldPlace } from '../world/world.rules';
import { WorldService, readPosition } from '../world/world.service';
import { Audience, isInAudience, isSplit } from '../campaigns/scenes';
import { CatalogItem, Market, RecipeDefinition, ShopDefinition, ShopSpot, sellPrice, shopStock } from './economy.rules';

type Tx = Prisma.TransactionClient;
type Whereabouts = ShopSpot & { place: WorldPlace | null };

const withQuantity = (name: string, quantity: number) => (quantity > 1 ? `${name} ×${quantity}` : name);

/**
 * Tienda, intercambio y fabricación. Cada operación es una transacción que
 * bloquea a los personajes implicados (ver inventory.util.ts): o se hace entera
 * o no cambia nada, y el oro y los objetos se comprueban siempre aquí.
 */
@Injectable()
export class EconomyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
    private readonly access: AccessService,
    private readonly eventEmitter: EventEmitter2,
    private readonly places: PlacesService,
    private readonly worlds: WorldService,
  ) {}

  /** Las del lugar en el que están y, detrás, las demás: la historia puede poner una en cualquier parte */
  async shops(campaignId: string) {
    const at = await this.whereabouts(campaignId);
    const here = this.countersIn(at?.place?.id);
    const known = new Set(here.map((site) => site.shop));
    return {
      place: at?.place?.name ?? null,
      market: at?.market?.description ?? null,
      here: here.map((site) => this.view(this.counter(site.id, at))),
      others: this.content.findAll('shops').filter((shop) => !known.has(shop.id)).map((shop) => this.view(this.counter(shop.id, at))),
    };
  }

  async openShop(campaignId: string) {
    const { openShopId } = await this.prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { openShopId: true } });
    return openShopId ? this.view(this.counter(openShopId, await this.whereabouts(campaignId))) : null;
  }

  /** `shopId` es una tienda de shops.json o un sitio de sites.json. Si la ciudad ya tiene una tienda de esas, es la suya */
  async setShop(campaignId: string, shopId: string | null, audience?: Audience) {
    const isKnown = !shopId || this.content.findAll('shops').some((s) => s.id === shopId) || this.site(shopId)?.shop;
    if (!isKnown) throw new BadRequestException('Esa tienda no existe.');
    const own = shopId && this.countersIn((await this.whereabouts(campaignId))?.place?.id).find((site) => site.shop === shopId);
    const openShopId = own ? own.id : shopId;
    const members = openShopId ? await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { userId: true, scene: true } }) : [];
    const shopAudience = !isSplit(members) || audience === 'all' ? null : audience ?? 'main';
    const { code } = await this.prisma.campaign.update({ where: { id: campaignId }, data: { openShopId, shopAudience }, select: { code: true } });
    this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: code });
    return { openShopId, shopAudience };
  }

  async buy(campaignId: string, userId: string, itemId: string, quantity = 1) {
    const { characterId, shopId } = await this.customer(campaignId, userId);
    const item = this.counter(shopId, await this.whereabouts(campaignId)).stock.find((i) => i.id === itemId);
    if (!item) throw new BadRequestException('Esta tienda no vende ese objeto.');

    const cost = item.price! * quantity;
    const gold = await this.prisma.$transaction(async (tx) => {
      await lockCharacters(tx, characterId);
      const left = await this.pay(tx, characterId, cost);
      await addItem(tx, characterId, { itemId, definition: null }, quantity, !!item.equipable);
      return left;
    });
    this.goldChanged(characterId, gold, -cost);
    return { message: `Has comprado ${withQuantity(item.name, quantity)} por ${cost} de oro.` };
  }

  async sell(campaignId: string, userId: string, inventoryItemId: string, quantity = 1) {
    const { characterId } = await this.customer(campaignId, userId);
    const { definition } = await this.unequippedItem(characterId, inventoryItemId, 'vender');
    const unitPrice = sellPrice(definition);
    if (!unitPrice) throw new BadRequestException(`Nadie compra "${definition.name}".`);

    const income = unitPrice * quantity;
    const { gold } = await this.prisma.$transaction(async (tx) => {
      await lockCharacters(tx, characterId);
      await takeFromStack(tx, inventoryItemId, quantity);
      return tx.character.update({ where: { id: characterId }, data: { gold: { increment: income } }, select: { gold: true } });
    });
    this.goldChanged(characterId, gold, income);
    return { message: `Has vendido ${withQuantity(definition.name, quantity)} por ${income} de oro.` };
  }

  async give(campaignId: string, userId: string, inventoryItemId: string, toCharacterId: string, quantity = 1) {
    const { characterId } = await this.player(campaignId, userId);
    const recipient = await this.recipient(campaignId, characterId, toCharacterId);

    const { item, definition, owner } = await this.unequippedItem(characterId, inventoryItemId, 'dar');
    await this.prisma.$transaction(async (tx) => {
      await lockCharacters(tx, characterId, toCharacterId);
      await takeFromStack(tx, inventoryItemId, quantity);
      await addItem(tx, toCharacterId, item, quantity, !!definition.equipable);
    });

    this.inventoryChanged(characterId);
    this.eventEmitter.emit('character.itemGranted', {
      characterId: toCharacterId,
      itemId: item.itemId,
      itemName: definition.name,
      quantity,
      from: owner.name,
    });
    return { message: `Le has dado ${withQuantity(definition.name, quantity)} a ${recipient}.` };
  }

  async giveGold(campaignId: string, userId: string, toCharacterId: string, amount: number) {
    const { characterId } = await this.player(campaignId, userId);
    const recipient = await this.recipient(campaignId, characterId, toCharacterId);
    const { left, total } = await this.prisma.$transaction(async (tx) => {
      await lockCharacters(tx, characterId, toCharacterId);
      const { gold } = await tx.character.findUniqueOrThrow({ where: { id: characterId }, select: { gold: true } });
      if (gold < amount) throw new BadRequestException(`No tienes tanto oro: te quedan ${gold}.`);
      const { gold: before } = await tx.character.findUniqueOrThrow({ where: { id: toCharacterId }, select: { gold: true } });
      if (before + amount > MAX_TOTAL) throw new BadRequestException(`${recipient} no puede llevar más oro.`);
      await tx.character.update({ where: { id: characterId }, data: { gold: { decrement: amount } } });
      await tx.character.update({ where: { id: toCharacterId }, data: { gold: { increment: amount } } });
      return { left: gold - amount, total: before + amount };
    });
    this.goldChanged(characterId, left, -amount);
    this.goldChanged(toCharacterId, total, amount);
    return { message: `Le has dado ${amount} de oro a ${recipient}.` };
  }

  async craft(campaignId: string, userId: string, recipeId: string) {
    const { characterId } = await this.player(campaignId, userId);
    const recipe: RecipeDefinition = this.content.findById('recipes', recipeId);
    const product = this.content.findById('items', recipe.itemId);
    const quantity = recipe.quantity ?? 1;
    const cost = recipe.gold ?? 0;

    const gold = await this.prisma.$transaction(async (tx) => {
      await lockCharacters(tx, characterId);
      const left = await this.pay(tx, characterId, cost);
      for (const ingredient of recipe.ingredients) await this.consume(tx, characterId, ingredient.itemId, ingredient.quantity ?? 1);
      await addItem(tx, characterId, { itemId: recipe.itemId, definition: null }, quantity, !!product.equipable);
      return left;
    });
    if (cost > 0) this.goldChanged(characterId, gold, -cost);
    else this.inventoryChanged(characterId);
    return { message: `Has fabricado ${withQuantity(product.name, quantity)}.` };
  }

  async discard(characterId: string, inventoryItemId: string, quantity = 1) {
    await this.access.assertNotInCombat(characterId, 'En combate no se pueden tirar objetos.');
    const { definition } = await this.ownItem(characterId, inventoryItemId);
    await this.prisma.$transaction(async (tx) => {
      await lockCharacters(tx, characterId);
      await takeFromStack(tx, inventoryItemId, quantity, { characterId });
    });
    await this.characters.clampVitals(characterId); // podía llevarlo puesto
    this.inventoryChanged(characterId);
    return { message: `${withQuantity(definition.name, quantity)}: fuera del inventario.` };
  }

  // --- Comprobaciones ----------------------------------------------------------

  /** El personaje con el que el usuario juega en esta campaña, si ahora puede comerciar o fabricar */
  private async player(campaignId: string, userId: string) {
    const member = await this.prisma.campaignMember.findUnique({
      where: { campaignId_userId: { campaignId, userId } },
      select: { kicked: true, characterId: true, campaign: { select: { status: true, openShopId: true, shopAudience: true } } },
    });
    if (!member || member.kicked || !member.characterId) throw new ForbiddenException('No juegas con ningún personaje en esta campaña.');

    const { status, openShopId, shopAudience } = member.campaign;
    const elsewhere = status === 'COMBAT' && (await this.access.isFightElsewhere(campaignId, member.characterId));
    if (status === 'COMBAT' && !elsewhere) throw new BadRequestException('Espera a que acabe el combate.');
    if (status !== 'EXPLORATION' && !elsewhere) throw new BadRequestException('La partida no está en marcha.');
    await this.access.assertNotInCombat(member.characterId, 'Tu personaje está en combate en otra partida.');
    return { characterId: member.characterId, openShopId, shopAudience };
  }

  /** El nombre del compañero al que se le da algo, si ahora puede recibirlo */
  private async recipient(campaignId: string, characterId: string, toCharacterId: string): Promise<string> {
    if (toCharacterId === characterId) throw new BadRequestException('Eso ya es tuyo.');
    const found = await this.prisma.campaignMember.findFirst({
      where: { campaignId, characterId: toCharacterId, kicked: false },
      select: { character: { select: { name: true } } },
    });
    if (!found?.character) throw new NotFoundException('Ese personaje no está en la partida.');
    if (!(await this.access.isTogether(campaignId, characterId, toCharacterId))) throw new BadRequestException('Ese compañero no está contigo.');
    await this.access.assertNotInCombat(toCharacterId, 'Está en combate: espera a que acabe.');
    return found.character.name;
  }

  private async customer(campaignId: string, userId: string) {
    const { characterId, openShopId, shopAudience } = await this.player(campaignId, userId);
    if (!openShopId) throw new BadRequestException('No hay ninguna tienda abierta.');
    if (shopAudience) {
      const members = await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false }, select: { userId: true, scene: true } });
      if (!isInAudience(members, userId, shopAudience)) throw new BadRequestException('La tienda está en la otra escena.');
    }
    return { characterId, shopId: openShopId };
  }

  // --- Qué tienda es y qué vende ahí ---------------------------------------------

  /** Dónde está el grupo, o null si el máster no lo ha colocado en el mapa */
  private async whereabouts(campaignId: string): Promise<Whereabouts | null> {
    const at = readPosition(await this.prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { worldX: true, worldY: true, worldZ: true } }));
    if (!at) return null;
    const world = await this.places.worldOf(campaignId);
    const place = world.placeAt(at);
    return { place, seed: place?.id ?? `${at.x},${at.y}`, market: this.market(place?.territory ?? world.territoryAt(at)?.id) };
  }

  /** Una tienda suelta vende según dónde está el grupo; la de una ciudad, siempre lo de esa ciudad */
  private counter(shopId: string, at: Whereabouts | null) {
    const site = this.site(shopId);
    const shop: ShopDefinition = this.content.findById('shops', site?.shop ?? shopId);
    const home = site && this.worlds.world.data.places.find((p) => p.id === site.place);
    const spot: ShopSpot | undefined = home ? { seed: home.id, market: this.market(home.territory) } : at ?? undefined;
    return {
      id: shopId,
      name: site?.name ?? shop.name,
      description: site?.text ?? shop.description,
      kind: site ? shop.name : null,
      stock: shopStock(shop, this.content.findAll('items') as CatalogItem[], spot),
    };
  }

  private view({ stock, ...shop }: ReturnType<EconomyService['counter']>) {
    return { ...shop, prices: Object.fromEntries(stock.map((item) => [item.id, item.price!])), localIds: stock.filter((item) => item.isLocal).map((item) => item.id) };
  }

  private site(id: string): Site | undefined {
    return (this.content.findAll('sites') as Site[]).find((site) => site.id === id);
  }

  private countersIn(placeId: string | undefined): Site[] {
    return placeId ? (this.content.findAll('sites') as Site[]).filter((site) => site.place === placeId && site.shop) : [];
  }

  private market(territory: string | undefined): Market | undefined {
    return (this.content.findAll('markets') as Market[]).find((market) => market.id === territory);
  }

  private async ownItem(characterId: string, inventoryItemId: string) {
    const owner = await this.characters.findById(characterId);
    const item = owner.inventory.find((i) => i.id === inventoryItemId);
    if (!item) throw new NotFoundException('Objeto no encontrado en el inventario de este personaje.');
    return { owner, item, definition: resolveItemDefinition(item, this.content) };
  }

  private async unequippedItem(characterId: string, inventoryItemId: string, action: string) {
    const own = await this.ownItem(characterId, inventoryItemId);
    if (own.item.equippedSlot) throw new BadRequestException(`Quítate "${own.definition.name}" antes de poderlo ${action}.`);
    return own;
  }

  // --- Dentro de una transacción, con el personaje ya bloqueado ---------------------

  /** Cobra y devuelve el oro que queda */
  private async pay(tx: Tx, characterId: string, cost: number): Promise<number> {
    const { gold } = await tx.character.findUniqueOrThrow({ where: { id: characterId }, select: { gold: true } });
    if (gold < cost) throw new BadRequestException(`No tienes suficiente oro: cuesta ${cost} y tienes ${gold}.`);
    if (cost > 0) await tx.character.update({ where: { id: characterId }, data: { gold: { decrement: cost } } });
    return gold - cost;
  }

  /** Gasta un ingrediente de todos los montones que haga falta, sin tocar lo equipado */
  private async consume(tx: Tx, characterId: string, itemId: string, quantity: number) {
    const stacks = await tx.inventoryItem.findMany({ where: { characterId, itemId, equippedSlot: null } });
    let missing = quantity;
    for (const stack of stacks) {
      if (missing === 0) break;
      const taken = Math.min(missing, stack.quantity);
      await takeFromStack(tx, stack.id, taken);
      missing -= taken;
    }
    if (missing > 0) throw new BadRequestException(`Te falta ${withQuantity(this.content.findById('items', itemId).name, missing)}.`);
  }

  // --- Avisos a las pantallas -----------------------------------------------------

  private goldChanged(characterId: string, value: number, delta: number) {
    this.eventEmitter.emit('character.resourceUpdated', { characterId, type: 'gold', value, delta });
  }

  private inventoryChanged(characterId: string) {
    this.eventEmitter.emit('character.resourceUpdated', { characterId, type: 'inventory' });
  }
}
