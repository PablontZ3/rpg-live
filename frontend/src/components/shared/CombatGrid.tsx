'use client';

/**
 * Grid de combate compartido para visualizar posiciones de participantes
 */

interface CombatGridProps {
  participants: any[];
  currentTurnParticipantId?: string;
  width?: number;
  height?: number;
}

export function CombatGrid({ participants, currentTurnParticipantId, width = 10, height = 10 }: CombatGridProps) {
  const cells = Array.from({ length: width * height });

  function getParticipantAt(x: number, y: number) {
    return participants.find(p => p.posX === x && p.posY === y);
  }

  return (
    <div
      className="grid gap-1 bg-stone-950 p-2 rounded-sm border border-stone-700 mx-auto"
      style={{
        gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`,
        maxWidth: '500px',
        aspectRatio: `${width} / ${height}`
      }}
    >
      {cells.map((_, idx) => {
        const x = idx % width;
        const y = Math.floor(idx / width);
        const participant = getParticipantAt(x, y);
        const isCurrentTurn = participant?.id === currentTurnParticipantId;
        const isCharacter = !!participant?.character;
        const isEnemy = !!participant?.enemy;
        // Obtener la entidad correspondiente (character, enemy, o npc)
        const entity = participant?.character || participant?.enemy || participant?.npc;
        const isDead = entity && entity.currentHp <= 0;

        return (
          <div
            key={idx}
            className={`relative aspect-square rounded-sm flex items-center justify-center text-xs font-mono border ${
              isCurrentTurn
                ? 'border-gold-500 bg-gold-900/30'
                : participant
                ? isCharacter
                  ? 'border-arcane-500 bg-arcane-900/20'
                  : 'border-ember-500 bg-ember-900/20'
                : 'border-stone-800 bg-stone-900'
            }`}
            title={
              participant
                ? `${participant.character?.name || participant.enemy?.displayName} (${participant.currentHp}/${participant.maxHp} HP) en (${x}, ${y})`
                : `(${x}, ${y})`
            }
          >
            {participant && (
              <span
                className={`${
                  isDead
                    ? 'text-stone-600'
                    : isCharacter
                    ? 'text-arcane-400'
                    : 'text-ember-400'
                } font-bold`}
              >
                {isCharacter ? '●' : '▲'}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
