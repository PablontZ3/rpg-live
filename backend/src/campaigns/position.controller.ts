import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DmGuard } from '../auth/dm.guard';
import { BattlefieldDto, LookDto, PositionDto, TravelDto } from './dto/position.dto';
import { PositionService } from './position.service';

/** Dónde está el grupo en el mapa del mundo. Solo lo mueve su máster */
@UseGuards(AuthGuard('jwt'), DmGuard)
@Controller('campaigns/:id')
export class PositionController {
  constructor(private readonly position: PositionService) {}

  @Get('look')
  look(@Req() req, @Param('id') id: string, @Query() dto: LookDto) {
    return this.position.look(id, req.user.sub, dto);
  }

  @Put('position')
  place(@Req() req, @Param('id') id: string, @Body() dto: PositionDto) {
    return this.position.place(id, req.user.sub, dto);
  }

  @Delete('position')
  remove(@Req() req, @Param('id') id: string) {
    return this.position.remove(id, req.user.sub);
  }

  @Post('travel')
  travel(@Req() req, @Param('id') id: string, @Body() dto: TravelDto) {
    return this.position.travel(id, req.user.sub, dto);
  }

  @Delete('journey')
  endJourney(@Req() req, @Param('id') id: string) {
    return this.position.endJourney(id, req.user.sub);
  }

  @Get('battles')
  battles(@Req() req, @Param('id') id: string) {
    return this.position.battles(id, req.user.sub);
  }

  @Get('battlefield')
  battlefield(@Req() req, @Param('id') id: string, @Query() dto: BattlefieldDto) {
    return this.position.battlefield(id, req.user.sub, dto);
  }
}
