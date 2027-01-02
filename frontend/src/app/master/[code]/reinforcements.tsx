'use client';

import { useState } from 'react';
import { EnemyIcon, NpcIcon } from '@/components/shared/ParticipantIcon';
import { Fold } from '@/components/shared/Fold';
import { SearchBox } from '@/components/shared/SearchBox';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { matches } from '@/lib/search';

const FIELD = 'bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm min-w-0';
const MAX_AT_ONCE = 10;

export interface Arrivals { characterId?: string; npcIds?: string[]; enemyInstanceIds?: string[] }

interface ReinforcementsProps {
  campaignId: string;
  /** Personajes con vida que no están en el combate */
  characters: { id: string; name: string }[];
  /** NPC con vida que no están en el combate */
  npcs: any[];
  /** Enemigos ya colocados en la campaña que no están en el combate */
  enemies: any[];
  enemyTemplates: any[];
  token: string;
  onJoin: (arrivals: Arrivals) => void;
  onChanged: () => void;
}

/** Quién puede llegar con el combate empezado: un jugador que entra tarde, un NPC que acude o más enemigos */
export function Reinforcements({ campaignId, characters, npcs, enemies, enemyTemplates, token, onJoin, onChanged }: ReinforcementsProps) {
  const { run, busy, notice } = useAction(onChanged);
  const [query, setQuery] = useState('');
  const [enemyId, setEnemyId] = useState('');
  const [count, setCount] = useState(1);
  const found = enemyTemplates.filter((e) => matches(query, e.name, e.category)).sort((a, b) => a.level - b.level);
  const chosen = found.find((e) => e.id === enemyId) ?? found[0];

  const bring = () => chosen && run(async () => {
    const { enemyInstanceIds } = await api.placeEnemies(campaignId, Array(count).fill(chosen.id), token) as { enemyInstanceIds: string[] };
    onJoin({ enemyInstanceIds });
    setCount(1);
  });

  return (
    <div data-tour="c-reinforcements" className="space-y-2">
      {characters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-parchment-500">Meter en este combate a:</span>
          {characters.map((c) => <button key={c.id} onClick={() => onJoin({ characterId: c.id })} className="btn-secondary px-2 py-1">{c.name}</button>)}
        </div>
      )}
      <Fold title="Refuerzos">
        <div className="space-y-3 text-sm">
          <p className="text-xs text-parchment-700">Actúan los últimos de la ronda. Los enemigos entran por el borde del mapa, lejos del grupo, y los NPC, junto a los jugadores. Después puedes cambiarlos de sitio.</p>
          {npcs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-parchment-500">NPC que acude:</span>
              {npcs.map((n) => <button key={n.id} onClick={() => onJoin({ npcIds: [n.id] })} className="btn-secondary px-2 py-1 text-xs"><NpcIcon npc={n} className="inline w-4 h-4 mr-1 align-text-bottom" />{n.name}</button>)}
            </div>
          )}
          {enemies.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-parchment-500">Ya colocados:</span>
              {enemies.map((e) => <button key={e.id} onClick={() => onJoin({ enemyInstanceIds: [e.id] })} className="btn-secondary px-2 py-1 text-xs"><EnemyIcon enemyId={e.enemyId} className="inline w-4 h-4 mr-1 align-text-bottom text-ember-400" />{e.displayName}</button>)}
              {enemies.length > 1 && <button onClick={() => onJoin({ enemyInstanceIds: enemies.map((e) => e.id) })} className="text-xs text-gold-500 hover:underline">Que entren todos</button>}
            </div>
          )}
          <SearchBox label="Buscar un enemigo que llegue" value={query} onChange={setQuery} />
          {chosen ? (
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Enemigo que llega" value={chosen.id} onChange={(e) => setEnemyId(e.target.value)} className={`${FIELD} flex-1`}>
                {found.map((e) => <option key={e.id} value={e.id}>{e.name} · nivel {e.level}</option>)}
              </select>
              <select aria-label="Cuántos" value={count} onChange={(e) => setCount(Number(e.target.value))} className={FIELD}>
                {Array.from({ length: MAX_AT_ONCE }, (_, i) => <option key={i + 1} value={i + 1}>×{i + 1}</option>)}
              </select>
              <button onClick={bring} disabled={busy} className="btn-secondary text-sm disabled:opacity-40">{count > 1 ? 'Que entren' : 'Que entre'}</button>
            </div>
          ) : <p className="text-parchment-700">No hay ningún enemigo con ese nombre ni de ese tipo.</p>}
          {notice}
        </div>
      </Fold>
    </div>
  );
}
