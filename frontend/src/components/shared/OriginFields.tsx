import { useMemo } from 'react';
import background from '@/assets/velmara.webp';
import { useCatalog } from '@/hooks/useCatalog';
import { Faith, optionGroups, useFaiths, useOrigins } from '@/lib/origins';
import { CharacterStyle } from '@/lib/types';
import { WorldData, territoryShapes } from '@/lib/world';

interface OriginFieldsProps {
  raceId: string;
  style: CharacterStyle;
  onChange: (style: CharacterStyle) => void;
}

/** De qué territorio viene y en qué cree. Solo historia */
export function OriginFields({ raceId, style, onChange }: OriginFieldsProps) {
  const origins = useOrigins();
  const faiths = useFaiths();
  const origin = origins.find((o) => o.id === style.originId);

  return (
    <div className="grid sm:grid-cols-2 gap-4 items-start">
      <OriginMap chosen={style.originId} onPick={(originId) => onChange({ ...style, originId })} />
      <div className="space-y-4 min-w-0">
        <Choice
          label="Origen"
          entries={origins}
          groups={optionGroups(origins, { label: 'Tierra de los tuyos', fits: (o) => !!o.races?.includes(raceId) })}
          value={style.originId}
          onChange={(originId) => onChange({ ...style, originId })}
        />
        <Choice
          label="Fe"
          entries={faiths}
          groups={optionGroups(faiths, { label: `Lo habitual en ${origin?.name}`, fits: (f) => !!origin?.faiths.includes(f.id) })}
          value={style.faithId}
          onChange={(faithId) => onChange({ ...style, faithId })}
        />
      </div>
    </div>
  );
}

function Choice({ label, entries, groups, value, onChange }: { label: string; entries: Faith[]; groups: [string, Faith[]][]; value: string | null; onChange: (id: string | null) => void }) {
  const chosen = entries.find((e) => e.id === value);
  return (
    <div>
      <label className="block">
        <span className="block text-sm text-parchment-300 mb-2">{label}</span>
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm">
          <option value="">Sin decidir</option>
          {groups.map(([group, options]) => (
            <optgroup key={group} label={group}>
              {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      {chosen && <p className="text-sm text-parchment-500 mt-2">{chosen.description}</p>}
    </div>
  );
}

/** El mapa entero, para tocar un territorio. Con el teclado se elige en el desplegable, que tiene los mismos */
function OriginMap({ chosen, onPick }: { chosen: string | null; onPick: (id: string) => void }) {
  const [world] = useCatalog<WorldData>('world');
  const shapes = useMemo(() => (world ? territoryShapes(world) : null), [world]);
  const territory = world?.territories.find((t) => t.id === chosen);

  return (
    <div>
      <div className="aspect-[3/2] overflow-hidden rounded-sm border border-stone-700 bg-[#7ea0ac]">
        {world && shapes && (
          <svg viewBox={`0 0 ${world.width} ${world.height}`} aria-hidden="true" className="block w-full h-full font-display">
            <image href={background.src} width={world.width} height={world.height} preserveAspectRatio="none" />
            {world.territories.map(({ id, name }) => (
              <path
                key={id}
                d={shapes.get(id)}
                data-territory={id}
                onClick={() => onPick(id)}
                shapeRendering="crispEdges"
                className={`cursor-pointer ${id === chosen ? 'fill-gold-500/60' : 'fill-transparent hover:fill-gold-500/30'}`}
              >
                <title>{name}</title>
              </path>
            ))}
            {territory && (
              <text x={Math.min(Math.max(territory.label[0], 35), world.width - 35)} y={territory.label[1] + 3} fontSize={10} fontWeight={700} textAnchor="middle" fill="#f3ead2" stroke="#0f0e0c" strokeWidth={2.5} strokeLinejoin="round" paintOrder="stroke" pointerEvents="none">{territory.name}</text>
            )}
          </svg>
        )}
      </div>
      <p className="text-xs text-parchment-700 mt-1">Toca un territorio del mapa o búscalo en la lista.</p>
    </div>
  );
}
