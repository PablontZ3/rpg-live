'use client';

import { LoadingText } from '@/components/shared/Working';
import { useEffect, useState } from 'react';
import { Fold } from '@/components/shared/Fold';
import { ItemStatsLine } from '@/components/shared/ItemStatsLine';
import { SearchBox } from '@/components/shared/SearchBox';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { matches } from '@/lib/search';
import { Recipe } from '@/lib/types';

interface CraftingPanelProps {
  campaignId: string;
  character: any;
  itemTemplates: any[];
  token: string;
  onChanged: () => void;
}

/** Recetas de content/recipes.json: a la vista las que ya se pueden fabricar con lo que hay en la mochila, y plegadas las demás */
export function CraftingPanel({ campaignId, character, itemTemplates, token, onChanged }: CraftingPanelProps) {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusTemplates, setStatusTemplates] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const { run, busy, notice } = useAction(onChanged);

  useEffect(() => {
    api.getContent('recipes').then(setRecipes as any).catch((err) => setLoadError(err.message));
    api.getContent('status_effects').then(setStatusTemplates as any).catch(() => {});
  }, []);

  if (loadError) return <p className="text-sm text-ember-400">{loadError}</p>;
  if (!recipes) return <LoadingText text="Cargando recetas…" className="text-sm" />;

  const nameOf = (id: string) => itemTemplates.find((t) => t.id === id)?.name ?? id;
  const owned = (itemId: string) =>
    (character.inventory ?? []).filter((i: any) => i.itemId === itemId && !i.equippedSlot).reduce((sum: number, i: any) => sum + i.quantity, 0);
  const isReady = (r: Recipe) => character.gold >= (r.gold ?? 0) && r.ingredients.every((i) => owned(i.itemId) >= (i.quantity ?? 1));
  const found = recipes.filter((r) => matches(query, nameOf(r.itemId), ...r.ingredients.map((i) => nameOf(i.itemId))));
  const ready = found.filter(isReady);
  const started = found.filter((r) => !isReady(r) && r.ingredients.some((i) => owned(i.itemId) > 0));
  const untouched = found.filter((r) => !isReady(r) && !started.includes(r));
  const searching = !!query.trim();

  const list = (some: Recipe[]) => (
    <ul className="grid gap-2 lg:grid-cols-2">
      {some.map((recipe) => {
        const product = itemTemplates.find((t) => t.id === recipe.itemId);
        const canCraft = isReady(recipe);
        return (
          <li key={recipe.id} className={`border rounded-sm p-3 flex flex-col gap-2 ${canCraft ? 'border-gold-600' : 'border-stone-700'}`}>
            <p className="text-parchment-100">{product?.name ?? recipe.itemId}{(recipe.quantity ?? 1) > 1 ? ` ×${recipe.quantity}` : ''}</p>
            <ItemStatsLine def={product} statusTemplates={statusTemplates} />
            <ul className="text-xs font-mono space-y-0.5">
              {recipe.ingredients.map(({ itemId, quantity = 1 }) => (
                <Requirement key={itemId} label={nameOf(itemId)} have={owned(itemId)} need={quantity} />
              ))}
              {!!recipe.gold && <Requirement label="Oro" have={character.gold} need={recipe.gold} />}
            </ul>
            {canCraft && (
              <button onClick={() => run(() => api.craft(campaignId, recipe.id, token))} disabled={busy} className="btn-primary px-3 py-1 text-xs self-end mt-auto disabled:opacity-40">
                Fabricar
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div data-tour="crafting" className="space-y-4">
      <p className="text-sm text-parchment-500">Junta los materiales y fabrica. Lo que llevas puesto no se gasta: quítatelo si quieres usarlo como ingrediente.</p>
      {notice}
      <SearchBox label="Buscar un objeto o un material" value={query} onChange={setQuery} />
      {ready.length > 0 ? list(ready) : !searching && <p className="text-sm text-parchment-700">Todavía no puedes fabricar nada con lo que llevas.</p>}
      {started.length > 0 && <Fold title="Te falta algo" count={started.length} open={searching}>{list(started)}</Fold>}
      {untouched.length > 0 && <Fold title="Sin ningún material todavía" count={untouched.length} open={searching}>{list(untouched)}</Fold>}
      {found.length === 0 && <p className="text-sm text-parchment-700">No hay ninguna receta con ese nombre.</p>}
    </div>
  );
}

function Requirement({ label, have, need }: { label: string; have: number; need: number }) {
  const enough = have >= need;
  return (
    <li className={enough ? 'text-arcane-400' : 'text-parchment-700'}>
      {enough ? '✓' : '○'} {label}: {have}/{need}
    </li>
  );
}
