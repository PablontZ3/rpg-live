'use client';

import { useCatalog } from '@/hooks/useCatalog';
import { BARE_MAP, BattleMap, FLOOR, Floor, SceneMap, Terrain, bareMap, sameSize } from '@/lib/terrain';
import { TerrainTile } from '@/components/shared/TerrainTile';

interface TerrainPickerProps {
  rows: string[];
  onChange: (rows: string[]) => void;
  /** Con qué se pinta al tocar una casilla; null = no se está pintando */
  brush: string | null;
  onBrush: (symbol: string | null) => void;
  /** Antes de empezar vale un mapa de cualquier tamaño; en mitad del combate, solo del que hay */
  resizable?: boolean;
  /** Elegir también el suelo, que solo es dibujo */
  floor?: string;
  onFloor?: (floor: string) => void;
  /** El de la escena de una aventura, el primero de la lista */
  sceneMap?: SceneMap;
}

/** Elegir un mapa hecho y con qué pintar encima. Las casillas las toca quien lo usa, en su mapa */
export function TerrainPicker({ rows, onChange, brush, onBrush, resizable = false, floor = '', onFloor, sceneMap }: TerrainPickerProps) {
  const kinds = useCatalog<Terrain>('terrain');
  const ready = useCatalog<BattleMap>('maps').filter((m) => resizable || sameSize(m.rows, rows));
  const maps = sceneMap ? [{ ...sceneMap, id: 'scene', name: `${sceneMap.name} (${sceneMap.source ? `el de ${sceneMap.source}` : 'el de la escena'})` }, ...ready] : ready;
  const floors = useCatalog<Floor>('floors');
  const bare = resizable ? BARE_MAP : bareMap(rows[0].length, rows.length);
  const chosen = maps.find((m) => m.rows.join() === rows.join());
  const painted = !chosen && rows.join() !== bare.join();
  const brushStyle = (on: boolean) => `flex items-center gap-1 px-2 py-1 rounded-sm border text-xs ${on ? 'border-gold-500 bg-stone-800 text-gold-500' : 'border-stone-600 text-parchment-300 hover:border-stone-500'}`;

  return (
    <div className="space-y-2">
      <label className="flex flex-wrap items-center gap-2 text-sm text-parchment-500">
        Mapa
        <select
          value={chosen?.id ?? (painted ? 'painted' : '')}
          onChange={(e) => {
            const map = maps.find((m) => m.id === e.target.value);
            onChange(map?.rows ?? bare);
            if (map) onFloor?.(map.floor ?? '');
          }}
          className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-parchment-100"
        >
          <option value="">Llano, sin nada</option>
          {painted && <option value="painted">Generado o pintado</option>}
          {maps.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      {onFloor && (
        <label className="flex flex-wrap items-center gap-2 text-sm text-parchment-500">
          Suelo
          <select value={floor} onChange={(e) => onFloor(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-parchment-100">
            <option value="">Liso</option>
            {floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
      )}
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
