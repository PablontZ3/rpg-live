'use client';

import { MAX_XP_AWARD } from '@/lib/stats';
import { PvpRules } from '@/lib/types';
import { teamStyle } from '@/lib/teams';

const MAX_TEAMS = 4;

export interface PvpChoice extends PvpRules {
  /** id del personaje → equipo elegido a mano */
  teams: Record<string, number>;
}

export const DEFAULT_PVP: PvpChoice = { mode: 'ffa', lethal: false, firstBlood: false, xpPrize: 0, allowItems: true, teams: {} };

/** Quien no tiene equipo elegido entra, por turnos, en el 1 o en el 2 */
export function teamsFor(choice: PvpChoice, characterIds: string[]): Record<string, number> {
  return Object.fromEntries(characterIds.map((id, i) => [id, choice.teams[id] ?? (i % 2) + 1]));
}

/** Por qué no se puede empezar todavía, o null. El servidor lo vuelve a comprobar */
export function pvpMissing(choice: PvpChoice, characterIds: string[]): string | null {
  if (characterIds.length < 2) return 'Elige al menos a dos jugadores.';
  if (choice.mode === 'teams' && new Set(Object.values(teamsFor(choice, characterIds))).size < 2) return 'Tiene que haber al menos dos equipos.';
  return null;
}

interface PvpSetupProps {
  /** Los personajes elegidos */
  fighters: { id: string; name: string }[];
  choice: PvpChoice;
  onChange: (choice: PvpChoice) => void;
}

/** Quién va con quién y con qué reglas, en un combate entre jugadores */
export function PvpSetup({ fighters, choice, onChange }: PvpSetupProps) {
  const set = (changes: Partial<PvpChoice>) => onChange({ ...choice, ...changes });
  const teams = teamsFor(choice, fighters.map((f) => f.id));

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="text-parchment-300 mb-2">Quién pelea contra quién</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="pvp-mode" checked={choice.mode === 'ffa'} onChange={() => set({ mode: 'ffa' })} /> Todos contra todos</label>
          <label className="flex items-center gap-2"><input type="radio" name="pvp-mode" checked={choice.mode === 'teams'} onChange={() => set({ mode: 'teams' })} /> Por equipos</label>
        </div>
        {choice.mode === 'teams' && (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
            {fighters.map((f) => (
              <li key={f.id} className={`flex items-center justify-between gap-2 border rounded-sm px-3 py-2 text-sm ${teamStyle(teams[f.id]).cell}`}>
                <span className="truncate">{f.name}</span>
                <select aria-label={`Equipo de ${f.name}`} value={teams[f.id]} onChange={(e) => set({ teams: { ...teams, [f.id]: Number(e.target.value) } })} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1">
                  {Array.from({ length: MAX_TEAMS }, (_, i) => <option key={i + 1} value={i + 1}>Equipo {i + 1}</option>)}
                </select>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <fieldset className="space-y-2 text-sm">
        <legend className="text-parchment-300 mb-2 text-base">Reglas</legend>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={choice.lethal} onChange={(e) => set({ lethal: e.target.checked, firstBlood: false })} />
          <span>
            A muerte
            <span className="block text-xs text-parchment-700">
              {choice.lethal ? 'Al acabar nadie recupera nada: los caídos se quedan a 0 hasta que los cures. Sus personajes no se borran.' : 'Al acabar, todos recuperan la vida y el recurso que tenían al empezar.'}
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={!!choice.firstBlood} onChange={(e) => set({ firstBlood: e.target.checked, lethal: false })} />
          <span>
            A primera sangre
            <span className="block text-xs text-parchment-700">Acaba en cuanto alguien pierde vida: pierde quien la recibe, o su equipo, aunque se hiera él mismo con una habilidad.</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={choice.allowItems} onChange={(e) => set({ allowItems: e.target.checked })} />
          <span>
            Se pueden usar objetos
            <span className="block text-xs text-parchment-700">Pociones, pergaminos y bombas. Lo que se gaste no se recupera.</span>
          </span>
        </label>
        <label className="flex flex-wrap items-center gap-2">
          Experiencia para cada ganador
          <input type="number" min={0} max={MAX_XP_AWARD} step={1} value={choice.xpPrize} onChange={(e) => set({ xpPrize: Math.min(MAX_XP_AWARD, Math.max(0, parseInt(e.target.value, 10) || 0)) })} className="w-28 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1" />
        </label>
      </fieldset>
    </div>
  );
}
