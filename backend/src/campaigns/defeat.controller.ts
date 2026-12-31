import { Body, Controller, Delete, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DmGuard } from '../auth/dm.guard';
import { DefeatService } from './defeat.service';
import { ResolveDefeatDto } from './dto/defeat.dto';

/** Qué pasa después de que el grupo pierda un combate. Lo decide su máster */
@UseGuards(AuthGuard('jwt'), DmGuard)
@Controller('campaigns/:id/defeat')
export class DefeatController {
  constructor(private readonly defeats: DefeatService) {}

  @Post()
  resolve(@Req() req, @Param('id') id: string, @Body() dto: ResolveDefeatDto) {
    return this.defeats.resolve(id, req.user.sub, dto);
  }

  @Delete()
  dismiss(@Req() req, @Param('id') id: string) {
    return this.defeats.dismiss(id, req.user.sub);
  }
}
