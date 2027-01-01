import { EdgeNote } from '@/components/shared/Proficiencies';
import { Edge, edgeOn, useEdgeSources } from '@/lib/proficiencies';
import { signed } from '@/lib/skills';
import { Character, CoreStats } from '@/lib/types';

export type Edges = Record<string, Edge>;

interface RollerPickerProps {
  characters: (Pick<Character, 'id' | 'name'> & Partial<Character>)[];
  stat: string;
  proficiencyId: string | null;
  isRolling: (id: string) => boolean;
  onToggle: (id: string) => void;
  edges: Edges;
  onEdges: (edges: Edges) => void;
}

/** Quién tira, cuánto suma, si lo hace con ventaja o desventaja, y la que quiera darle el máster */
export function RollerPicker({ characters, stat, proficiencyId, isRolling, onToggle, edges, onEdges }: RollerPickerProps) {
  const sourcesOf = useEdgeSources();
  return (
    <ul aria-label="Quién tira" className="space-y-1">
      {characters.map((c) => {
        const rolls = isRolling(c.id);
        return (
          <li key={c.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs px-2 py-1 rounded-sm border ${rolls ? 'border-gold-500 bg-stone-800' : 'border-stone-700 text-parchment-700'}`}>
            <label className="cursor-pointer min-w-0 break-words">
              <input type="checkbox" checked={rolls} onChange={() => onToggle(c.id)} className="mr-1" />{c.name}{c.modifiers && ` ${signed(c.modifiers[stat as keyof CoreStats])}`}
            </label>
            {/* También de quien no tira: es lo que explica que salga marcado otro que suma menos */}
            <EdgeNote result={edgeOn(sourcesOf(c), proficiencyId, rolls ? edges[c.id] : null)} />
            {rolls && (
              <select
                aria-label={`Lo que le das a ${c.name}`}
                value={edges[c.id] ?? ''}
                onChange={({ target: { value } }) => {
                  const { [c.id]: _, ...others } = edges;
                  onEdges(value ? { ...others, [c.id]: value as Edge } : others);
                }}
                className="ml-auto bg-stone-900 border border-stone-600 rounded-sm px-1 py-0.5 text-parchment-300"
              >
                <option value="">No le doy nada</option>
                <option value="advantage">Le doy ventaja</option>
                <option value="disadvantage">Le doy desventaja</option>
              </select>
            )}
          </li>
        );
      })}
    </ul>
  );
}
