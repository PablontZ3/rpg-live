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
  const [pickedId, setPickedId] = useState<string | null>(null); // null = la que esté abierta
  const { run, busy, notice } = useAction(onChanged);

  useEffect(() => {
    api.getShops().then(setShops).catch((err) => setLoadError(err.message));
  }, []);

  if (loadError) return <p className="text-sm text-ember-400">{loadError}</p>;
  if (!shops) return <LoadingText text="Cargando tiendas…" className="text-sm" />;

  const setShop = (shopId: string | null) => run(() => api.setShop(campaignId, shopId, token));
  const open = shops.find((s) => s.id === openShopId);
  const picked = shops.find((s) => s.id === pickedId) ?? open;
  const stock = picked ? itemTemplates.filter((t) => picked.itemIds.includes(t.id)).sort((a, b) => a.price - b.price) : [];

  return (
    <div className="space-y-3">
      {open ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-gold-500 bg-stone-800 rounded-sm px-3 py-2">
          <p className="text-sm text-parchment-300">Abierta: <span className="text-gold-500">{open.name}</span>. Los jugadores pueden comprar y vender. Ciérrala cuando se vayan; si viajan por el mapa, se cierra sola.</p>
          <button onClick={() => { setPickedId(null); setShop(null); }} disabled={busy} className="btn-secondary px-3 py-1 text-sm disabled:opacity-40">Cerrar tienda</button>
        </div>
      ) : (
        <p className="text-sm text-parchment-500">Cuando el grupo llegue a un sitio con tienda, ábrela: a los jugadores les aparecerá para comprar y vender.</p>
      )}
      {notice}
      <div className="flex flex-wrap gap-2">
        <select value={picked?.id ?? ''} onChange={(e) => setPickedId(e.target.value)} aria-label="Tienda" className="flex-1 min-w-[12rem] bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm">
          {!picked && <option value="">Elige una tienda…</option>}
          {shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.name}{shop.id === openShopId && ' (abierta)'}</option>)}
        </select>
        {picked?.id !== open?.id && (
          <button onClick={() => setShop(picked!.id)} disabled={busy} className="btn-primary text-sm disabled:opacity-40">{open ? 'Cambiar a esta' : 'Abrir tienda'}</button>
        )}
      </div>
      {picked && (
        <div className="text-sm space-y-2">
          {picked.description && <p className="text-parchment-500">{picked.description}</p>}
          <details key={picked.id}>
            <summary className="cursor-pointer text-parchment-300">Ver sus {stock.length} objetos</summary>
            <ul className="mt-2 text-xs font-mono max-h-48 overflow-y-auto space-y-1 border-t border-stone-700 pt-2">
              {stock.map((item) => (
                <li key={item.id} className="flex justify-between gap-2 pr-2">
                  <span className="text-parchment-300">{item.name}</span>
                  <span className="text-gold-500 whitespace-nowrap">{item.price} oro</span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </div>
  );
}
