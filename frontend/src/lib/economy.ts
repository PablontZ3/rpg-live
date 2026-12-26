// Mismo criterio que sellPrice() en el backend (economy/economy.rules.ts)
export function sellPrice(def: { price?: number; sellPrice?: number } | undefined): number | null {
  const price = def?.sellPrice ?? Math.floor((def?.price ?? 0) / 2);
  return price > 0 ? price : null;
}

/** Definición de un objeto del inventario, venga del catálogo o sea personalizado */
export function itemDefinition(item: any, itemTemplates: any[]): any {
  return item.itemId ? itemTemplates.find((t) => t.id === item.itemId) : item.definition;
}
