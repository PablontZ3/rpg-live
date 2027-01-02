import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CharactersService } from './characters.service';
import { CharacterPreviewDto, CreateCharacterDto, UpdateCharacterDto } from './dto/create-character.dto';
import { UpdateStatsDto } from './dto/update-stats.dto';
import { GrantItemDto, AdjustHpDto, EquipItemDto, AdjustResourceDto, AdjustXpDto } from './dto/grant-item.dto';
import { AllocateStatDto } from './dto/allocate-stat.dto';
import { ChooseSkillDto } from './dto/choose-skill.dto';
import { LearnProficiencyDto } from './dto/learn-proficiency.dto';
import { DmGuard } from '../auth/dm.guard';
import { AccessService } from '../access/access.service';
import { GameLockService } from '../realtime/game-lock.service';

@UseGuards(AuthGuard('jwt'))
@Controller('characters')
export class CharactersController {
  constructor(
    private readonly characters: CharactersService,
    private readonly access: AccessService,
    private readonly lock: GameLockService,
    private readonly events: EventEmitter2,
  ) {}

  /** Lo que el máster cambia a un personaje. Se comprueba ya en la cola: la campaña puede estar terminándose */
  private asMaster<T>(req: any, id: string, action: () => Promise<T>): Promise<T> {
    return this.lock.characters([id], async () => {
      await this.access.assertCharacterMaster(id, req.user.sub);
      return action();
    });
  }

  /** Lo que el jugador cambia en su ficha y ven los demás, como su aspecto o su vida máxima: se les avisa */
  private changingSheet<T>(id: string, action: () => Promise<T>): Promise<T> {
    return this.lock.characters([id], async () => {
      const result = await action();
      for (const { code } of await this.access.campaignsOfCharacter(id)) this.events.emit('lobby.campaignChanged', { campaignCode: code });
      return result;
    });
  }

  @Post()
  create(@Req() req, @Body() dto: CreateCharacterDto) {
    return this.characters.create(req.user.sub, dto);
  }

  // Pantalla de stand-by: "ver personajes creados"
  @Get('mine')
  findMine(@Req() req) {
    return this.characters.findMine(req.user.sub);
  }

  // Pantalla de stand-by: "ver estadísticas globales"
  @Get('mine/stats')
  globalStats(@Req() req) {
    return this.characters.globalStats(req.user.sub);
  }

  // Con qué empezaría un personaje, para enseñarlo antes de crearlo
  @Get('preview')
  preview(@Query() dto: CharacterPreviewDto) {
    return this.characters.startingState(dto);
  }

  @Get(':id')
  async findOne(@Req() req, @Param('id') id: string) {
    await this.access.assertCanViewCharacter(id, req.user.sub);
    return this.characters.findById(id);
  }

  @Get(':id/history')
  async history(@Req() req, @Param('id') id: string) {
    await this.access.assertCharacterOwner(id, req.user.sub);
    return this.characters.campaignHistory(id);
  }

  // Base + bonificador de equipo + resultado final, para la ficha de personaje
  @Get(':id/full-stats')
  async fullStats(@Req() req, @Param('id') id: string) {
    await this.access.assertCanViewCharacter(id, req.user.sub);
    return this.characters.getFullStats(id);
  }

  // "Editar personaje" (solo el dueño)
  @Patch(':id')
  update(@Req() req, @Param('id') id: string, @Body() dto: UpdateCharacterDto) {
    return this.changingSheet(id, () => this.characters.update(id, req.user.sub, dto));
  }

  // "Eliminar personaje" (solo el dueño)
  @Delete(':id')
  remove(@Req() req, @Param('id') id: string) {
    return this.lock.characters([id], () => this.characters.remove(id, req.user.sub));
  }

  // "El Máster" es siempre el de una campaña en la que juega el personaje.
  // Solo el Máster puede editar estadísticas directamente
  @UseGuards(DmGuard)
  @Patch(':id/stats')
  async updateStats(@Req() req, @Param('id') id: string, @Body() dto: UpdateStatsDto) {
    return this.asMaster(req, id, () => this.characters.updateStats(id, dto));
  }

  // Solo el Máster: dar un objeto (del catálogo o improvisado) a un personaje
  @UseGuards(DmGuard)
  @Post(':id/inventory')
  async grantItem(@Req() req, @Param('id') id: string, @Body() dto: GrantItemDto) {
    return this.asMaster(req, id, () => this.characters.grantItem(id, dto));
  }

