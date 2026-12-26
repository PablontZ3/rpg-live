import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AccessService } from '../access/access.service';
import { DiceService } from './dice.service';

// Complementa al gateway: al entrar o recargar se recuperan las tiradas anteriores
@UseGuards(AuthGuard('jwt'))
@Controller('dice')
export class DiceController {
  constructor(
    private readonly dice: DiceService,
    private readonly access: AccessService,
  ) {}

  @Get(':campaignId/rolls')
  async history(@Req() req, @Param('campaignId') campaignId: string) {
    const { masterId } = await this.access.assertMember({ id: campaignId }, req.user.sub);
    return this.dice.history(campaignId, req.user.sub, masterId === req.user.sub);
  }
}
