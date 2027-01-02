'use client';

import { ReactNode, useCallback, useEffect, useState } from 'react';
import { Fold } from '@/components/shared/Fold';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { localizeName } from '@/lib/stats';

interface PendingLoot {
  combatId: string;
  isLost: boolean; // no es de una victoria: se lo quitaron al perder
  owners?: { characterId: string; gold: number }[]; // cuánto era de cada uno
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
  defeatId?: string | null; // al contar una derrota pueden haber perdido oro
  combatId?: string; // al acabar uno puede haber botín nuevo
  changedAt?: number; // el máster ha podido repartirlo desde otra ventana
  onChanged: () => void;
}

type Rest = 'short' | 'long';

/** Botín de cada victoria, hasta que el máster lo reparte. Lo que suelta cada enemigo está en backend/content/loot.json */
export function LootPanel({ campaignId, characters, itemTemplates, token, combatId, defeatId, changedAt, onChanged }: LootPanelProps) {
  const [pending, setPending] = useState<PendingLoot[]>([]);
  const load = useCallback(() => { api.getLoot(campaignId, token).then((l: any) => setPending(l)).catch(() => {}); }, [campaignId, token]);
  useEffect(load, [load, combatId, defeatId, changedAt]);
  const [rest, setRest] = useState<Rest | ''>(''); // se recuerda para la próxima victoria
  const { run, busy, notice, dismiss } = useAction(() => { load(); onChanged(); });
  useEffect(() => { if (combatId) dismiss(); }, [combatId]); // en el botín siguiente, el reparto anterior parecería el suyo

  /** Reparte y, si se ha elegido, descansan: así no hay que ir después a «Grupo» */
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

  // Fuera de las pestañas: tras ganar se ve sin buscarlo
  const won = pending.filter((loot) => !loot.isLost);
  const lost = pending.filter((loot) => loot.isLost);
  const stolen = lost.length > 0 && !combatId && ( // plegado: puede tardar varias sesiones en volver
    <Fold title={`Lo que les quitaron: ${lost.reduce((sum, loot) => sum + loot.gold, 0)} de oro`} className="lg:col-span-3">
      <div className="space-y-4">
        <p className="text-sm text-parchment-500">Devuélveselo cuando lo recuperen en la historia. Sale lo que perdió cada uno, y puedes cambiarlo.</p>
        {lost.map((loot) => <LootShares key={loot.combatId} loot={loot} characters={characters} itemTemplates={itemTemplates} busy={busy} onShare={(shares) => run(() => api.distributeLoot(campaignId, loot.combatId, shares, token))} />)}
      </div>
    </Fold>
  );
  if (won.length === 0) return <div className="lg:col-span-3 space-y-3 empty:hidden">{notice}{stolen}</div>;
  return <>
    {stolen}
    <section aria-label="Botín por repartir" className="lg:col-span-3 panel p-4 border-gold-500 space-y-3">
      <h2 className="text-gold-500">Botín por repartir</h2>
      {notice}
      {won.map((loot) => (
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
  </>;
}

/** Propone un reparto a partes iguales entre quienes están; el máster lo cambia antes de darlo */
function LootShares({ loot, characters, itemTemplates, busy, onShare, children }: { children?: ReactNode; loot: PendingLoot; characters: Person[]; itemTemplates: any[]; busy: boolean; onShare: (shares: any[]) => void }) {
  const units = loot.items.flatMap((i) => Array.from({ length: i.quantity }, () => i.itemId));
  const here = characters.filter((c) => c.here);
  const receivers = here.length > 0 ? here : characters;
  const [gold, setGold] = useState<Record<string, string>>(() => {
    if (loot.owners) return Object.fromEntries(loot.owners.map((o) => [o.characterId, String(o.gold)]));
    const each = Math.floor(loot.gold / (receivers.length || 1));
    return Object.fromEntries(receivers.map((c, i) => [c.id, String(each + (i < loot.gold - each * receivers.length ? 1 : 0))]));
  });
  const evenly = (count: number, from: number) => Array.from({ length: count }, (_, i) => receivers[(from + i) % (receivers.length || 1)]?.id ?? '');
  const [owners, setOwners] = useState<string[]>(() => evenly(units.length, 0));
  // Los iguales van en una sola línea: repartidos, todos para uno o de uno en uno
  const [modes, setModes] = useState<Record<string, 'split' | 'each'>>({});
  const stacks = loot.items.map((item, n) => ({ ...item, from: loot.items.slice(0, n).reduce((sum, i) => sum + i.quantity, 0) }));
  const setStack = ({ itemId, quantity, from }: (typeof stacks)[number], choice: string) => {
    setModes({ ...modes, [itemId]: choice === 'each' ? 'each' : 'split' });
    if (choice === 'each') return;
    const next = choice === 'split' ? evenly(quantity, from) : Array(quantity).fill(choice);
    setOwners(owners.map((o, i) => (i >= from && i < from + quantity ? next[i - from] : o)));
  };
  const people = <>
    <option value="">Nadie</option>
    {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
  </>;
  const countFor = (own: string[]) => characters.filter((c) => own.includes(c.id)).map((c) => `${c.name} ${own.filter((o) => o === c.id).length}`).join(' · ');

  const goldOf = (id: string) => Math.max(0, parseInt(gold[id] ?? '', 10) || 0);
  const left = loot.gold - characters.reduce((sum, c) => sum + goldOf(c.id), 0);

  function share() {
    const forgotten = [...(left > 0 ? [`${left} de oro`] : []), ...units.filter((_, i) => !owners[i]).map((id) => localizeName(itemTemplates, id))];
    if (forgotten.length > 0 && !confirm(`Nadie se lleva: ${forgotten.join(', ')}. Se perderá. ¿${loot.isLost ? 'Devolverlo' : 'Repartir'} así?`)) return;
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
      {stacks.map((stack) => {
        const { itemId, quantity, from } = stack;
        const name = localizeName(itemTemplates, itemId);
        const own = owners.slice(from, from + quantity);
        const each = modes[itemId] === 'each';
        const all = own.every((o) => o === own[0]); // una sola unidad, o todas para el mismo
        return (
          <div key={itemId} className="space-y-1">
            <label className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words text-parchment-100">{quantity > 1 && `${quantity} × `}{name}</span>
              <select aria-label={`Para quién: ${name}`} value={each ? 'each' : all ? own[0] : 'split'} onChange={(e) => setStack(stack, e.target.value)} className="max-w-[50%] bg-stone-800 border border-stone-600 rounded-sm px-2 py-1">
                {quantity > 1 && <><option value="split">Repartir</option><option value="each">Elegir uno a uno</option></>}
                {people}
              </select>
            </label>
            {each
              ? own.map((owner, n) => (
                <label key={n} className="flex items-center justify-between gap-2 pl-4 text-parchment-500">
                  <span>{name} {n + 1}</span>
                  <select aria-label={`Para quién: ${name} ${n + 1}`} value={owner} onChange={(e) => setOwners(owners.map((o, i) => (i === from + n ? e.target.value : o)))} className="max-w-[50%] bg-stone-800 border border-stone-600 rounded-sm px-2 py-1">{people}</select>
                </label>
              ))
              : !all && <p className="text-xs text-parchment-700">{countFor(own)}</p>}
          </div>
        );
      })}
      {children}
      <div className="flex flex-wrap gap-2">
        <button onClick={share} disabled={busy || left < 0} className="btn-primary text-sm disabled:opacity-40">{loot.isLost ? 'Devolver' : 'Repartir'}</button>
        <button onClick={() => confirm(`¿${loot.isLost ? 'Dar ese oro por perdido' : 'Dejar el botín'}? No se podrá recuperar.`) && onShare([])} disabled={busy} className="btn-secondary text-sm disabled:opacity-40">{loot.isLost ? 'Darlo por perdido' : 'Dejarlo'}</button>
      </div>
    </div>
  );
}
