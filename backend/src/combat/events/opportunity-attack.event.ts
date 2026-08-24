/**
 * Evento de dominio para ataques de oportunidad.
 * Emitido por CombatMovementService cuando un personaje se aleja de un enemigo adyacente.
 * Escuchado por CombatAttackService para ejecutar el ataque.
 */
export class OpportunityAttackEvent {
  constructor(
    public readonly combatId: string,
    public readonly actorParticipantId: string,
    public readonly targetParticipantId: string,
  ) {}
}
