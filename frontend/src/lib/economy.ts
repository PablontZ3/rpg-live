import { Shop } from './types';

// Mismo criterio que sellPrice() en el backend (economy/economy.rules.ts)
export function sellPrice(def: { price?: number; sellPrice?: number } | undefined): number | null {
  const price = def?.sellPrice ?? Math.floor((def?.price ?? 0) / 2);
  return price > 0 ? price : null;
}

/** Definición de un objeto del inventario, venga del catálogo o sea personalizado */
export function itemDefinition(item: any, itemTemplates: any[]): any {
  return item.itemId ? itemTemplates.find((t) => t.id === item.itemId) : item.definition;
}

/** Lo que vende una tienda, con su precio allí, de barato a caro */
export function shopOffers(shop: Shop, itemTemplates: any[]): any[] {
  return itemTemplates
    .filter((t) => shop.prices[t.id] !== undefined)
    .map((t) => ({ ...t, price: shop.prices[t.id], isLocal: shop.localIds.includes(t.id) }))
    .sort((a, b) => a.price - b.price);
}
