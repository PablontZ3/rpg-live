'use client';

import { useState } from 'react';
import { mapNames } from '@/lib/combat';
import { PortraitIcon } from '@/components/shared/CharacterPortrait';
import { EnemyIcon, NpcIcon } from '@/components/shared/ParticipantIcon';

type ParticipantType = 'character' | 'npc' | 'enemy';

// Color de cada bando en las casillas y en las fichas sin colocar
const CELL_STYLE: Record<ParticipantType, string> = { character: 'bg-arcane-900/30', npc: 'bg-stone-700', enemy: 'bg-ember-900/30' };
const TEXT_STYLE: Record<ParticipantType, string> = { character: 'text-arcane-400', npc: 'text-parchment-300', enemy: 'text-ember-400' };
const TOKEN_STYLE: Record<ParticipantType, { placed: string; free: string }> = {
  character: { placed: 'border-arcane-500 bg-arcane-900/30 text-arcane-400', free: 'border-arcane-700 text-arcane-500' },
  npc: { placed: 'border-parchment-500 bg-stone-700 text-parchment-300', free: 'border-parchment-700 text-parchment-500' },
  enemy: { placed: 'border-ember-500 bg-ember-900/30 text-ember-400', free: 'border-ember-700 text-ember-500' },
};

interface TacticalGridProps {
  characters: any[];
  npcs?: any[];
  enemies: any[];
  positions: Record<string, { x: number; y: number }>;
  onPositionChange: (positions: Record<string, { x: number; y: number }>) => void;
}

const MAP_WIDTH = 10;
const MAP_HEIGHT = 10;

export function TacticalGrid({ characters, npcs = [], enemies, positions, onPositionChange }: TacticalGridProps) {
  const [dragging, setDragging] = useState<{ id: string; name: string; type: ParticipantType } | null>(null);

  const allParticipants = [
    ...characters.map(c => ({ id: c.id, name: c.name, type: 'character' as const, icon: (className: string) => <PortraitIcon character={c} className={className} /> })),
    ...npcs.map(n => ({ id: n.id, name: n.name, type: 'npc' as const, icon: (className: string) => <NpcIcon npc={n} className={className} /> })),
    ...enemies.map(e => ({ id: e.id, name: e.displayName, type: 'enemy' as const, icon: (className: string) => <EnemyIcon enemyId={e.enemyId} className={className} /> })),
  ];

  const shortNames = mapNames(allParticipants.map((p) => p.name));

  function handleDragStart(participant: { id: string; name: string; type: ParticipantType }) {
    setDragging(participant);
  }

  function handleDrop(x: number, y: number) {
    if (!dragging) return;

    // Verificar que la celda no esté ocupada
    const occupied = Object.entries(positions).find(([id, pos]) => pos.x === x && pos.y === y && id !== dragging.id);
    if (occupied) return;

    onPositionChange({
      ...positions,
      [dragging.id]: { x, y },
    });
    setDragging(null);
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
  }

  function getParticipantAt(x: number, y: number) {
    const entry = Object.entries(positions).find(([_, pos]) => pos.x === x && pos.y === y);
    if (!entry) return null;
    return allParticipants.find(p => p.id === entry[0]);
  }

  function clearPosition(id: string) {
    const newPositions = { ...positions };
    delete newPositions[id];
    onPositionChange(newPositions);
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-parchment-500">
        Arrastra personajes, NPC y enemigos al mapa, o toca uno y luego la casilla. Lo que no coloques se posicionará automáticamente.
      </p>

      <div className="grid grid-cols-10 gap-0.5 bg-stone-950 p-2 rounded-sm border border-stone-700" style={{ aspectRatio: '1' }}>
        {Array.from({ length: MAP_WIDTH * MAP_HEIGHT }).map((_, idx) => {
          const x = idx % MAP_WIDTH;
          const y = Math.floor(idx / MAP_WIDTH);
          const participant = getParticipantAt(x, y);

          return (
            <div
              key={idx}
              className={`relative flex items-center justify-center text-[10px] font-mono border border-stone-800 ${
                participant ? CELL_STYLE[participant.type] : 'bg-stone-900 hover:bg-stone-800'
              }`}
              onDrop={() => handleDrop(x, y)}
              onDragOver={handleDragOver}
              onClick={() => handleDrop(x, y)}
              title={participant ? participant.name : `(${x}, ${y})`}
            >
              {participant && (
                <span
                  className={`absolute inset-0 flex flex-col items-center justify-center text-center leading-none p-0.5 ${
                    TEXT_STYLE[participant.type]
                  }`}
                  style={{ fontSize: '8px', wordBreak: 'break-word' }}
                >
                  {participant.icon('w-[62%] aspect-square')}
                  {shortNames[allParticipants.indexOf(participant)].slice(0, 5)}{participant.name.match(/ \d+$/)?.[0]}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        {allParticipants.map((p) => {
          const placed = positions[p.id];
          return (
            <div
              key={p.id}
              draggable
              onDragStart={() => handleDragStart(p)}
              onClick={() => setDragging(dragging?.id === p.id ? null : p)}
              className={`px-2 py-1 rounded-sm border text-xs cursor-move ${dragging?.id === p.id ? 'ring-1 ring-gold-500' : ''} ${
                placed ? TOKEN_STYLE[p.type].placed : TOKEN_STYLE[p.type].free
              }`}
            >
              {p.icon('inline w-4 h-4 mr-1 align-text-bottom')}
              {p.name} {placed ? `(${placed.x}, ${placed.y})` : '(sin colocar)'}
              {placed && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    clearPosition(p.id);
                  }}
                  className="ml-1 text-parchment-700 hover:text-parchment-300"
                  title="Quitar del grid"
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
