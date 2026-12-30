'use client';

import { useCatalog } from '@/hooks/useCatalog';
import { BARE_MAP, BattleMap, FLOOR, Terrain, isBare } from '@/lib/terrain';
import { TerrainTile } from '@/components/shared/TerrainTile';

interface TerrainPickerProps {
  rows: string[];
  onChange: (rows: string[]) => void;
  /** Con qué se pinta al tocar una casilla; null = no se está pintando */
  brush: string | null;
  onBrush: (symbol: string | null) => void;
}

/** Elegir un mapa hecho y con qué pintar encima. Las casillas las toca quien lo usa, en su mapa */
export function TerrainPicker({ rows, onChange, brush, onBrush }: TerrainPickerProps) {
  const kinds = useCatalog<Terrain>('terrain');
  const maps = useCatalog<BattleMap>('maps');
  const chosen = maps.find((m) => m.rows.join() === rows.join());
  const painted = !chosen && !isBare(rows);
  const brushStyle = (on: boolean) => `flex items-center gap-1 px-2 py-1 rounded-sm border text-xs ${on ? 'border-gold-500 bg-stone-800 text-gold-500' : 'border-stone-600 text-parchment-300 hover:border-stone-500'}`;

  return (
    <div className="space-y-2">
      <label className="flex flex-wrap items-center gap-2 text-sm text-parchment-500">
        Mapa
        <select
          value={chosen?.id ?? (painted ? 'painted' : '')}
          onChange={(e) => onChange(maps.find((m) => m.id === e.target.value)?.rows ?? BARE_MAP)}
          className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-parchment-100"
        >
          <option value="">Campo abierto</option>
          {painted && <option value="painted">Pintado por ti</option>}
          {maps.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      {chosen && <p className="text-xs text-parchment-700">{chosen.description}</p>}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Pintar terreno">
        <span className="text-xs text-parchment-500">Pintar:</span>
        {kinds.map((kind) => (
          <button key={kind.id} type="button" aria-pressed={brush === kind.symbol} onClick={() => onBrush(brush === kind.symbol ? null : kind.symbol)} className={brushStyle(brush === kind.symbol)}>
            <TerrainTile terrain={kind} className="w-4 h-4 rounded-sm" />{kind.name}
          </button>
        ))}
        <button type="button" aria-pressed={brush === FLOOR} onClick={() => onBrush(brush === FLOOR ? null : FLOOR)} className={brushStyle(brush === FLOOR)}>Borrar</button>
      </div>
    </div>
  );
}
