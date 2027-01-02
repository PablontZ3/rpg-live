import { STAT_FULL_NAMES, Edge, useProficiencies } from '@/lib/proficiencies';
import { CheckRequest } from '@/lib/types';

const FIELD = 'bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm';
const OTHER = '';
const USUAL_BONUS = 2;
export const MIN_BONUS = -5; // réplica de backend/src/dice/check.rules.ts
export const MAX_BONUS = 20;

/** Quien puede tirar en contra: un NPC, o un enemigo con su nivel */
export interface Rival {
  name: string;
  level?: number;
}

export interface OpponentDraft {
  picked: string; // el nombre del desplegable; vacío = el que escriba el máster
  name: string;
  proficiencyId: string | null; // null = la que suele oponerse a la de los jugadores
  bonus: string | null; // null = la propuesta
  edge: Edge | null;
}

export const NO_OPPONENT: OpponentDraft = { picked: OTHER, name: '', proficiencyId: null, bonus: null, edge: null };

/** Un enemigo suma más cuanto más nivel tiene, a la par que los jugadores en un atributo que cuidan. Solo es una propuesta */
const usualBonus = (rival?: Rival) => (rival?.level === undefined ? USUAL_BONUS : 1 + Math.floor(rival.level / 4));

/** Lo que se manda al servidor, o `null` si falta algo */
export function opponentOf(draft: OpponentDraft, rivals: Rival[], opposedBy: string | undefined): NonNullable<CheckRequest['opponent']> | null {
  const name = (draft.picked || draft.name).trim();
  const bonus = draft.bonus === null ? usualBonus(rivals.find((r) => r.name === draft.picked)) : Number(draft.bonus);
  if (!name || draft.bonus === '' || !Number.isInteger(bonus) || bonus < MIN_BONUS || bonus > MAX_BONUS) return null;
  return { name, bonus, edge: draft.edge, proficiencyId: (draft.proficiencyId ?? opposedBy) || null };
}

interface OpponentFieldsProps {
  draft: OpponentDraft;
  onChange: (draft: OpponentDraft) => void;
  rivals: Rival[];
  opposedBy: string | undefined;
}

/** Contra quién es una tirada enfrentada, con qué pericia y cuánto suma */
export function OpponentFields({ draft, onChange, rivals, opposedBy }: OpponentFieldsProps) {
  const proficiencies = useProficiencies();
  const set = (change: Partial<OpponentDraft>) => onChange({ ...draft, ...change });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2 items-center">
        <select aria-label="Contra quién" value={draft.picked} onChange={(e) => set({ picked: e.target.value, bonus: null })} className={`${FIELD} max-w-full`}>
          {rivals.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
          <option value={OTHER}>Otro: escribe quién</option>
        </select>
        {draft.picked === OTHER && <input aria-label="Quién tira en contra" placeholder="Un guardia, la posadera…" maxLength={60} value={draft.name} onChange={(e) => set({ name: e.target.value })} className={`${FIELD} flex-1 min-w-[10rem]`} />}
        <select aria-label="Con qué pericia" value={draft.proficiencyId ?? opposedBy ?? ''} onChange={(e) => set({ proficiencyId: e.target.value })} className={FIELD}>
          <option value="">Sin pericia</option>
          {proficiencies.map((p) => <option key={p.id} value={p.id}>{p.name} ({STAT_FULL_NAMES[p.stat]})</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm">Suma <input type="number" min={MIN_BONUS} max={MAX_BONUS} value={draft.bonus ?? usualBonus(rivals.find((r) => r.name === draft.picked))} onChange={(e) => set({ bonus: e.target.value })} className={`${FIELD} w-16 text-center`} /></label>
        <select aria-label="Cómo tira el otro" value={draft.edge ?? ''} onChange={(e) => set({ edge: (e.target.value || null) as Edge | null })} className={FIELD}>
          <option value="">Tira normal</option>
          <option value="advantage">Con ventaja</option>
          <option value="disadvantage">Con desventaja</option>
        </select>
      </div>
      <p className="text-xs text-parchment-700">Su dado lo tira el juego al pedirla. Los jugadores no ven lo que ha sacado hasta que han tirado todos. Si empatan, gana el jugador. Orientación: 0 cualquiera, 3 se le da bien, 6 un experto.</p>
    </div>
  );
}
