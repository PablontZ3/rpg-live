import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AccessService } from '../access/access.service';
import { NarrativeService } from './narrative.service';

// La campaña trae solo lo último narrado; aquí se pide lo anterior, para poder leer la historia entera
@UseGuards(AuthGuard('jwt'))
@Controller('narrative')
export class NarrativeController {
  constructor(
    private readonly narrative: NarrativeService,
    private readonly access: AccessService,
  ) {}

  @Get(':campaignId/events')
  async history(@Req() req, @Param('campaignId') campaignId: string, @Query('before') before?: string) {
    const { masterId } = await this.access.assertMember({ id: campaignId }, req.user.sub);
    return this.narrative.history(campaignId, before, masterId === req.user.sub ? undefined : req.user.sub);
  }
}
