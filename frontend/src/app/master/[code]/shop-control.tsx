'use client';

import { LoadingText } from '@/components/shared/Working';
import { useEffect, useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { Shop } from '@/lib/types';

interface ShopControlProps {
  campaignId: string;
  openShopId: string | null;
  itemTemplates: any[];
  token: string;
  onChanged: () => void;
}

/** El grupo llega a un sitio con tienda: el máster la abre, y la cierra cuando se van */
export function ShopControl({ campaignId, openShopId, itemTemplates, token, onChanged }: ShopControlProps) {
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const { run, busy, notice } = useAction(onChanged);

  useEffect(() => {
    api.getShops().then(setShops).catch((err) => setLoadError(err.message));
  }, []);

  if (loadError) return <p className="text-sm text-ember-400">{loadError}</p>;
  if (!shops) return <LoadingText text="Cargando tiendas…" className="text-sm" />;

  const setShop = (shopId: string | null) => run(() => api.setShop(campaignId, shopId, token));

  return (
    <div className="space-y-3">
      <p className="text-sm text-parchment-500">
        {openShopId ? 'Los jugadores pueden comprar y vender ahora. Ciérrala cuando el grupo se vaya.' : 'Cuando el grupo llegue a un sitio con tienda, ábrela: a los jugadores les aparecerá para comprar y vender.'}
      </p>
      {notice}
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 items-start">
        {shops.map((shop) => {
          const isOpen = shop.id === openShopId;
          const stock = itemTemplates.filter((t) => shop.itemIds.includes(t.id)).sort((a, b) => a.price - b.price);
          return (
            <li key={shop.id} className={`border rounded-sm p-3 space-y-2 ${isOpen ? 'border-gold-500 bg-stone-800' : 'border-stone-700'}`}>
              <p className="text-parchment-100">{shop.name}{isOpen && <span className="text-xs text-gold-500 font-mono"> · abierta</span>}</p>
              {shop.description && <p className="text-xs text-parchment-700">{shop.description}</p>}
              <div className="flex flex-wrap gap-2 text-xs">
                <button onClick={() => setShop(isOpen ? null : shop.id)} disabled={busy} className={`px-3 py-1 disabled:opacity-40 ${isOpen ? 'btn-secondary' : 'btn-primary'}`}>
                  {isOpen ? 'Cerrar tienda' : openShopId ? 'Cambiar a esta' : 'Abrir tienda'}
                </button>
                <button onClick={() => setExpanded(expanded === shop.id ? null : shop.id)} aria-expanded={expanded === shop.id} className="text-parchment-500 hover:text-gold-500">
                  {expanded === shop.id ? '▼' : '▶'} {stock.length} objetos
                </button>
              </div>
              {expanded === shop.id && (
                <ul className="text-xs font-mono max-h-48 overflow-y-auto space-y-1 border-t border-stone-700 pt-2">
                  {stock.map((item) => (
                    <li key={item.id} className="flex justify-between gap-2 pr-2">
                      <span className="text-parchment-300">{item.name}</span>
                      <span className="text-gold-500 whitespace-nowrap">{item.price} oro</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
