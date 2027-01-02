import { BEHAVIORS } from './behaviors';
import { describeTerrain } from './terrain';
import { sellPrice } from './economy';
import { slotName } from './equipment';
import { groupItems, itemGroup } from './itemGroups';
import { BURDEN_TEXT } from './itemComparison';
import { getItemStats } from './itemStats';
import { movementFor } from './stats';
import { plain } from './search';
import { TRAIT_KINDS } from './proficiencies';
import { rankStats, signed, STAT_NAMES } from './skills';
import { describeStatus, isHelpful } from './statusText';

/**
 * Los catálogos de la guía: clases, razas, enemigos, objetos... Todo sale de los
 * JSON de backend/content, así que lo que se añada allí aparece aquí solo.
 */
export const COMPENDIUM_FILES = ['classes', 'races', 'backgrounds', 'skills', 'enemies', 'items', 'recipes', 'status_effects', 'shops', 'loot', 'terrain', 'origins', 'faiths', 'zones', 'places', 'markets', 'proficiencies', 'customization'] as const;
export type CompendiumData = Record<(typeof COMPENDIUM_FILES)[number], any[]>;

export type CatalogId = 'clases' | 'razas' | 'trasfondos' | 'pericias' | 'rasgos' | 'origenes' | 'creencias' | 'habilidades' | 'enemigos' | 'todos-los-objetos' | 'recetas' | 'estados' | 'terreno';

export const CATALOGS: { id: CatalogId; title: string; intro: string }[] = [
  { id: 'clases', title: 'Clases', intro: 'Lo que más cambia cómo se juega un personaje. Toca una para ver su vida, con qué empieza y qué aprende en cada nivel.' },
  { id: 'razas', title: 'Razas', intro: 'Suman y a veces restan atributos. Va mejor la que sube el atributo principal de tu clase.' },
  { id: 'trasfondos', title: 'Trasfondos', intro: 'Lo que hacía tu personaje antes. Suman atributos, cambian parte del equipo o del oro con que empieza y dan ventaja en dos pericias y desventaja en una.' },
  { id: 'pericias', title: 'Pericias', intro: 'Para qué sirve cada una en las tiradas que pide el máster, y qué trasfondos y rasgos dan ventaja o desventaja en ella.' },
  { id: 'rasgos', title: 'Rasgos', intro: 'Cómo es tu personaje. Se elige uno de cada tipo: la virtud da ventaja en una pericia; el defecto, desventaja, y la manía, una de cada.' },
  { id: 'origenes', title: 'Orígenes', intro: 'De dónde puede venir tu personaje: los territorios de Velmara y quien no es de ninguno. Es solo historia, no da ventajas.' },
  { id: 'creencias', title: 'Creencias', intro: 'En qué cree la gente de Velmara, contado como lo cuentan sus fieles. Es solo historia, no da ventajas.' },
  { id: 'habilidades', title: 'Habilidades', intro: 'Las de cada clase, en el orden en que se abren. Las cifras son las del primer rango y, si se puede mejorar, las del último.' },
  { id: 'enemigos', title: 'Enemigos', intro: 'Del más flojo al más duro de cada tipo. El nivel es el del grupo para el que están pensados.' },
  { id: 'todos-los-objetos', title: 'Todos los objetos', intro: 'Qué hace cada uno, cuánto vale y de dónde se saca. Van por el sitio donde se llevan.' },
  { id: 'recetas', title: 'Recetas', intro: 'Todo lo que se puede fabricar y con qué. En la partida, la pestaña «Fabricar» te dice cuáles puedes hacer ya.' },
  { id: 'estados', title: 'Estados', intro: 'Lo que le pasa a alguien durante unos turnos. Los turnos dependen de la habilidad o del objeto que lo pone.' },
  { id: 'terreno', title: 'Terreno', intro: 'Lo que puede haber en las casillas del mapa de combate. El máster elige un mapa hecho o las pinta.' },
];

export interface EntryRef {
  chapter: CatalogId;
  id: string;
  name: string;
  /** "×2", "35 %" */
  note?: string;
}

export interface Fact {
  label: string;
  text?: string;
  lines?: string[];
  refs?: EntryRef[];
}

export interface Entry {
  chapter: CatalogId;
  id: string;
  name: string;
  /** Sección plegable; sin ella, la lista va seguida */
  group?: string;
  /** Lo que se lee sin abrirla */
  summary: string;
  description?: string;
  flavor?: string;
  facts: Fact[];
  /** Lo que puede quitar la sorpresa a quien juega */
  secrets?: Fact[];
  classId?: string;
  enemyId?: string;
}

