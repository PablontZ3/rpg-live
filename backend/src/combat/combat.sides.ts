/** Bando del grupo: personajes, NPC y criaturas invocadas por un jugador. El resto es hostil. */
export function isPartySide(p: { characterId?: string | null; npcId?: string | null; isAlly?: boolean }): boolean {
  return !!p.characterId || !!p.npcId || !!p.isAlly;
}
