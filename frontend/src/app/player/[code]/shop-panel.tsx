'use client';

import { ReactNode, useEffect, useState } from 'react';
import { Fold } from '@/components/shared/Fold';
import { SearchBox } from '@/components/shared/SearchBox';
import { CraftingUse } from '@/components/shared/CraftingUse';
import { ItemComparisonLine } from '@/components/shared/ItemComparisonLine';
import { ItemStatsLine } from '@/components/shared/ItemStatsLine';
import { useQuantity } from '@/components/shared/QuantityInput';
import { useAction } from '@/hooks/useAction';
import { useCatalog } from '@/hooks/useCatalog';
import { api } from '@/lib/api';
import { itemDefinition, sellPrice, shopOffers } from '@/lib/economy';
import { ItemComparison, compareWithWorn, heavyWarning, isPureGain, weaponWarning } from '@/lib/itemComparison';
import { SHORT_LIST, groupItems } from '@/lib/itemGroups';
import { matches } from '@/lib/search';
import { Shop } from '@/lib/types';

interface ShopPanelProps {
  shop: Shop;
  campaignId: string;
  character: any;
  itemTemplates: any[];
  token: string;
  onChanged: () => void;
}

/** La tienda que el máster tiene abierta: comprar con el oro del personaje y vender lo que le sobra */
export function ShopPanel({ shop, campaignId, character, itemTemplates, token, onChanged }: ShopPanelProps) {
  const [mode, setMode] = useState<'buy' | 'sell'>('buy');
  const [query, setQuery] = useState('');
  const [onlyBetter, setOnlyBetter] = useState(false);
  const [statusTemplates, setStatusTemplates] = useState<any[]>([]);
  const { run, busy, notice } = useAction(onChanged);
  const klass = useCatalog('classes').find((c) => c.id === character.classId);

  useEffect(() => {
    api.getContent('status_effects').then(setStatusTemplates as any).catch(() => {});
  }, []);
  useEffect(() => { setQuery(''); setOnlyBetter(false); }, [shop.id]);

  const stock = shopOffers(shop, itemTemplates);
  const offers = stock
    .map((def) => ({ def, comparison: compareWithWorn(def, character.inventory ?? [], itemTemplates), warning: weaponWarning(def, character, klass) ?? heavyWarning(def, klass) }));
  const isBetter = ({ comparison, warning }: (typeof offers)[number]) => !!comparison && !warning && isPureGain(comparison);
  const visible = offers.filter((o) => matches(query, o.def.name, o.def.description) && (!onlyBetter || isBetter(o)));

  const loose = (character.inventory ?? []).filter((i: any) => !i.equippedSlot);
  const sellable = loose
    .map((item: any) => ({ item, def: itemDefinition(item, itemTemplates) }))
    .filter(({ def }: any) => sellPrice(def) !== null && matches(query, def.name, def.description));

  /** Por secciones plegadas, salvo si hay poco que enseñar o se está buscando algo */
  function sections<T>(list: T[], defOf: (entry: T) => any, row: (entry: T) => ReactNode) {
    const open = list.length <= SHORT_LIST || !!query.trim();
    return groupItems(list, defOf).map(([group, entries]) => (
      <Fold key={group} title={group} count={entries.length} open={open}>
        <ul className="grid gap-2 lg:grid-cols-2">{entries.map(row)}</ul>
      </Fold>
    ));
  }

  const tabClass = (active: boolean) => `px-3 py-1 rounded-sm border text-sm ${active ? 'border-gold-500 text-gold-500 bg-stone-800' : 'border-stone-700 text-parchment-700'}`;

  return (
    <div data-tour="shop" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-xl text-gold-500">{shop.name}</h2>
          {shop.kind && <p className="text-xs text-parchment-700">{shop.kind}</p>}
          {shop.description && <p className="text-sm italic text-parchment-500">{shop.description}</p>}
        </div>
        <p className="font-mono text-gold-500 border border-gold-600 rounded-sm px-3 py-1">Tienes {character.gold} oro</p>
      </div>

      {notice}

      <div className="flex gap-2">
        <button onClick={() => setMode('buy')} aria-pressed={mode === 'buy'} className={tabClass(mode === 'buy')}>Comprar</button>
        <button onClick={() => setMode('sell')} aria-pressed={mode === 'sell'} className={tabClass(mode === 'sell')}>Vender</button>
      </div>

      <SearchBox label={mode === 'buy' ? 'Buscar en la tienda' : 'Buscar en tu mochila'} value={query} onChange={setQuery} />

      {mode === 'buy' && (
        <>
          {shop.localIds.length > 0 && <p className="text-sm text-parchment-500">Lo marcado «de aquí» se hace en la región y sale más barato que en otras partes.</p>}
          {stock.some((def) => def.equipable) && (
            <label className="flex items-center gap-2 text-sm text-parchment-500">
              <input type="checkbox" checked={onlyBetter} onChange={(e) => setOnlyBetter(e.target.checked)} />
              Solo lo que mejora lo que llevo, sin perder nada
            </label>
          )}
          {sections(visible, (o) => o.def, ({ def, comparison, warning }) => (
            <TradeRow
              key={def.id}
              def={def}
              itemTemplates={itemTemplates}
              statusTemplates={statusTemplates}
              unitPrice={def.price}
              gold={character.gold}
              comparison={comparison}
              warning={warning}
              verb="Comprar"
              busy={busy}
              onTrade={(quantity) => run(() => api.buyItem(campaignId, { itemId: def.id, quantity }, token))}
            />
          ))}
          {visible.length === 0 && (
            <p className="text-sm text-parchment-700">{stock.length === 0 ? 'Hoy no queda nada en los estantes.' : onlyBetter ? 'Nada de aquí mejora lo que llevas sin perder algo a cambio.' : 'No hay nada con ese nombre.'}</p>
          )}
        </>
      )}

      {mode === 'sell' && (
        <>
          <p className="text-xs text-parchment-700">Para vender algo que llevas puesto, quítatelo antes en el inventario.</p>
          {sections(sellable, (s: any) => s.def, ({ item, def }: any) => (
            <TradeRow
              key={item.id}
              def={def}
              itemTemplates={itemTemplates}
              statusTemplates={statusTemplates}
              unitPrice={sellPrice(def)!}
              owned={item.quantity}
              verb="Vender"
              busy={busy}
              onTrade={(quantity) => run(() => api.sellItem(campaignId, { inventoryItemId: item.id, quantity }, token))}
            />
          ))}
          {sellable.length === 0 && <p className="text-sm text-parchment-700">{query.trim() ? 'No hay nada con ese nombre.' : 'No llevas nada en la mochila que puedas vender.'}</p>}
        </>
      )}
    </div>
  );
}

