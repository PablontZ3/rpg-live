import { useCallback, useEffect, useState } from 'react';
import { loadCatalog } from '@/hooks/useCatalog';
import { buildCompendium, COMPENDIUM_FILES, CompendiumData, Entry } from '@/lib/compendium';

let built: Entry[] | null = null;

/** Los catálogos de la guía. No se descargan hasta que hacen falta (`wanted`) */
export function useCompendium(wanted: boolean) {
  const [entries, setEntries] = useState<Entry[] | null>(built);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    Promise.all(COMPENDIUM_FILES.map(loadCatalog))
      .then((files) => {
        built ??= buildCompendium(Object.fromEntries(COMPENDIUM_FILES.map((name, i) => [name, files[i]])) as CompendiumData);
        setEntries(built);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => { if (wanted && !built) load(); }, [wanted, load]);
  return { entries, failed, retry: load };
}
