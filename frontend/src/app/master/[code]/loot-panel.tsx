'use client';

import { ReactNode, useCallback, useEffect, useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { localizeName } from '@/lib/stats';

interface PendingLoot {
  combatId: string;
  gold: number;
  items: { itemId: string; quantity: number }[];
}

interface Person {
  id: string;
  name: string;
  here: boolean;
}

interface LootPanelProps {
  campaignId: string;
  characters: Person[];
  itemTemplates: any[];
  token: string;
  combatId?: string; // al acabar uno puede haber botín nuevo
  onChanged: () => void;
}

type Rest = 'short' | 'long';

/** Botín de cada victoria, hasta que el máster lo reparte. Lo que suelta cada enemigo está en backend/content/loot.json */
export function LootPanel({ campaignId, characters, itemTemplates, token, combatId, onChanged }: LootPanelProps) {
  const [pending, setPending] = useState<PendingLoot[]>([]);
  const load = useCallback(() => { api.getLoot(campaignId, token).then((l: any) => setPending(l)).catch(() => {}); }, [campaignId, token]);
  useEffect(load, [load, combatId]);
  const [rest, setRest] = useState<Rest | ''>(''); // se recuerda para la próxima victoria
  const { run, busy, notice } = useAction(() => { load(); onChanged(); });

  /** Reparte y, si se ha elegido, descansan: así no hay que ir después a «Jugadores» */
  async function share(loot: PendingLoot, shares: any[]) {
    const given: any = await api.distributeLoot(campaignId, loot.combatId, shares, token);
    if (!rest || combatId) return given;
    try {
      const { message } = await api.rest(campaignId, rest, token);
      return { message: `${given?.message ?? 'Botín repartido.'} ${message}` };
    } catch (err: any) {
      throw new Error(`Botín repartido, pero no han podido descansar: ${err.message}`);
    } finally {
      load();
    }
  }

  // Fuera de las pestañas del móvil: tras ganar se ve sin buscarlo
  if (pending.length === 0) return <div className="lg:col-span-3 empty:hidden">{notice}</div>;
  return (
    <section aria-label="Botín por repartir" className="lg:col-span-3 panel p-4 border-gold-500 space-y-3">
      <h2 className="text-gold-500">Botín por repartir</h2>
      {notice}
      {pending.map((loot) => (
        <LootShares key={loot.combatId} loot={loot} characters={characters} itemTemplates={itemTemplates} busy={busy} onShare={(shares) => run(() => share(loot, shares))}>
          {!combatId && (
            <label className="flex flex-wrap items-center gap-2 text-parchment-500">Y después
              <select value={rest} onChange={(e) => setRest(e.target.value as Rest | '')} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1">
                <option value="">seguir sin descansar</option>
                <option value="short">descanso corto</option>
                <option value="long">descanso largo</option>
              </select>
            </label>
          )}
        </LootShares>
      ))}
    </section>
  );
}

/** Propone un reparto a partes iguales entre quienes están; el máster lo cambia antes de darlo */
function LootShares({ loot, characters, itemTemplates, busy, onShare, children }: { children?: ReactNode; loot: PendingLoot; characters: Person[]; itemTemplates: any[]; busy: boolean; onShare: (shares: any[]) => void }) {
  const units = loot.items.flatMap((i) => Array.from({ length: i.quantity }, () => i.itemId));
  const here = characters.filter((c) => c.here);
  const receivers = here.length > 0 ? here : characters;
  const [gold, setGold] = useState<Record<string, string>>(() => {
    const each = Math.floor(loot.gold / (receivers.length || 1));
    return Object.fromEntries(receivers.map((c, i) => [c.id, String(each + (i < loot.gold - each * receivers.length ? 1 : 0))]));
  });
  const [owners, setOwners] = useState<string[]>(() => units.map((_, i) => receivers[i % (receivers.length || 1)]?.id ?? ''));

  const goldOf = (id: string) => Math.max(0, parseInt(gold[id] ?? '', 10) || 0);
  const left = loot.gold - characters.reduce((sum, c) => sum + goldOf(c.id), 0);

  function share() {
    const forgotten = [...(left > 0 ? [`${left} de oro`] : []), ...units.filter((_, i) => !owners[i]).map((id) => localizeName(itemTemplates, id))];
    if (forgotten.length > 0 && !confirm(`Nadie se lleva: ${forgotten.join(', ')}. Se perderá. ¿Repartir así?`)) return;
    onShare(characters.map((c) => ({
      characterId: c.id,
      gold: goldOf(c.id),
      items: loot.items
        .map(({ itemId }) => ({ itemId, quantity: units.filter((id, i) => id === itemId && owners[i] === c.id).length }))
        .filter((i) => i.quantity > 0),
    })));
  }

  return (
    <div className="max-w-2xl space-y-3 text-sm">
      {loot.gold > 0 && (
        <div className="space-y-2">
          <p className="text-parchment-300">{loot.gold} de oro{left !== 0 && <span className={left < 0 ? 'text-ember-400' : 'text-parchment-700'}>{left < 0 ? ` · te pasas en ${-left}` : ` · quedan ${left}`}</span>}</p>
          {characters.map((c) => (
            <label key={c.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words">{c.name}{!c.here && <span className="text-xs text-parchment-700"> (sin conexión)</span>}</span>
              <input type="number" min={0} inputMode="numeric" aria-label={`Oro para ${c.name}`} value={gold[c.id] ?? ''} placeholder="0" onChange={(e) => setGold({ ...gold, [c.id]: e.target.value })} className="w-20 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-right" />
            </label>
          ))}
        </div>
      )}
      {units.map((itemId, i) => (
        <label key={i} className="flex items-center justify-between gap-2">
          <span className="min-w-0 break-words text-parchment-100">{localizeName(itemTemplates, itemId)}</span>
          <select aria-label={`Para quién: ${localizeName(itemTemplates, itemId)}`} value={owners[i]} onChange={(e) => setOwners(owners.map((o, j) => (j === i ? e.target.value : o)))} className="max-w-[50%] bg-stone-800 border border-stone-600 rounded-sm px-2 py-1">
            <option value="">Nadie</option>
            {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      ))}
      {children}
      <div className="flex flex-wrap gap-2">
        <button onClick={share} disabled={busy || left < 0} className="btn-primary text-sm disabled:opacity-40">Repartir</button>
        <button onClick={() => confirm('¿Dejar el botín? No se podrá recuperar.') && onShare([])} disabled={busy} className="btn-secondary text-sm disabled:opacity-40">Dejarlo</button>
      </div>
    </div>
  );
}
