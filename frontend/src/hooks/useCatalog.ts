import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

// Cada icono en pantalla pide su catálogo: se descarga una sola vez
const pending = new Map<string, Promise<any[]>>();
const loaded = new Map<string, any[]>();
const EMPTY: any[] = [];

/** Lo mismo, para quien necesite saber si ha fallado */
export function loadCatalog(type: string): Promise<any[]> {
  let catalog = pending.get(type);
  if (!catalog) {
    catalog = (api.getContent(type) as Promise<any[]>).then((entries) => {
      loaded.set(type, entries);
      return entries;
    });
    catalog.catch(() => pending.delete(type)); // que lo reintente el siguiente que lo pida
    pending.set(type, catalog);
  }
  return catalog;
}

/** Un archivo de backend/content, compartido por todos los componentes; vacío mientras llega */
export function useCatalog<T = any>(type: string): T[] {
  const [entries, setEntries] = useState<T[]>(loaded.get(type) ?? EMPTY);
  useEffect(() => {
    let current = true;
    loadCatalog(type).then((all) => current && setEntries(all)).catch(() => {});
    return () => { current = false; };
  }, [type]);
  return entries;
}
