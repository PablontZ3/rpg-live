'use client';

import { useState } from 'react';
import { ItemStatsLine } from '@/components/shared/ItemStatsLine';
import { useQuantity } from '@/components/shared/QuantityInput';
import { useAction } from '@/hooks/useAction';
import { useCatalog } from '@/hooks/useCatalog';
import { api } from '@/lib/api';
import { groupItems } from '@/lib/itemGroups';

const FIELD = 'bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm';

interface InventedItemProps {
  character: { id: string; name: string };
  itemTemplates: any[];
  token: string;
  onChanged: () => void;
}

/** Un objeto que no está en el catálogo: un recuerdo, una pista, o uno con nombre propio que funciona como otro */
export function InventedItem({ character, itemTemplates, token, onChanged }: InventedItemProps) {
  const statusTemplates = useCatalog('status_effects');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [baseId, setBaseId] = useState('');
  const [price, setPrice] = useState('');
  const { quantity, error, input, reset } = useQuantity();
  const { run, busy, notice } = useAction(onChanged);
  const useful = itemTemplates.filter((i) => i.equipable || i.usable);
  const sellPrice = Number(price || 0);
  const priceError = Number.isInteger(sellPrice) && sellPrice >= 0 && sellPrice <= 100_000 ? null : 'El precio va de 0 a 100000.';

  const give = () => run(async () => {
    await api.grantItem(character.id, { name, description, itemId: baseId || undefined, sellPrice, quantity }, token);
    setName('');
    setDescription('');
    setBaseId('');
    setPrice('');
    reset();
    return { message: `${character.name} ya tiene ${name.trim()}.` };
  });

  return (
    <div className="space-y-2">
      {notice}
      <input aria-label="Nombre del objeto inventado" placeholder="La llave de la barcaza" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={`${FIELD} w-full`} />
      <textarea aria-label="Descripción del objeto inventado" placeholder="Qué es o qué se nota al mirarlo (opcional)" maxLength={300} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={`${FIELD} w-full`} />
      <label className="flex flex-wrap items-center gap-2 text-sm text-parchment-500">
        Funciona como
        <select value={baseId} onChange={(e) => setBaseId(e.target.value)} className={`${FIELD} flex-1 min-w-[10rem] text-parchment-100`}>
          <option value="">Nada: es un recuerdo o una pista</option>
          {groupItems(useful, (i) => i).map(([group, items]) => (
            <optgroup key={group} label={group}>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>
          ))}
        </select>
      </label>
      {baseId && <ItemStatsLine def={itemTemplates.find((i) => i.id === baseId)} statusTemplates={statusTemplates} />}
      <div className="flex flex-wrap items-center gap-2 text-sm text-parchment-500">
        <label className="flex items-center gap-2">En la tienda le dan <input type="number" min={0} max={100000} placeholder="0" value={price} onChange={(e) => setPrice(e.target.value)} className={`${FIELD} w-20 text-center`} /> de oro</label>
        <span className="flex items-center gap-2">Cantidad {input('Cantidad del objeto inventado')}</span>
      </div>
      {priceError && <p role="alert" className="text-xs text-ember-400">{priceError}</p>}
      <button onClick={give} disabled={busy || !name.trim() || !!error || !!priceError} className="btn-secondary text-sm disabled:opacity-40">Dar objeto inventado</button>
    </div>
  );
}
