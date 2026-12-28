'use client';

import { useEffect, useState } from 'react';
import { CraftingUse } from '@/components/shared/CraftingUse';
import { ItemComparisonLine } from '@/components/shared/ItemComparisonLine';
import { ItemStatsLine } from '@/components/shared/ItemStatsLine';
import { useQuantity } from '@/components/shared/QuantityInput';
import { useAction } from '@/hooks/useAction';
import { useCatalog } from '@/hooks/useCatalog';
import { api } from '@/lib/api';
import { itemDefinition, sellPrice } from '@/lib/economy';
import { ItemComparison, compareWithWorn, weaponWarning } from '@/lib/itemComparison';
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
  const [category, setCategory] = useState<string | null>(null);
  const [statusTemplates, setStatusTemplates] = useState<any[]>([]);
  const { run, busy, notice } = useAction(onChanged);
  const klass = useCatalog('classes').find((c) => c.id === character.classId);

  useEffect(() => {
    api.getContent('status_effects').then(setStatusTemplates as any).catch(() => {});
  }, []);
  useEffect(() => setCategory(null), [shop.id]);

  const stock = itemTemplates.filter((t) => shop.itemIds.includes(t.id));
  const categories = [...new Set(stock.map((t) => t.category))];
  const visible = stock.filter((t) => !category || t.category === category).sort((a, b) => a.price - b.price);

  const loose = (character.inventory ?? []).filter((i: any) => !i.equippedSlot);
  const sellable = loose
    .map((item: any) => ({ item, def: itemDefinition(item, itemTemplates) }))
    .filter(({ def }: any) => sellPrice(def) !== null);

  const tabClass = (active: boolean) => `px-3 py-1 rounded-sm border text-sm ${active ? 'border-gold-500 text-gold-500 bg-stone-800' : 'border-stone-700 text-parchment-700'}`;

  return (
    <div data-tour="shop" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-xl text-gold-500">{shop.name}</h2>
          {shop.description && <p className="text-sm italic text-parchment-500">{shop.description}</p>}
        </div>
        <p className="font-mono text-gold-500 border border-gold-600 rounded-sm px-3 py-1">Tienes {character.gold} oro</p>
      </div>

      {notice}

      <div className="flex gap-2">
        <button onClick={() => setMode('buy')} aria-pressed={mode === 'buy'} className={tabClass(mode === 'buy')}>Comprar</button>
        <button onClick={() => setMode('sell')} aria-pressed={mode === 'sell'} className={tabClass(mode === 'sell')}>Vender</button>
      </div>

      {mode === 'buy' && (
        <>
          {categories.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {[null, ...categories].map((c) => (
                <button key={c ?? 'todo'} onClick={() => setCategory(c)} aria-pressed={category === c} className={`text-xs px-2 py-1 rounded-sm border ${category === c ? 'border-arcane-500 text-arcane-400' : 'border-stone-700 text-parchment-700'}`}>
                  {c ?? 'Todo'}
                </button>
              ))}
            </div>
          )}
          <ul className="grid gap-2 lg:grid-cols-2">
            {visible.map((def) => (
              <TradeRow
                key={def.id}
                def={def}
                itemTemplates={itemTemplates}
                statusTemplates={statusTemplates}
                unitPrice={def.price}
                gold={character.gold}
                comparison={compareWithWorn(def, character.inventory ?? [], itemTemplates)}
                warning={weaponWarning(def, character, klass)}
                verb="Comprar"
                busy={busy}
                onTrade={(quantity) => run(() => api.buyItem(campaignId, { itemId: def.id, quantity }, token))}
              />
            ))}
          </ul>
          {stock.length === 0 && <p className="text-sm text-parchment-700">Hoy no queda nada en los estantes.</p>}
        </>
      )}

      {mode === 'sell' && (
        <>
          <p className="text-xs text-parchment-700">Para vender algo que llevas puesto, quítatelo antes en el inventario.</p>
          <ul className="grid gap-2 lg:grid-cols-2">
            {sellable.map(({ item, def }: any) => (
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
          </ul>
          {sellable.length === 0 && <p className="text-sm text-parchment-700">No llevas nada en la mochila que puedas vender.</p>}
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
  const total = unitPrice * quantity;
  const tooExpensive = total > gold;

  return (
    <li className="border border-stone-700 rounded-sm p-3 flex flex-col gap-2">
      <div className="flex justify-between gap-3">
        <p className="text-parchment-100">{def.name}{owned && owned > 1 ? ` ×${owned}` : ''}</p>
        <p className="font-mono text-sm text-gold-500 whitespace-nowrap">{unitPrice} oro</p>
      </div>
      {def.description && <p className="text-xs text-parchment-700">{def.description}</p>}
      <ItemStatsLine def={def} statusTemplates={statusTemplates} />
      <CraftingUse itemId={def.id} itemTemplates={itemTemplates} />
      {comparison && <ItemComparisonLine comparison={comparison} />}
      {warning && <p className="text-xs text-gold-500">⚠ {warning}</p>}
      <div className="flex items-center justify-end gap-2 text-xs mt-auto">
        {!error && tooExpensive && <span className="text-ember-400">Te faltan {total - gold} de oro</span>}
        {owned !== 1 && input(`Cantidad de ${def.name}`)}
        <button onClick={() => { onTrade(quantity); reset(); }} disabled={busy || tooExpensive || !!error} className="btn-primary px-3 py-1 disabled:opacity-40">
          {verb}{!error && quantity > 1 ? ` por ${total}` : ''}
        </button>
      </div>
    </li>
  );
}
