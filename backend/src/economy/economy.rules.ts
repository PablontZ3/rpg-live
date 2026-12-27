import { ItemDefinition } from '../common/interfaces/item-definition.interface';

/**
 * Reglas puras de la economía (sin NestJS ni Prisma): precios, surtido de las
 * tiendas y recetas. Los datos viven en content/items.json, shops.json,
 * recipes.json y classes.json; el formato está en content/README.md.
 */

export interface CatalogItem extends ItemDefinition {
  id: string;
  category?: string;
}

export interface ShopDefinition {
  id: string;
  name: string;
  description?: string;
  items?: string[]; // objetos sueltos, cuesten lo que cuesten
  categories?: string[]; // todo lo de esas categorías de items.json que tenga precio
  maxPrice?: number; // tope para lo que entra por `categories`
}

export interface ItemAmount {
  itemId: string;
  quantity?: number; // 1 si falta
}

export interface RecipeDefinition extends ItemAmount {
  id: string;
  ingredients: ItemAmount[];
  gold?: number;
}

/** Lo que paga una tienda por un objeto, o null si no lo compra */
export function sellPrice(item: Pick<ItemDefinition, 'price' | 'sellPrice'>): number | null {
  const price = item.sellPrice ?? Math.floor((item.price ?? 0) / 2);
  return price > 0 ? price : null;
}

/** Objetos a la venta en una tienda, en el orden del catálogo. Sin `price` no se vende nada. */
export function shopStock<T extends CatalogItem>(shop: ShopDefinition, items: T[]): T[] {
  return items.filter((item) => {
    if (!item.price) return false;
    if (shop.items?.includes(item.id)) return true;
    return !!shop.categories?.includes(item.category ?? '') && item.price <= (shop.maxPrice ?? Infinity);
  });
}

interface EconomyContent {
  items: CatalogItem[];
  shops: ShopDefinition[];
  recipes: RecipeDefinition[];
  classes: { id: string; startingItems?: ItemAmount[]; startingGold?: number }[];
}

const isAmount = (value: unknown, min: number) => Number.isInteger(value) && (value as number) >= min;

/** Errores típicos al editar los JSON a mano, incluidos los que darían oro infinito */
export function economyProblems({ items, shops, recipes, classes }: EconomyContent): string[] {
  const problems: string[] = [];
  const byId = new Map(items.map((item) => [item.id, item]));

  const checkAmounts = (where: string, amounts: ItemAmount[]) => {
    for (const { itemId, quantity } of amounts) {
      if (!byId.has(itemId)) problems.push(`${where}: no existe el objeto "${itemId}"`);
      if (quantity !== undefined && !isAmount(quantity, 1)) problems.push(`${where}: la cantidad de "${itemId}" debe ser un entero positivo`);
    }
  };

  for (const item of items) {
    const where = `items.json, "${item.id}"`;
    for (const key of ['price', 'sellPrice'] as const) {
      if (item[key] !== undefined && !isAmount(item[key], 0)) problems.push(`${where}: \`${key}\` debe ser un entero, sin decimales ni negativos`);
    }
    if (item.price && (sellPrice(item) ?? 0) > item.price) problems.push(`${where}: se vende por más de lo que cuesta, así que da oro infinito`);
    if (item.equipable?.onWeaponHit !== undefined && !Array.isArray(item.equipable.onWeaponHit)) problems.push(`${where}: \`onWeaponHit\` debe ser una lista, entre corchetes`);
  }

  for (const shop of shops) {
    const where = `shops.json, "${shop.id}"`;
    checkAmounts(where, (shop.items ?? []).map((itemId) => ({ itemId })));
    for (const id of shop.items ?? []) {
      if (byId.has(id) && !byId.get(id)!.price) problems.push(`${where}: "${id}" no tiene \`price\` y no se venderá`);
    }
    for (const category of shop.categories ?? []) {
      if (!items.some((item) => item.category === category)) problems.push(`${where}: no hay objetos de la categoría "${category}"`);
    }
  }

  for (const recipe of recipes) {
    const where = `recipes.json, "${recipe.id}"`;
    checkAmounts(where, [recipe, ...(recipe.ingredients ?? [])]);
    if (!recipe.ingredients?.length) {
      problems.push(`${where}: no tiene ingredientes`);
      continue;
    }
    if (new Set(recipe.ingredients.map((i) => i.itemId)).size < recipe.ingredients.length) problems.push(`${where}: repite un ingrediente`);
    if (recipe.gold !== undefined && !isAmount(recipe.gold, 0)) problems.push(`${where}: \`gold\` debe ser un entero, sin decimales ni negativos`);

    // Solo hay negocio infinito si todos los ingredientes se pueden comprar
    const prices = recipe.ingredients.map((i) => (byId.get(i.itemId)?.price ?? Infinity) * (i.quantity ?? 1));
    const cost = prices.reduce((sum, price) => sum + price, recipe.gold ?? 0);
    const product = byId.get(recipe.itemId);
    const income = product ? (sellPrice(product) ?? 0) * (recipe.quantity ?? 1) : 0;
    if (income > cost) problems.push(`${where}: lo fabricado se vende por más de lo que cuestan los ingredientes, así que da oro infinito`);
  }

  for (const klass of classes) {
    const where = `classes.json, "${klass.id}"`;
    checkAmounts(where, klass.startingItems ?? []);
    if (klass.startingGold !== undefined && !isAmount(klass.startingGold, 0)) problems.push(`${where}: \`startingGold\` debe ser un entero, sin decimales ni negativos`);
  }

  return problems;
}
