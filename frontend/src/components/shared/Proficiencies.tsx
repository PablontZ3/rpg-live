import { EDGE_COLORS, EDGE_LABELS, EdgeResult, EdgeSource, STAT_FULL_NAMES, edgeOn, useEdgeSources, useProficiencies } from '@/lib/proficiencies';
import { abilityModifier, formatModifier } from '@/lib/stats';
import { Character, CoreStats } from '@/lib/types';

const names = (ids: string[] = [], find: (id: string) => string | undefined) => ids.map(find).filter(Boolean).join(', ');

/** Lo que da un trasfondo o un rasgo: «▲ Persuasión ▼ Atletismo» */
export function EdgeList({ source }: { source: EdgeSource }) {
  const proficiencies = useProficiencies();
  const find = (id: string) => proficiencies.find((p) => p.id === id)?.name;
  return (
    <span className="block text-xs">
      {!!source.advantages?.length && <span className={`mr-3 ${EDGE_COLORS.advantage}`}><span aria-label="Ventaja en">▲</span>&nbsp;{names(source.advantages, find)}</span>}
      {!!source.disadvantages?.length && <span className={EDGE_COLORS.disadvantage}><span aria-label="Desventaja en">▼</span>&nbsp;{names(source.disadvantages, find)}</span>}
    </span>
  );
}

/** Cómo tira alguien, y por qué */
export function EdgeNote({ result: { edge, reason } }: { result: EdgeResult }) {
  if (!reason) return null;
  return <span className={`text-xs ${edge ? EDGE_COLORS[edge] : 'text-parchment-500'}`}>{edge && (edge === 'advantage' ? '▲ ' : '▼ ')}{reason}</span>;
}

/** Lo que suman un trasfondo y unos rasgos antes de confirmarlos, con lo que se repite o se anula */
export function EdgeSummary({ character }: { character: Pick<Character, 'backgroundId' | 'traitIds'> }) {
  const sources = useEdgeSources()(character);
  const results = useProficiencies().map((p) => ({ ...p, ...edgeOn(sources, p.id), times: sources.filter((s) => s.advantages?.includes(p.id) || s.disadvantages?.includes(p.id)).length }));
  const named = (edge: string) => results.filter((r) => r.edge === edge).map((r) => r.name).join(', ') || 'ninguna';
  const cancelled = results.filter((r) => r.reason && !r.edge);
  const repeated = results.filter((r) => r.edge && r.times > 1);
  return (
    <div className="space-y-1 text-sm">
      <p className={EDGE_COLORS.advantage}>▲ Ventaja: {named('advantage')}</p>
      <p className={EDGE_COLORS.disadvantage}>▼ Desventaja: {named('disadvantage')}</p>
      {cancelled.length > 0 && <p className="text-gold-500">⚠ Se anulan: {cancelled.map((r) => r.name).join(', ')}. Tirarás normal.</p>}
      {repeated.length > 0 && <p className="text-gold-500">⚠ Repetidas: {repeated.map((r) => r.name).join(', ')}. Tenerla dos veces no suma más.</p>}
    </div>
  );
}

/** Todas las pericias de un personaje: cuánto suma y en cuáles tira con ventaja o desventaja */
export function ProficiencySheet({ character, stats }: { character: Character; stats?: CoreStats }) {
  const sources = useEdgeSources()(character);
  const proficiencies = useProficiencies();
  return (
    <ul aria-label="Pericias" className="grid sm:grid-cols-2 gap-x-6 text-sm">
      {proficiencies.map((p) => {
        const { edge, reason } = edgeOn(sources, p.id);
        const key = p.stat as keyof CoreStats;
        const modifier = character.modifiers && !stats ? character.modifiers[key] : abilityModifier((stats ?? character)[key]);
        return (
          <li key={p.id} title={[p.description, reason].filter(Boolean).join(' ')} className="flex items-baseline justify-between gap-2 border-b border-stone-800 py-1">
            <span className="text-parchment-300">{p.name} <span className="text-xs text-parchment-700">{STAT_FULL_NAMES[p.stat]}</span></span>
            <span className="whitespace-nowrap">
              {edge ? <span className={`text-xs mr-2 ${EDGE_COLORS[edge]}`}>{EDGE_LABELS[edge]}</span> : reason && <span className="text-xs mr-2 text-parchment-700">se anulan</span>}
              <span className="font-mono text-parchment-100">{formatModifier(modifier)}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Las opciones de un desplegable: las pericias de cada atributo y, al final, el atributo solo */
export function CheckOptions() {
  const proficiencies = useProficiencies();
  return (
    <>
      {Object.entries(STAT_FULL_NAMES).map(([stat, name]) => (
        <optgroup key={stat} label={name}>
          {proficiencies.filter((p) => p.stat === stat).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value={stat}>Solo {name}</option>
        </optgroup>
      ))}
    </>
  );
}
