import { ItemDefinition } from '../common/interfaces/item-definition.interface';

interface Invention {
  name: string;
  description?: string;
  sellPrice?: number;
}

/**
 * Un objeto que se inventa el máster. `base` es el del catálogo que imita: se
 * copian sus efectos, no sus textos, para que «La espada de la abuela» funcione
 * como una espada larga sin inventarse cifras. Solo se vende si se le pone precio.
 */
export function inventItem({ name, description, sellPrice }: Invention, base: ItemDefinition | null): ItemDefinition {
  const { id, name: _name, description: _description, price, sellPrice: _sellPrice, ...effects } = base ?? ({} as ItemDefinition);
  return { ...effects, name, ...(description ? { description } : {}), ...(sellPrice ? { sellPrice } : {}) };
}
