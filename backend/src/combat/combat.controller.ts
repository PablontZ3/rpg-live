import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CombatService } from './combat.service';

// Complementa al gateway: útil para reconexión (el cliente pide el estado
// actual por HTTP al reconectar, en vez de esperar el próximo evento de WS).
@UseGuards(AuthGuard('jwt'))
@Controller('combats')
export class CombatController {
  constructor(private readonly combat: CombatService) {}

  @Get(':id')
  getState(@Param('id') id: string) {
    return this.combat.getCombatState(id);
  }
}
