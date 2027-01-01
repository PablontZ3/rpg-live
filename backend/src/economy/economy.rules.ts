import { seededRng } from '../combat/combat.mapgen';
import { ItemDefinition } from '../common/interfaces/item-definition.interface';

/**
 * Reglas puras de la economía (sin NestJS ni Prisma): precios, surtido de las
 * tiendas y recetas. Los datos viven en content/items.json, shops.json,
 * markets.json, recipes.json y classes.json; el formato está en content/README.md.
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
  always?: string[]; // de lo anterior, lo que no falta en ningún sitio
  share?: number; // qué parte de lo demás tiene en cada lugar, de 0 a 1; todo si falta
  localUpTo?: number; // vende también lo típico de la región, sea lo que sea, hasta este precio
}

/** Lo que tiene de particular comprar en un territorio de world.json, que da el `id` */
export interface Market {
  id: string;
  description: string;
  local: string[]; // lo que se hace allí: no falta, se salta `maxPrice` y sale más barato
  refused?: string[]; // lo que allí no se vende
}

/** Dónde está la tienda. Con la misma `seed`, el surtido es siempre el mismo */
export interface ShopSpot { seed: string; market?: Market }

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

const LOCAL_PRICE = 0.8;
/** Lo que cuesta un objeto donde se hace. Hacia arriba: hacia abajo, lo más barato daría oro al fabricar con ello */
export const localPrice = (price: number) => Math.ceil(price * LOCAL_PRICE);

/**
 * Objetos a la venta en una tienda, en el orden del catálogo y con su precio allí. Sin `price` no se vende nada.
 * Sin `spot`, porque no se sabe dónde está el grupo, vende todo lo suyo al precio normal.
 */
export function shopStock<T extends CatalogItem>(shop: ShopDefinition, items: T[], spot?: ShopSpot): (T & { isLocal: boolean })[] {
  return items.flatMap((item): (T & { isLocal: boolean })[] => {
    if (!item.price || spot?.market?.refused?.includes(item.id)) return [];
    const isLocal = !!spot?.market?.local.includes(item.id);
    const inCategory = !!shop.categories?.includes(item.category ?? '') && (isLocal || item.price <= (shop.maxPrice ?? Infinity));
    const isSold = !!shop.items?.includes(item.id) || inCategory || (isLocal && item.price <= (shop.localUpTo ?? 0));
    if (!isSold) return [];
    if (isLocal) return [{ ...item, price: localPrice(item.price), isLocal }];
    const isHere = !spot || shop.always?.includes(item.id) || seededRng(`${spot.seed}/${shop.id}/${item.id}`)() < (shop.share ?? 1);
    return isHere ? [{ ...item, isLocal }] : [];
  });
}

interface EconomyContent {
  items: CatalogItem[];
  shops: ShopDefinition[];
  markets: Market[];
  recipes: RecipeDefinition[];
  classes: { id: string; startingItems?: ItemAmount[]; startingGold?: number }[];
}

const isAmount = (value: unknown, min: number) => Number.isInteger(value) && (value as number) >= min;

/** Errores típicos al editar los JSON a mano, incluidos los que darían oro infinito */
export function economyProblems({ items, shops, markets, recipes, classes }: EconomyContent): string[] {
  const problems: string[] = [];
  const byId = new Map(items.map((item) => [item.id, item]));
  const localIds = new Set(markets.flatMap((market) => market.local));
  /** Lo que cuesta donde esté más barato */
  const lowest = ({ id, price }: CatalogItem) => (price && localIds.has(id) ? localPrice(price) : price);

  /** Lo que cuesta conseguirlo como más barato sale: comprado o fabricado, también con ingredientes fabricados */
  const cheapest = new Map(items.map((item) => [item.id, lowest(item) || Infinity]));
  const costOf = ({ ingredients = [], gold = 0 }: RecipeDefinition) =>
    ingredients.reduce((sum, { itemId, quantity = 1 }) => sum + (cheapest.get(itemId) ?? Infinity) * quantity, gold);
  // Una vuelta por cada eslabón que pueda tener la cadena de recetas más larga
  for (let round = 0; round < recipes.length; round++) {
    for (const recipe of recipes) cheapest.set(recipe.itemId, Math.min(cheapest.get(recipe.itemId) ?? Infinity, costOf(recipe) / (recipe.quantity ?? 1)));
  }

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
    if (item.price && (sellPrice(item) ?? 0) > lowest(item)!) problems.push(`${where}: se vende por más de lo que cuesta, así que da oro infinito`);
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
    const sold = new Set(shopStock(shop, items).map((item) => item.id));
    for (const id of shop.always ?? []) if (!sold.has(id)) problems.push(`${where}: "${id}" está en \`always\`, pero no es de lo que vende`);
    if (shop.share !== undefined && !(shop.share > 0 && shop.share <= 1)) problems.push(`${where}: \`share\` debe estar entre 0 y 1`);
  }

  for (const { id, local, refused = [] } of markets) {
    const where = `markets.json, "${id}"`;
    for (const itemId of [...local, ...refused]) if (!byId.get(itemId)?.price) problems.push(`${where}: "${itemId}" no existe o no tiene \`price\``);
    for (const itemId of local) if (refused.includes(itemId)) problems.push(`${where}: "${itemId}" está en \`local\` y en \`refused\``);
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

    // Solo hay negocio infinito si todos los ingredientes se pueden comprar o fabricar
    const product = byId.get(recipe.itemId);
    const income = product ? (sellPrice(product) ?? 0) * (recipe.quantity ?? 1) : 0;
    if (income > costOf(recipe)) problems.push(`${where}: lo fabricado se vende por más de lo que cuestan los ingredientes, así que da oro infinito`);
  }

  for (const klass of classes) {
    const where = `classes.json, "${klass.id}"`;
    checkAmounts(where, klass.startingItems ?? []);
    if (klass.startingGold !== undefined && !isAmount(klass.startingGold, 0)) problems.push(`${where}: \`startingGold\` debe ser un entero, sin decimales ni negativos`);
  }

  return problems;
}
