import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CombatService } from './combat.service';
import { AccessService } from '../access/access.service';

// Complementa al gateway: útil para reconexión / recarga de página (el
// cliente pide el estado actual por HTTP en vez de esperar el próximo
// evento de WS, que no llega si el combate ya estaba activo antes de que
// este cliente se conectara).
@UseGuards(AuthGuard('jwt'))
@Controller('combats')
export class CombatController {
  constructor(
    private readonly combat: CombatService,
    private readonly access: AccessService,
  ) {}

  // Si el máster (o cualquier interfaz) recarga la página a mitad de combate,
  // esto le permite recuperar el combate activo de la campaña sin depender
  // de haber estado conectado por socket cuando se inició.
  @Get('campaign/:campaignId/active')
  async getActiveForCampaign(@Req() req, @Param('campaignId') campaignId: string) {
    await this.access.assertMember({ id: campaignId }, req.user.sub);
    return this.combat.findActiveByCampaign(campaignId);
  }

  @Get(':id')
  async getState(@Req() req, @Param('id') id: string) {
    await this.access.assertCombatMember(id, req.user.sub);
    return this.combat.getCombatState(id);
  }
}
