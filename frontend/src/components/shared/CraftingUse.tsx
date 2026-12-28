import { useCatalog } from '@/hooks/useCatalog';
import { localizeName } from '@/lib/stats';
import { Recipe } from '@/lib/types';

const SHOWN = 3;

/** Para qué recetas sirve un objeto: "Para fabricar: Red, Vendas y 2 más". Nada si no es ingrediente de ninguna */
export function CraftingUse({ itemId, itemTemplates }: { itemId: string; itemTemplates: any[] }) {
  const recipes = useCatalog<Recipe>('recipes');
  const products = recipes.filter((r) => r.ingredients.some((i) => i.itemId === itemId)).map((r) => localizeName(itemTemplates, r.itemId));
  if (products.length === 0) return null;
  const rest = products.length - SHOWN;
  return (
    <p className="text-xs text-parchment-500" title={products.join(', ')}>
      🔨 Para fabricar: {products.slice(0, SHOWN).join(', ')}{rest > 0 && ` y ${rest} más`}
    </p>
  );
}
