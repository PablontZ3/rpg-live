'use client';

import { LoadingText } from '@/components/shared/Working';
import { useEffect, useState } from 'react';
import { AudienceSelect } from '@/components/shared/AudienceSelect';
import { Audience } from '@/lib/scenes';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { shopOffers } from '@/lib/economy';
import { ShopsHere, Whereabouts } from '@/lib/types';

interface ShopControlProps {
  campaignId: string;
  openShopId: string | null;
  /** Con el grupo separado, en qué escena está la que hay abierta; null = en las dos */
  audience: 'main' | 'apart' | null;
  /** Nombre de la otra escena, o null si el grupo está junto */
  scene: string | null;
  position: Whereabouts | null;
  itemTemplates: any[];
  token: string;
  onChanged: () => void;
}

/** El grupo llega a un sitio con tienda: el máster la abre, y la cierra cuando se van */
export function ShopControl({ campaignId, openShopId, audience, scene, position, itemTemplates, token, onChanged }: ShopControlProps) {
  const [shops, setShops] = useState<ShopsHere | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null); // null = la que esté abierta
  const [nextAudience, setNextAudience] = useState<Audience>('main'); // para la que se vaya a abrir
  const { run, busy, notice } = useAction(onChanged);
  const spot = position && `${position.x},${position.y}`;

  // Lo que venden depende de dónde están
  useEffect(() => {
    let current = true;
    setPickedId(null);
    api.getShops(campaignId, token).then((found) => { if (current) { setShops(found); setLoadError(null); } }, (err) => current && setLoadError(err.message));
    return () => { current = false; };
  }, [campaignId, token, spot]);

  if (loadError) return <p className="text-sm text-ember-400">{loadError}</p>;
  if (!shops) return <LoadingText text="Cargando tiendas…" className="text-sm" />;

  const setShop = (shopId: string | null, to?: Audience) => run(() => api.setShop(campaignId, shopId, token, to));
  const all = [...shops.here, ...shops.others];
  const open = all.find((s) => s.id === openShopId);
  const openTo: Audience = audience ?? 'all';
  const picked = all.find((s) => s.id === pickedId) ?? open;
  const stock = picked ? shopOffers(picked, itemTemplates) : [];
  const options = (list: typeof all) => list.map((shop) => <option key={shop.id} value={shop.id}>{shop.name}{shop.kind && ` · ${shop.kind}`}{shop.id === openShopId && ' (abierta)'}</option>);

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
      {position
        ? shops.market && <p className="text-sm text-parchment-500">Lo típico de aquí, más barato: <span className="text-parchment-300">{shops.market}</span></p>
        : <p className="text-sm text-parchment-500">Coloca al grupo en «Mundo» y saldrán las tiendas de esa ciudad, con lo que se vende allí.</p>}
      {scene && (
        <label className="flex flex-wrap items-center gap-2 text-sm text-parchment-500">
          La tienda le sale
          <AudienceSelect scene={scene} value={open ? openTo : nextAudience} onChange={(to) => (open ? setShop(open.id, to) : setNextAudience(to))} />
        </label>
      )}
      {notice}
      <div className="flex flex-wrap gap-2">
        <select value={picked?.id ?? ''} onChange={(e) => setPickedId(e.target.value)} aria-label="Tienda" className="flex-1 min-w-[12rem] bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm">
          {!picked && <option value="">Elige una tienda…</option>}
          {shops.here.length > 0 && <optgroup label={`En ${shops.place}`}>{options(shops.here)}</optgroup>}
          {shops.here.length > 0 ? <optgroup label="Otras, si la historia las pide">{options(shops.others)}</optgroup> : options(shops.others)}
        </select>
        {picked && picked.id !== open?.id && (
          <button onClick={() => setShop(picked.id, scene ? (open ? openTo : nextAudience) : undefined)} disabled={busy} className="btn-primary text-sm disabled:opacity-40">{open ? 'Cambiar a esta' : 'Abrir tienda'}</button>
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
                  <span className="text-parchment-300">{item.name}{item.isLocal && <span className="text-gold-500"> · de aquí</span>}</span>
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
