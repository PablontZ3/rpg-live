'use client';

import { useEffect, useState } from 'react';
import { EnemyIcon } from '@/components/shared/ParticipantIcon';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { DIFFICULTIES, encounterDifficulty, summarizeEnemies } from '@/lib/encounters';

interface EncounterProposalProps {
  campaignId: string;
  characters: { id: string; level: number; currentHp: number; maxHp?: number }[]; // los marcados para luchar
  enemyTemplates: any[];
  /** Zona y sitio donde se va a pelear, para que salga quien vive ahí. Sin ellos, cualquiera */
  site?: { zone: string; place: string };
  token: string;
  onPlaced: (enemyInstanceIds: string[]) => void;
}

const SELECT = 'bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm';
const LOCALS = 'locals'; // «Los de por aquí»; las categorías llevan su nombre
const nothing = () => {};

/** Propone enemigos a la medida de los jugadores marcados. No coloca nada hasta que el máster lo acepta */
export function EncounterProposal({ campaignId, characters, enemyTemplates, site, token, onPlaced }: EncounterProposalProps) {
  const [difficulty, setDifficulty] = useState('balanced');
  const [chosen, setChosen] = useState<string | null>(null); // null = los de por aquí, si se sabe dónde es
  const category = chosen ?? (site ? LOCALS : '');
  const [enemyIds, setEnemyIds] = useState<string[]>([]);
  const { run, busy, notice } = useAction(nothing);
  const party = characters.map((c) => `${c.id} ${c.currentHp}`).sort().join();
  useEffect(() => setEnemyIds([]), [party, difficulty, category, site?.zone, site?.place]); // la propuesta era para otra cosa

  const categories = [...new Set(enemyTemplates.filter((e) => e.xpReward > 0).map((e) => e.category))] as string[];
  const propose = () => run(async () => {
    const result: any = await api.proposeEncounter({ campaignId, characterIds: characters.map((c) => c.id), difficulty, ...(category === LOCALS ? site : { category: category || undefined }) }, token);
    setEnemyIds(result.enemyIds);
  });
  const place = () => run(async () => {
    const result: any = await api.placeEnemies(campaignId, enemyIds, token);
    setEnemyIds([]);
    onPlaced(result.enemyInstanceIds);
    return result;
  });
  const estimate = enemyIds.length > 0 && characters.length > 0 && encounterDifficulty(enemyIds, characters, enemyTemplates);

  return (
    <div className="border border-stone-700 rounded-sm p-3 space-y-2">
      <p className="text-sm text-parchment-300">Enemigos a la medida del grupo</p>
      {characters.length === 0 ? <p className="text-xs text-parchment-700">Marca antes qué jugadores van a luchar.</p> : (
        <div className="flex flex-wrap gap-2">
          <select aria-label="Dificultad" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={SELECT}>
            {DIFFICULTIES.filter((d) => d.id !== 'deadly').map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
          <select aria-label="Tipo de enemigos" value={category} onChange={(e) => setChosen(e.target.value)} className={SELECT}>
            {site && <option value={LOCALS}>Los de por aquí</option>}
            <option value="">Cualquier tipo</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button type="button" onClick={propose} disabled={busy} className="btn-secondary text-sm disabled:opacity-40">{enemyIds.length ? 'Otra propuesta' : 'Proponer'}</button>
        </div>
      )}
      {estimate && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="min-w-0 break-words">
            {[...new Set(enemyIds)].map((id) => <EnemyIcon key={id} enemyId={id} className="inline w-6 h-6 mr-1 align-middle text-ember-400" />)}
            {summarizeEnemies(enemyIds.map((enemyId) => ({ enemyId })), enemyTemplates)} · <span className={estimate.color}>{estimate.label}</span>
          </p>
          <button type="button" onClick={place} disabled={busy} className="text-gold-500 text-xs hover:underline disabled:opacity-40">Colocar</button>
        </div>
      )}
      {notice}
    </div>
  );
}
