import { useEffect, useMemo, useState } from 'react';
import { useCatalog } from '@/hooks/useCatalog';
import { api } from '@/lib/api';
import { OwnPlace, WorldData } from '@/lib/world';

const NONE: OwnPlace[] = [];

/** Los lugares que han puesto los másteres y ve esta campaña. Se piden otra vez al cambiar `key`; sin campaña, no se piden */
export function usePlaces(campaignId: string | undefined, token: string | null, key: string): OwnPlace[] {
  const [places, setPlaces] = useState(NONE);
  useEffect(() => {
    if (!campaignId || !token) return;
    let current = true;
    api.getPlaces(campaignId, token).then((found) => current && setPlaces(found)).catch(() => {}); // sin ellos, el mapa sirve igual
    return () => { current = false; };
  }, [campaignId, token, key]);
  return places;
}

/** El mapa del mundo con esos lugares puestos */
export function useWorld(places: OwnPlace[] = NONE): WorldData | undefined {
  const [world] = useCatalog<WorldData>('world');
  return useMemo(() => world && (places.length === 0 ? world : { ...world, places: [...world.places, ...places] }), [world, places]);
}
