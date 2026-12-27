import { Character } from './types';
import { itemDefinition } from './economy';

/** Lo que puede cambiarle a un personaje mientras su jugador no mira */
interface Snapshot {
  level: number;
  experience: number;
  gold: number;
  attributes?: number; // suma de lo que tiene en todos; falta en lo guardado por versiones anteriores
  items: Record<string, number>; // nombre → unidades
}

export function characterSnapshot(character: Character & { inventory?: any[] }, itemTemplates: any[]): Snapshot {
  const items: Record<string, number> = {};
  for (const item of character.inventory ?? []) {
    const name = itemDefinition(item, itemTemplates)?.name ?? item.itemId;
    items[name] = (items[name] ?? 0) + item.quantity;
  }
  const attributes = character.str + character.dex + character.con + character.int + character.wis + character.cha + character.spd;
  return { level: character.level, experience: character.experience, gold: character.gold, attributes, items };
}

/** Puntos de atributo que se ha llevado una bajada de nivel */
export function lostAttributes(before: Snapshot, after: Snapshot): number {
  return Math.max(0, (before.attributes ?? 0) - (after.attributes ?? 0));
}

/** "subes al nivel 3, ganas 300 de experiencia y recibes Poción ×2", o null si todo sigue igual */
export function describeChanges(before: Snapshot, after: Snapshot): string | null {
  const parts: string[] = [];
  const xp = after.experience - before.experience;
  const gold = after.gold - before.gold;
  if (after.level !== before.level) parts.push(`${after.level > before.level ? 'subes' : 'bajas'} al nivel ${after.level}`);
  const lost = lostAttributes(before, after);
  if (lost > 0) parts.push(`pierdes ${lost} ${lost === 1 ? 'punto' : 'puntos'} de atributo`);
  if (xp !== 0) parts.push(`${xp > 0 ? 'ganas' : 'pierdes'} ${Math.abs(xp)} de experiencia`);
  if (gold !== 0) parts.push(`${gold > 0 ? 'ganas' : 'pierdes'} ${Math.abs(gold)} de oro`);
  for (const name of new Set([...Object.keys(before.items), ...Object.keys(after.items)])) {
    const units = (after.items[name] ?? 0) - (before.items[name] ?? 0);
    if (units !== 0) parts.push(`${units > 0 ? 'recibes' : 'ya no tienes'} ${name}${Math.abs(units) > 1 ? ` ×${Math.abs(units)}` : ''}`);
  }
  return parts.length > 0 ? new Intl.ListFormat('es', { type: 'conjunction' }).format(parts) : null;
}

const key = (characterId: string) => `rpg_seen_${characterId}`;

export function lastSeen(characterId: string): Snapshot | null {
  try {
    return JSON.parse(localStorage.getItem(key(characterId)) ?? 'null');
  } catch {
    return null;
  }
}

export function rememberSeen(characterId: string, snapshot: Snapshot) {
  localStorage.setItem(key(characterId), JSON.stringify(snapshot));
}

const playingKey = (code: string) => `rpg_playing_${code}`;

/** Con qué personaje jugaba esta persona en esta partida la última vez que la abrió en este navegador */
export function lastPlayed(code: string, userId: string): { id: string; name: string } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(playingKey(code)) ?? 'null');
    return saved?.userId === userId ? { id: saved.id, name: saved.name } : null;
  } catch {
    return null;
  }
}

export function rememberPlayed(code: string, userId: string, { id, name }: { id: string; name: string }) {
  localStorage.setItem(playingKey(code), JSON.stringify({ userId, id, name }));
}

/** Al unirse eligiendo personaje: el cambio lo ha hecho él, no hay que avisarle */
export function forgetPlayed(code: string) {
  localStorage.removeItem(playingKey(code));
}
