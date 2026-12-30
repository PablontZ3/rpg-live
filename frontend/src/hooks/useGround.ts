import { useMemo } from 'react';
import { useCatalog } from './useCatalog';
import { Floor, Ground, Terrain } from '@/lib/terrain';

/** El terreno de un combate, listo para preguntarle. Sin filas, todo es suelo llano. `floorId` solo hace falta para dibujarlo */
export function useGround(rows?: string[] | null, floorId?: string | null): Ground {
  const kinds = useCatalog<Terrain>('terrain');
  const floor = useCatalog<Floor>('floors').find((f) => f.id === floorId);
  return useMemo(() => new Ground(rows ?? null, kinds, floor), [rows, kinds, floor]);
}
