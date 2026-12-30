import { Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DmGuard } from '../auth/dm.guard';
import { EncountersService } from './encounters.service';
import { GenerateMapDto, LoadEncounterDto, PlaceEnemiesDto, ProposeEncounterDto, SaveEncounterDto } from './dto/encounter.dto';

/** Encuentros guardados, que son del máster y no de una campaña, y propuestas a la medida del grupo */
@UseGuards(AuthGuard('jwt'), DmGuard)
@Controller('encounters')
export class EncountersController {
  constructor(private readonly encounters: EncountersService) {}

  @Get()
  list(@Req() req) {
    return this.encounters.list(req.user.sub);
  }

  @Post()
  save(@Req() req, @Body() dto: SaveEncounterDto) {
    return this.encounters.save(req.user.sub, dto);
  }

  @Get('map')
  map(@Query() dto: GenerateMapDto) {
    return this.encounters.map(dto);
  }

  @Post('propose')
  propose(@Req() req, @Body() dto: ProposeEncounterDto) {
    return this.encounters.propose(req.user.sub, dto);
  }

  @Post('place')
  place(@Req() req, @Body() dto: PlaceEnemiesDto) {
    return this.encounters.place(req.user.sub, dto);
  }

  @Delete(':id')
  remove(@Req() req, @Param('id') id: string) {
    return this.encounters.remove(req.user.sub, id);
  }

  @Post(':id/load')
  load(@Req() req, @Param('id') id: string, @Body() dto: LoadEncounterDto) {
    return this.encounters.load(req.user.sub, id, dto.campaignId);
  }
}
