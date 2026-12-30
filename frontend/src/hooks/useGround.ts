import { useMemo } from 'react';
import { useCatalog } from './useCatalog';
import { Ground, Terrain } from '@/lib/terrain';

/** El terreno de un combate, listo para preguntarle. Sin filas, todo es suelo llano */
export function useGround(rows?: string[] | null): Ground {
  const kinds = useCatalog<Terrain>('terrain');
  return useMemo(() => new Ground(rows ?? null, kinds), [rows, kinds]);
}