  // Solo el Máster: subir/bajar vida sin estar en combate (daño/curación narrativa)
  @UseGuards(DmGuard)
  @Patch(':id/hp')
  async adjustHp(@Req() req, @Param('id') id: string, @Body() dto: AdjustHpDto) {
    return this.asMaster(req, id, async () => {
      const { character, applied } = await this.characters.dmAdjustHp(id, dto.delta);
      await this.events.emitAsync('character.hpAdjusted', { character, delta: applied }); // puede acabar un combate
      return character;
    });
  }

  // Solo el Máster: devolver/quitar recurso (maná, furia...), ej. tras un descanso
  @UseGuards(DmGuard)
  @Patch(':id/mp')
  async adjustMp(@Req() req, @Param('id') id: string, @Body() dto: AdjustResourceDto) {
    return this.asMaster(req, id, () => this.characters.dmAdjustMp(id, dto.delta));
  }

  // Solo el Máster: dar/quitar oro (recompensa narrativa)
  @UseGuards(DmGuard)
  @Patch(':id/gold')
  async adjustGold(@Req() req, @Param('id') id: string, @Body() dto: AdjustResourceDto) {
    return this.asMaster(req, id, () => this.characters.dmAdjustGold(id, dto.delta));
  }

  // Solo el Máster: dar/quitar experiencia (recompensa narrativa o de combate)
  @UseGuards(DmGuard)
  @Patch(':id/xp')
  async adjustXp(@Req() req, @Param('id') id: string, @Body() dto: AdjustXpDto) {
    return this.asMaster(req, id, () => this.characters.dmAdjustXp(id, dto.delta));
  }

  // El propio jugador (o el máster) equipa/desequipa un objeto de su inventario
  @Patch(':id/inventory/:inventoryItemId/equip')
  async equipItem(@Req() req, @Param('id') id: string, @Param('inventoryItemId') inventoryItemId: string, @Body() dto: EquipItemDto) {
    await this.access.assertCharacterOwnerOrMaster(id, req.user.sub);
    return this.changingSheet(id, () => this.characters.equipItem(id, inventoryItemId, dto.slot ?? null));
  }

  // El propio jugador reparte un punto de atributo pendiente de subir de nivel
  @Post(':id/allocate-stat')
  async allocateStat(@Req() req, @Param('id') id: string, @Body() dto: AllocateStatDto) {
    await this.access.assertCharacterOwnerOrMaster(id, req.user.sub);
    return this.changingSheet(id, () => this.characters.allocateStatPoint(id, dto.stat, dto.amount));
  }

  // El propio jugador recupera todos sus puntos para repartirlos otra vez
  @Post(':id/reset-points')
  async resetPoints(@Req() req, @Param('id') id: string) {
    await this.access.assertCharacterOwner(id, req.user.sub);
    return this.changingSheet(id, () => this.characters.resetPoints(id));
  }

  // Tramos del árbol de habilidades disponibles según el nivel actual
  @Get(':id/skill-choices')
  async skillChoices(@Req() req, @Param('id') id: string) {
    await this.access.assertCanViewCharacter(id, req.user.sub);
    return this.characters.getAvailableSkillChoices(id);
  }

  // Qué se eligió con los puntos de cada nivel
  @Get(':id/points')
  async pointHistory(@Req() req, @Param('id') id: string) {
    await this.access.assertCanViewCharacter(id, req.user.sub);
    return this.characters.getPointHistory(id);
  }

  @Post(':id/proficiencies')
  async learnProficiency(@Req() req, @Param('id') id: string, @Body() dto: LearnProficiencyDto) {
    await this.access.assertCharacterOwner(id, req.user.sub);
    return this.lock.characters([id], () => this.characters.learnProficiency(id, dto.proficiencyId));
  }

  // El propio jugador elige una de las dos habilidades ofrecidas en un tramo
  @Post(':id/choose-skill')
  async chooseSkill(@Req() req, @Param('id') id: string, @Body() dto: ChooseSkillDto) {
    await this.access.assertCharacterOwnerOrMaster(id, req.user.sub);
    return this.lock.characters([id], () => this.characters.chooseSkill(id, dto.tier, dto.skillId, dto.fromRank));
  }
}
