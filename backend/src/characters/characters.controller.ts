import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CharactersService } from './characters.service';
import { CreateCharacterDto, UpdateCharacterDto } from './dto/create-character.dto';
import { UpdateStatsDto } from './dto/update-stats.dto';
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
}
