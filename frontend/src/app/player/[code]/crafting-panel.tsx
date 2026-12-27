'use client';

import { LoadingText } from '@/components/shared/Working';
import { useEffect, useState } from 'react';
import { ItemStatsLine } from '@/components/shared/ItemStatsLine';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { Recipe } from '@/lib/types';

interface CraftingPanelProps {
  campaignId: string;
  character: any;
  itemTemplates: any[];
  token: string;
  onChanged: () => void;
}

/** Recetas de content/recipes.json: primero las que ya se pueden fabricar con lo que hay en la mochila */
export function CraftingPanel({ campaignId, character, itemTemplates, token, onChanged }: CraftingPanelProps) {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusTemplates, setStatusTemplates] = useState<any[]>([]);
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
  const sorted = [...recipes].sort((a, b) => Number(isReady(b)) - Number(isReady(a)));

  return (
    <div data-tour="crafting" className="space-y-4">
      <p className="text-sm text-parchment-500">Junta los materiales y fabrica. Lo que llevas puesto no se gasta: quítatelo si quieres usarlo como ingrediente.</p>
      {notice}
      <ul className="grid gap-2 lg:grid-cols-2">
        {sorted.map((recipe) => {
          const product = itemTemplates.find((t) => t.id === recipe.itemId);
          const ready = isReady(recipe);
          return (
            <li key={recipe.id} className={`border rounded-sm p-3 flex flex-col gap-2 ${ready ? 'border-gold-600' : 'border-stone-700'}`}>
              <p className="text-parchment-100">{product?.name ?? recipe.itemId}{(recipe.quantity ?? 1) > 1 ? ` ×${recipe.quantity}` : ''}</p>
              <ItemStatsLine def={product} statusTemplates={statusTemplates} />
              <ul className="text-xs font-mono space-y-0.5">
                {recipe.ingredients.map(({ itemId, quantity = 1 }) => (
                  <Requirement key={itemId} label={nameOf(itemId)} have={owned(itemId)} need={quantity} />
                ))}
                {!!recipe.gold && <Requirement label="Oro" have={character.gold} need={recipe.gold} />}
              </ul>
              <button onClick={() => run(() => api.craft(campaignId, recipe.id, token))} disabled={busy || !ready} className="btn-primary px-3 py-1 text-xs self-end mt-auto disabled:opacity-40">
                Fabricar
              </button>
            </li>
          );
        })}
      </ul>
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
