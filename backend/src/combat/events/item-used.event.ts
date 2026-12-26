import { CombatOutcome } from '../combat-lifecycle.service';

/** Un personaje ha usado un consumible en combate. Lo escucha CombatGateway para actualizar las pantallas. */
export class ItemUsedEvent {
  constructor(
    public readonly combatId: string,
    public readonly campaignId: string,
    public readonly message: string,
    public readonly combatEnded: CombatOutcome,
  ) {}
}
