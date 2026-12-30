import type { CombatOutcome } from '../combat-lifecycle.service';

/**
 * Alguien pisa una casilla que hace daño, como la lava. Lo emite
 * CombatMovementService con el combatiente ya en ella, y CombatAttackService le
 * quita la vida y devuelve un `TerrainHarm`.
 */
export class TerrainHarmEvent {
  constructor(
    public readonly combatId: string,
    public readonly participantId: string,
    public readonly terrainId: string,
  ) {}
}

export interface TerrainHarm {
  /** Vida perdida */
  lost: number;
  hpAfter: number;
  /** Lo que ha pasado, ya redactado. Cuánto ha perdido en total lo añade quien anda, al llegar */
  notes: string[];
  combatEnded: CombatOutcome;
}
