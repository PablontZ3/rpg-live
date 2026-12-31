'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useCatalog } from '@/hooks/useCatalog';
import { useOnce } from '@/hooks/useOnce';
import { BattleMap, MapPlace, MapZone, SceneMap, isBare } from '@/lib/terrain';
import { ErrorNotice } from '@/components/shared/Notices';

interface MapGeneratorProps {
  rows: string[];
  onChange: (rows: string[], floor: string, site: { zone: string; place: string }) => void;
  /** El de la escena de una aventura o el de donde está el grupo: de entrada se propone su zona y su sitio */
  sceneMap?: SceneMap;
  /** Si el grupo está en el mapa del mundo: cada zona y sitio tienen ahí un mapa, siempre el mismo */
  campaignId?: string;
  token: string;
}

const SELECT = 'mt-1 w-full bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm text-parchment-100';

/** Un mapa nuevo según dónde esté el grupo: la zona pone el terreno y el sitio, el tamaño y las paredes */
export function MapGenerator({ rows, onChange, sceneMap, campaignId, token }: MapGeneratorProps) {
  const zones = useCatalog<MapZone>('zones');
  const places = useCatalog<MapPlace>('places');
  const maps = useCatalog<BattleMap>('maps');
  const [zoneId, setZoneId] = useState(sceneMap?.zone ?? '');
  const [placeId, setPlaceId] = useState(sceneMap?.place ?? '');
  const [made, setMade] = useState<{ rows: string[]; from: string } | null>(campaignId && sceneMap ? { rows: sceneMap.rows, from: `${sceneMap.zone}/${sceneMap.place}` } : null); // el último generado
  const [error, setError] = useState<string | null>(null);
  const once = useOnce();
  const zone = zones.find((z) => z.id === zoneId) ?? zones[0];
  const place = places.find((p) => p.id === placeId) ?? places[0];
  if (!zone || !place) return null;

  const from = `${zone.id}/${place.id}`;
  const isShown = !!made && made.rows.join() === rows.join();
  const isPainted = !isShown && !isBare(rows) && ![...maps, ...(sceneMap ? [sceneMap] : [])].some((m) => m.rows.join() === rows.join());

  const isAgain = made?.from === from && (isShown || isPainted);

  const generate = () => once(async () => {
    if (isPainted && !confirm('Perderás lo que has pintado en este mapa. ¿Generar otro?')) return;
    setError(null);
    try {
      const site = { zone: zone.id, place: place.id };
      const map = campaignId && !isAgain
        ? await api.getBattlefield(campaignId, token, site)
        : await api.generateMap(zone.id, place.id, crypto.getRandomValues(new Uint32Array(2)).join('-'), token);
      setMade({ rows: map.rows, from });
      onChange(map.rows, map.floor ?? '', site);
    } catch (err: any) {
      setError(err.message);
    }
  });

  return (
    <div className="border border-stone-700 rounded-sm p-3 space-y-2">
      <p className="text-sm text-parchment-300">Generar un mapa según el lugar</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-parchment-500">
          Zona
          <select value={zone.id} onChange={(e) => setZoneId(e.target.value)} className={SELECT}>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-parchment-500">
          Sitio
          <select value={place.id} onChange={(e) => setPlaceId(e.target.value)} className={SELECT}>
            {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-parchment-700">
        {place.zoneShare > 0 && <><strong className="text-parchment-500">{zone.name}:</strong> {zone.description}{' '}</>}
        <strong className="text-parchment-500">{place.name} ({place.width}×{place.height}):</strong> {place.description}
      </p>
      <button type="button" onClick={generate} className="btn-secondary text-sm">{isAgain ? 'Otro mapa' : 'Generar mapa'}</button>
      <ErrorNotice message={error} onClose={() => setError(null)} />
    </div>
  );
}