const statText = (stats: Record<string, number> = {}) => Object.entries(stats).map(([stat, n]) => `${STAT_NAMES[stat] ?? stat} ${signed(n)}`).join(' · ');
const isFact = (fact: Fact | false | undefined): fact is Fact => !!fact && !!(fact.text || fact.lines?.length || fact.refs?.length);
const facts = (...list: (Fact | false | undefined)[]) => list.filter(isFact);
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'es');
const turns = (n: number) => `${n} ${n === 1 ? 'turno' : 'turnos'}`;

export function buildCompendium(data: CompendiumData): Entry[] {
  const maps = Object.fromEntries(COMPENDIUM_FILES.map((file) => [file, new Map(data[file].map((d) => [d.id, d]))]));
  const find = (file: keyof CompendiumData, id: string): any => maps[file].get(id);
  const ref = (chapter: CatalogId, file: keyof CompendiumData, id: string, note?: string): EntryRef => ({ chapter, id, name: find(file, id)?.name ?? id, note });
  const itemRef = (i: { itemId: string; quantity?: number }) => ref('todos-los-objetos', 'items', i.itemId, (i.quantity ?? 1) > 1 ? `×${i.quantity}` : undefined);

  // --- Clases y sus habilidades ----------------------------------------------
  const skillsByLevel = (c: any): [string, string[]][] => [
    ['Al empezar', c.startingSkills ?? []],
    ...Object.entries(c.skillTiers ?? {}).map(([tier, ids]): [string, string[]] => [`Nivel ${tier}`, ids as string[]]),
  ];
  const skillEntryId = (c: any, skillId: string) => `${c.id}/${skillId}`;

  const classes = data.classes.map((c): Entry => ({
    chapter: 'clases', id: c.id, classId: c.id, name: c.name, description: c.description, flavor: c.flavor,
    summary: `${STAT_NAMES[c.mainStat] ?? c.mainStat} · ${c.baseHp} de vida · ${c.resourceName}`,
    facts: facts(
      { label: 'Atributo principal', text: STAT_NAMES[c.mainStat] },
      { label: 'Atributos', text: statText(c.statModifiers) },
      { label: 'Vida', text: `${c.baseHp} al empezar y ${c.hpPerLevel} más por nivel; a las dos cosas se les suma tu modificador de CON` },
      { label: c.resourceName, text: `${c.resourceBaseAtLevel1} al empezar, más tu modificador de ${STAT_NAMES[c.resourceStat] ?? c.resourceStat}, y ${c.resourcePerLevel} más por nivel` },
      !!c.accuracyBonus && { label: 'Para acertar', text: `${signed(c.accuracyBonus)} a todas sus tiradas` },
      { label: 'Movimiento', text: `${movementFor(10, c.movementBonus)} casillas por turno con 10 de Velocidad` },
      { label: 'Armadura pesada', text: c.heavyArmor ? 'Sabe llevarla' : `No sabe llevarla: si se la pone, ${BURDEN_TEXT}` },
      { label: 'Empieza con', refs: (c.startingItems ?? []).map(itemRef) },
      { label: 'Oro inicial', text: String(c.startingGold ?? 0) },
      ...skillsByLevel(c).map(([label, ids]): Fact => ({
        label: `Habilidades: ${label.toLowerCase()}`,
        refs: ids.map((id) => ({ chapter: 'habilidades', id: skillEntryId(c, id), name: find('skills', id)?.name ?? id })),
      })),
    ),
  }));

  const statusRefs = (effects: any[] = []) => {
    const seen = new Map<string, EntryRef>();
    for (const e of effects) if (e.type === 'status') seen.set(e.statusId, ref('estados', 'status_effects', e.statusId, e.duration ? turns(e.duration) : undefined));
    return [...seen.values()];
  };
  const summonRefs = (effects: any[] = []) => effects.filter((e) => e.type === 'summon').map((e) => ref('enemigos', 'enemies', e.enemyId, e.count > 1 ? `×${e.count}` : undefined));

  // La inicial puede estar también en el árbol: cuenta donde sale primero
  const learnedAt = (c: any) => new Map(skillsByLevel(c).reverse().flatMap(([when, ids]) => ids.map((id): [string, string] => [id, when])));
  const skills = data.classes.flatMap((c) => skillsByLevel(c).flatMap(([when, ids]) => ids.filter((id) => find('skills', id) && learnedAt(c).get(id) === when).map((id): Entry => {
    const s = find('skills', id);
    const first = rankStats(s, 1);
    const last = s.upgradeable && s.maxRank > 1 ? rankStats(s, s.maxRank).filter(([label, value]) => !first.some(([l, v]) => l === label && v === value)) : [];
    return {
      chapter: 'habilidades', id: skillEntryId(c, id), name: s.name, group: c.name, description: s.description,
      summary: `${when} · ${s.cost ? `${s.cost} de ${c.resourceName}` : 'Gratis'}`,
      facts: facts(
        { label: 'Clase', refs: [ref('clases', 'classes', c.id)] },
        { label: 'Se aprende', text: when },
        s.type === 'main' && { label: 'Gasta', text: 'Acción principal' },
        s.type === 'secondary' && { label: 'Gasta', text: 'Acción secundaria' },
        s.damageSource === 'weapon' && { label: 'Daño', text: 'El de tu arma, más lo que diga la habilidad' },
        s.school === 'magic' && !!s.damageSource && { label: 'Va contra', text: 'La defensa mágica, no la Armadura' },
        ...first.map(([label, text]) => ({ label, text })),
        { label: 'Estados', refs: statusRefs(s.effects) },
        { label: 'Invoca', refs: summonRefs(s.effects) },
        { label: 'Mejora', text: last.length > 0 ? `En el rango ${s.maxRank}: ${last.map(([label, value]) => `${label.toLowerCase()} ${value}`).join(' · ')}` : !s.upgradeable ? 'Única: se aprende y no mejora' : undefined },
      ),
    };
  })));

  // --- Razas y trasfondos ----------------------------------------------------
  const races = data.races.map((r): Entry => ({
    chapter: 'razas', id: r.id, name: r.name, description: r.description, flavor: r.flavor, summary: statText(r.statModifiers),
    facts: facts({ label: 'Atributos', text: statText(r.statModifiers) }),
  }));

  const edgeFacts = (source: any) => (['advantages', 'disadvantages'] as const).map((key) => ({
    label: key === 'advantages' ? 'Ventaja en' : 'Desventaja en', refs: (source[key] ?? []).map((id: string) => ref('pericias', 'proficiencies', id)),
  }));
  const backgrounds = data.backgrounds.map((b): Entry => ({
    chapter: 'trasfondos', id: b.id, name: b.name, description: b.description, flavor: b.flavor, summary: statText(b.statModifiers),
    facts: facts(
      { label: 'Atributos', text: statText(b.statModifiers) },
      { label: 'Añade', refs: (b.items ?? []).map(itemRef) },
      { label: 'Cambia', lines: (b.replaceItems ?? []).map((r: any) => `${find('items', r.itemId)?.name ?? r.itemId} por ${find('items', r.with)?.name ?? r.with}, si tu clase empieza con ello`) },
      !!b.gold && { label: 'Oro', text: signed(b.gold) },
      ...edgeFacts(b),
    ),
  }));

  // --- Pericias y rasgos -----------------------------------------------------
  const traits = data.customization.filter((o) => o.type === 'trait');
  const giving = (key: 'advantages' | 'disadvantages', id: string) => [
    ...data.backgrounds.filter((b) => b[key]?.includes(id)).map((b) => ref('trasfondos', 'backgrounds', b.id)),
    ...traits.filter((t) => t[key]?.includes(id)).map((t) => ref('rasgos', 'customization', t.id)),
  ];
  const proficiencies = data.proficiencies.map((p): Entry => ({
    chapter: 'pericias', id: p.id, name: p.name, summary: `${STAT_NAMES[p.stat]} · ${p.description}`,
    facts: facts({ label: 'Dan ventaja', refs: giving('advantages', p.id) }, { label: 'Dan desventaja', refs: giving('disadvantages', p.id) }),
  }));
  const traitEntries = TRAIT_KINDS.flatMap(([category]) => traits.filter((t) => t.category === category)).map((t): Entry => ({
    chapter: 'rasgos', id: t.id, name: t.name, group: t.category, summary: t.description, facts: facts(...edgeFacts(t)),
  }));

  // --- Orígenes y creencias --------------------------------------------------
  const origins = data.origins.map((o): Entry => ({
    chapter: 'origenes', id: o.id, name: o.name, group: o.region, summary: o.description,
    facts: facts(
      { label: 'Tierra de', refs: (o.races ?? []).map((id: string) => ref('razas', 'races', id)) },
      { label: 'Se suele creer en', refs: o.faiths.map((id: string) => ref('creencias', 'faiths', id)) },
    ),
  }));

  const faiths = data.faiths.map((f): Entry => ({
    chapter: 'creencias', id: f.id, name: f.name, group: f.region, summary: f.description,
    facts: facts({ label: 'Donde más se ve', refs: data.origins.filter((o) => o.faiths.includes(f.id)).map((o) => ref('origenes', 'origins', o.id)) }),
  }));

  // --- Enemigos --------------------------------------------------------------
  const lootOf = (e: any) => ({ ...data.loot.find((l) => l.category === e.category), ...data.loot.find((l) => l.enemyId === e.id) });
  // Lo que invoca un jugador es de los suyos: no destripa nada
  const summoned = new Set(data.classes.flatMap((c) => skillsByLevel(c).flatMap(([, ids]) => ids)).flatMap((id) => summonRefs(find('skills', id)?.effects).map((r) => r.id)));

  // `habitats` son zonas o tipos de sitio (`habitat` en places.json)
  const habitatPlace = (id: string) => data.places.find((p) => p.habitat === id);
  const habitatName = (id: string) => (find('zones', id)?.name ?? habitatPlace(id)?.habitatName ?? habitatPlace(id)?.name ?? id).toLowerCase();

  const enemies = [...data.enemies]
    .sort((a, b) => (a.category ?? '').localeCompare(b.category ?? '', 'es') || a.level - b.level || byName(a, b))
    .map((e): Entry => {
      const ally = summoned.has(e.id);
      const numbers = facts(
        { label: 'Vida', text: String(e.hp) },
        { label: 'Golpe máximo', text: String(e.damage) },
        { label: 'Defensa', text: String(e.defense) },
        { label: 'Puntería', text: signed(e.accuracy ?? 0) },
        { label: 'Velocidad', text: `${e.speed}: se mueve ${movementFor(e.speed)} ${movementFor(e.speed) === 1 ? 'casilla' : 'casillas'}` },
        !ally && { label: 'Experiencia', text: `${e.xpReward}, a repartir` },
        { label: 'Habilidades', lines: (e.skills ?? []).map((id: string) => find('skills', id)).filter(Boolean).map((s: any) => `${s.name}: ${s.description}`) },
        !ally && { label: 'Puede soltar', refs: (lootOf(e).items ?? []).map((i: any) => ref('todos-los-objetos', 'items', i.itemId, `${Math.round(i.chance * 100)} %`)) },
      );
      return {
        chapter: 'enemigos', id: e.id, enemyId: e.id, name: e.name, group: e.category ?? 'Otros', description: e.description,
        summary: [`Nivel ${e.level}`, BEHAVIORS[e.behavior]?.name].filter(Boolean).join(' · '),
        facts: facts(
          { label: 'Cómo pelea', text: BEHAVIORS[e.behavior]?.how },
          !!e.habitats?.length && { label: 'Dónde vive', text: e.habitats.map(habitatName).join(', ') },
          { label: 'Alcance', text: (e.range ?? 1) > 1 ? `Ataca a ${e.range} casillas` : 'Tiene que estar a tu lado para pegar' },
          !!e.ignoresTerrain && { label: 'Terreno', text: `No le afecta: ${e.ignoresTerrain.map((id: string) => (find('terrain', id)?.name ?? id).toLowerCase()).join(', ')}` },
          ...(ally ? numbers : []),
        ),
        secrets: ally ? undefined : numbers,
      };
    });

  // --- Objetos y recetas -----------------------------------------------------
  // Mismo criterio que shopStock() en backend/src/economy/economy.rules.ts, sin contar en qué ciudad está la tienda
  const soldIn = (item: any) => data.shops.filter((s) => item.price && (s.items?.includes(item.id) || (s.categories?.includes(item.category) && item.price <= (s.maxPrice ?? Infinity))));
  const territoryName = (id: string) => find('origins', id)?.name ?? id; // cada territorio tiene su origen, con el mismo id
  const recipeEntry = (r: any): EntryRef => ({ chapter: 'recetas', id: r.id, name: find('items', r.itemId)?.name ?? r.itemId });
  const itemFacts = (item: any): Fact[] => getItemStats(item, data.status_effects).map(({ label, value }) => ({ label, text: value }));
  const cheapFirst = (a: any, b: any) => (a.price ?? Infinity) - (b.price ?? Infinity) || byName(a, b);

  const items = groupItems([...data.items].sort(cheapFirst), (i) => i).flatMap(([group, list]) => list.map((item: any): Entry => {
    const stats = itemFacts(item);
    const selling = sellPrice(item);
    const twoHanded = item.equipable?.handedness === 'two';
    return {
      chapter: 'todos-los-objetos', id: item.id, name: item.name, group, description: item.description,
      summary: [...stats.map((s) => `${s.label}: ${s.text}`), item.price && `${item.price} de oro`].filter(Boolean).join(' · ') || item.category,
      facts: facts(
        !!item.equipable && { label: 'Se lleva en', text: `${slotName(item.equipable.slot).replace(/ \d+$/, '')}${twoHanded ? ', a dos manos' : ''}` },
        ...stats,
        { label: 'Cuesta', text: item.price ? `${item.price} de oro` : 'No se vende en tiendas' },
        { label: 'Te pagan', text: selling ? `${selling} de oro` : 'No lo compra nadie' },
        { label: 'Se compra en', text: soldIn(item).map((s) => s.name).join(', ') },
        { label: 'Típico de', text: data.markets.filter((m) => m.local.includes(item.id)).map((m) => territoryName(m.id)).join(', ') },
        { label: 'Se fabrica', refs: data.recipes.filter((r) => r.itemId === item.id).map(recipeEntry) },
        { label: 'Sirve para fabricar', refs: data.recipes.filter((r) => r.ingredients.some((i: any) => i.itemId === item.id)).map(recipeEntry) },
        { label: 'Lo sueltan', text: data.loot.filter((l) => l.category && l.items?.some((i: any) => i.itemId === item.id)).map((l) => l.category).join(', ') },
      ),
      secrets: facts({
        label: 'Lo suelta también',
        refs: data.loot.filter((l) => l.enemyId && l.items?.some((i: any) => i.itemId === item.id)).map((l) => ref('enemigos', 'enemies', l.enemyId)),
      }),
    };
  }));

  const recipes = groupItems([...data.recipes].sort((a, b) => cheapFirst(find('items', a.itemId) ?? {}, find('items', b.itemId) ?? {})), (r) => find('items', r.itemId)).flatMap(([, list]) => list.map((r: any): Entry => {
    const item = find('items', r.itemId);
    return {
      chapter: 'recetas', id: r.id, name: item?.name ?? r.itemId, group: itemGroup(item), description: item?.description,
      summary: r.ingredients.map((i: any) => `${i.quantity ?? 1} × ${find('items', i.itemId)?.name ?? i.itemId}`).join(' · '),
      facts: facts(
        { label: 'Necesitas', refs: r.ingredients.map(itemRef) },
        !!r.gold && { label: 'Oro', text: String(r.gold) },
        { label: 'Consigues', refs: [itemRef(r)] },
        ...itemFacts(item ?? {}),
      ),
    };
  }));

  // --- Estados ---------------------------------------------------------------
  const statuses = [...data.status_effects]
    .sort((a, b) => Number(isHelpful(a)) - Number(isHelpful(b)) || byName(a, b))
    .map((s): Entry => {
      const lines = describeStatus(s, data.status_effects);
      return {
        chapter: 'estados', id: s.id, name: s.name, group: isHelpful(s) ? 'Ayudan a quien los lleva' : 'Perjudican a quien los lleva',
        summary: lines[0] ?? '',
        facts: facts({ label: 'Qué hace', lines }),
      };
    });

  // --- Terreno ---------------------------------------------------------------
  const immune = (id: string) => data.enemies.filter((e) => e.ignoresTerrain?.includes(id)).sort(byName);
  const terrain = data.terrain.map((t): Entry => ({
    chapter: 'terreno', id: t.id, name: t.name, description: t.description,
    summary: describeTerrain(t).join(' · '),
    facts: facts(
      { label: 'Qué hace', lines: describeTerrain(t) },
      { label: 'No afecta a', refs: immune(t.id).map((e) => ref('enemigos', 'enemies', e.id)) },
    ),
  }));

  return [...classes, ...races, ...backgrounds, ...proficiencies, ...traitEntries, ...origins, ...faiths, ...skills, ...enemies, ...items, ...recipes, ...statuses, ...terrain];
}

/** Las entradas de un catálogo, por secciones y en su orden */
export function groupEntries(entries: Entry[], chapter: CatalogId): [string | undefined, Entry[]][] {
  const groups = new Map<string | undefined, Entry[]>();
  for (const entry of entries) {
    if (entry.chapter === chapter) groups.set(entry.group, [...(groups.get(entry.group) ?? []), entry]);
  }
  return [...groups];
}

/** Las que contienen todas las palabras, primero las que las llevan en el nombre. Lo secreto no se busca: lo destriparía */
export function searchEntries(entries: Entry[], query: string): Entry[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const has = (text: string) => words.every((w) => plain(text).includes(w));
  const rank = (e: Entry) => (plain(e.name) === words.join(' ') ? 0 : has(e.name) ? 1 : 2);
  return entries
    .filter((e) => has([e.name, e.group, e.summary, e.description].join(' ')))
    .sort((a, b) => rank(a) - rank(b));
}
