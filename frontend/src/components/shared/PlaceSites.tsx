'use client';

import { ReactNode } from 'react';
import { Fold } from '@/components/shared/Fold';
import { useCatalog } from '@/hooks/useCatalog';
import { Site } from '@/lib/world';

interface PlaceSitesProps {
  placeId: string;
  title: string;
  /** El máster ve también los escondidos; a los demás no se les enseñan */
  isMaster?: boolean;
  /** Los botones de cada sitio, si se puede hacer algo con él */
  actions?: (site: Site) => ReactNode;
}

/** Los sitios que hay dentro de una ciudad o un pueblo. Donde no hay ninguno, nada */
export function PlaceSites({ placeId, title, isMaster = false, actions }: PlaceSitesProps) {
  const sites = useCatalog<Site>('sites').filter((site) => site.place === placeId && (isMaster || !site.hidden));
  if (sites.length === 0) return null;
  return (
    <Fold title={title} count={sites.length}>
      <ul className="grid gap-2 lg:grid-cols-2">
        {sites.map((site) => (
          <li key={site.id} className="border border-stone-700 rounded-sm p-2 text-sm space-y-1">
            <p className="text-parchment-100">{site.name} <span className="text-xs text-parchment-700">{site.kind.toLowerCase()}{site.shop && ', se puede comprar'}{site.hidden && ', solo lo ves tú'}</span></p>
            <p className="text-parchment-500">{site.text}</p>
            {actions && <div className="flex flex-wrap gap-2">{actions(site)}</div>}
          </li>
        ))}
      </ul>
    </Fold>
  );
}
