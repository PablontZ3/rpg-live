import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DmGuard } from '../auth/dm.guard';
import { EncountersService } from './encounters.service';
import { LoadEncounterDto, SaveEncounterDto } from './dto/encounter.dto';

/** Encuentros guardados: son del máster, no de una campaña */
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

  @Delete(':id')
  remove(@Req() req, @Param('id') id: string) {
    return this.encounters.remove(req.user.sub, id);
  }

  @Post(':id/load')
  load(@Req() req, @Param('id') id: string, @Body() dto: LoadEncounterDto) {
    return this.encounters.load(req.user.sub, id, dto.campaignId);
  }
}
