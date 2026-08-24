import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CharactersService } from './characters.service';
import { CreateCharacterDto, UpdateCharacterDto } from './dto/create-character.dto';
import { UpdateStatsDto } from './dto/update-stats.dto';
import { GrantItemDto, AdjustHpDto, EquipItemDto, AdjustResourceDto } from './dto/grant-item.dto';
import { AllocateStatDto } from './dto/allocate-stat.dto';
import { ChooseSkillDto } from './dto/choose-skill.dto';
import { DmGuard } from '../auth/dm.guard';

@UseGuards(AuthGuard('jwt'))
@Controller('characters')
export class CharactersController {
  constructor(private readonly characters: CharactersService) {}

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

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.characters.findById(id);
  }

  @Get(':id/history')
  history(@Param('id') id: string) {
    return this.characters.campaignHistory(id);
  }

  // Base + bonificador de equipo + resultado final, para la ficha de personaje
  @Get(':id/full-stats')
  fullStats(@Param('id') id: string) {
    return this.characters.getFullStats(id);
  }

  // "Editar personaje" (solo el dueño)
  @Patch(':id')
  update(@Req() req, @Param('id') id: string, @Body() dto: UpdateCharacterDto) {
    return this.characters.update(id, req.user.sub, dto);
  }

  // "Eliminar personaje" (solo el dueño)
  @Delete(':id')
  remove(@Req() req, @Param('id') id: string) {
    return this.characters.remove(id, req.user.sub);
  }

  // Solo el Máster puede editar estadísticas de cualquier personaje directamente
  @UseGuards(DmGuard)
  @Patch(':id/stats')
  updateStats(@Param('id') id: string, @Body() dto: UpdateStatsDto) {
    return this.characters.updateStats(id, dto);
  }

  // Solo el Máster: dar un objeto (del catálogo o improvisado) a un personaje
  @UseGuards(DmGuard)
  @Post(':id/inventory')
  grantItem(@Param('id') id: string, @Body() dto: GrantItemDto) {
    return this.characters.grantItem(id, dto);
  }

  // Solo el Máster: subir/bajar vida sin estar en combate (daño/curación narrativa)
  @UseGuards(DmGuard)
  @Patch(':id/hp')
  adjustHp(@Param('id') id: string, @Body() dto: AdjustHpDto) {
    return this.characters.dmAdjustHp(id, dto.delta);
  }

  // Solo el Máster: dar/quitar oro (recompensa narrativa)
  @UseGuards(DmGuard)
  @Patch(':id/gold')
  adjustGold(@Param('id') id: string, @Body() dto: AdjustResourceDto) {
    return this.characters.dmAdjustGold(id, dto.delta);
  }

  // Solo el Máster: dar/quitar experiencia (recompensa narrativa o de combate)
  @UseGuards(DmGuard)
  @Patch(':id/xp')
  adjustXp(@Param('id') id: string, @Body() dto: AdjustResourceDto) {
    return this.characters.dmAdjustXp(id, dto.delta);
  }

  // El propio jugador (o el máster) equipa/desequipa un objeto de su inventario
  @Patch(':id/inventory/:inventoryItemId/equip')
  async equipItem(@Req() req, @Param('id') id: string, @Param('inventoryItemId') inventoryItemId: string, @Body() dto: EquipItemDto) {
    await this.characters.assertOwnership(id, req.user.sub, req.user.role);
    return this.characters.equipItem(id, inventoryItemId, dto.slot ?? null);
  }

  // El propio jugador (o el máster) usa un objeto consumible de su inventario
  @Post(':id/inventory/:inventoryItemId/use')
  async useItem(
    @Req() req,
    @Param('id') id: string,
    @Param('inventoryItemId') inventoryItemId: string,
    @Body('combatId') combatId?: string,
  ) {
    await this.characters.assertOwnership(id, req.user.sub, req.user.role);
    return this.characters.useItem(id, inventoryItemId, combatId);
  }

  // El propio jugador reparte un punto de atributo pendiente de subir de nivel
  @Post(':id/allocate-stat')
  async allocateStat(@Req() req, @Param('id') id: string, @Body() dto: AllocateStatDto) {
    await this.characters.assertOwnership(id, req.user.sub, req.user.role);
    return this.characters.allocateStatPoint(id, dto.stat, dto.amount);
  }

  // Tramos del árbol de habilidades disponibles según el nivel actual
  @Get(':id/skill-choices')
  async skillChoices(@Param('id') id: string) {
    return this.characters.getAvailableSkillChoices(id);
  }

  // El propio jugador elige una de las dos habilidades ofrecidas en un tramo
  @Post(':id/choose-skill')
  async chooseSkill(@Req() req, @Param('id') id: string, @Body() dto: ChooseSkillDto) {
    await this.characters.assertOwnership(id, req.user.sub, req.user.role);
    return this.characters.chooseSkill(id, dto.tier, dto.skillId);
  }
}