interface TradeRowProps {
  def: any;
  itemTemplates: any[];
  statusTemplates: any[];
  unitPrice: number;
  gold?: number; // al comprar: el oro que hay para pagar
  comparison?: ItemComparison | null; // al comprar: qué cambia frente a lo puesto
  warning?: string | null;
  owned?: number; // al vender: las unidades que se tienen
  verb: string;
  busy: boolean;
  onTrade: (quantity: number) => void;
}

function TradeRow({ def, itemTemplates, statusTemplates, unitPrice, gold = Infinity, comparison, warning, owned, verb, busy, onTrade }: TradeRowProps) {
  const { quantity, error, input, reset } = useQuantity(owned);
  const [showMore, setShowMore] = useState(false);
  const total = unitPrice * quantity;
  const tooExpensive = total > gold;

  return (
    <li className="border border-stone-700 rounded-sm p-3 flex flex-col gap-1">
      <button type="button" onClick={() => setShowMore(!showMore)} aria-expanded={showMore} className="flex justify-between gap-3 text-left">
        <span className="text-parchment-100">{def.name}{owned && owned > 1 ? ` ×${owned}` : ''}{def.isLocal && <span className="text-xs text-gold-500"> · de aquí</span>} <span aria-hidden className="text-xs text-parchment-700">{showMore ? '▼' : '▶'}</span></span>
        <span className="font-mono text-sm text-gold-500 whitespace-nowrap">{unitPrice} oro</span>
      </button>
      <ItemStatsLine def={def} statusTemplates={statusTemplates} />
      {comparison && <ItemComparisonLine comparison={comparison} />}
      {showMore && def.description && <p className="text-xs text-parchment-700">{def.description}</p>}
      {showMore && <CraftingUse itemId={def.id} itemTemplates={itemTemplates} />}
      {showMore && warning && <p className="text-xs text-gold-500">⚠ {warning}</p>}
      <div className="flex items-center justify-end gap-2 text-xs mt-auto">
        {!showMore && warning && <span className="text-gold-500 mr-auto">⚠ No va con tu clase</span>}
        {!error && tooExpensive && <span className="text-ember-400">Te faltan {total - gold} de oro</span>}
        {owned !== 1 && !def.equipable && input(`Cantidad de ${def.name}`)}
        <button onClick={() => { onTrade(quantity); reset(); }} disabled={busy || tooExpensive || !!error} className="btn-primary px-3 py-1 disabled:opacity-40">
          {verb}{!error && quantity > 1 ? ` por ${total}` : ''}
        </button>
      </div>
    </li>
  );
}
