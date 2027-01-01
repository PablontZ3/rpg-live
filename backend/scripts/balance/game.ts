/** Los servicios reales del juego sobre una base en memoria, y personajes creados y subidos de nivel con ellos */
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AccessService } from '../../src/access/access.service';
import { CharactersService } from '../../src/characters/characters.service';
import { fitsSlot } from '../../src/characters/equipment.util';
import { CombatAttackService } from '../../src/combat/combat-attack.service';
import { CombatItemsService } from '../../src/combat/combat-items.service';
import { CombatLifecycleService } from '../../src/combat/combat-lifecycle.service';
import { CombatMovementService } from '../../src/combat/combat-movement.service';
import { CombatTurnService } from '../../src/combat/combat-turn.service';
import { SKILL_CHOICE_TIERS, cumulativeXpForLevel, rollWeaponDamage } from '../../src/combat/combat.formulas';
import { skillRequiredLevel } from '../../src/combat/combat.skills';
import { EnemyAiService } from '../../src/combat/enemy-ai.service';
import { StatusEffectsService } from '../../src/combat/status-effects.service';
import { ContentService } from '../../src/content/content.service';
import { MemoryDb } from './memory-db';

export const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export function createGame(content: ContentService) {
  const db = new MemoryDb();
  const prisma = db as any;
  const events = new EventEmitter2();
  const rooms = { isPresent: () => true, keepsTurn: () => true } as any;
  const characters = new CharactersService(prisma, content, events, new AccessService(prisma));
  const lifecycle = new CombatLifecycleService(prisma, content, characters, rooms);
  const movement = new CombatMovementService(prisma, events, content);
  const attack = new CombatAttackService(prisma, content, characters, movement, lifecycle);
  const ai = new EnemyAiService(prisma, content, attack, movement);
  const turns = new CombatTurnService(prisma, lifecycle, new StatusEffectsService(prisma, content), ai, content, characters, rooms);
  const items = new CombatItemsService(prisma, content, characters, attack, lifecycle, events, movement);
  events.on('combat.opportunityAttack', (event) => attack.handleOpportunityAttack(event));
  events.on('combat.terrainHarm', (event) => attack.handleTerrainHarm(event));
  events.on('character.vitalsChanged', (event) => movement.handleVitalsChanged(event));
  db.insert('campaign', { id: 'campaign', code: 'SIM', masterId: 'master', status: 'EXPLORATION' });
  return { db, content, characters, lifecycle, movement, attack, turns, items };
}
export type Game = ReturnType<typeof createGame>;

/** Oro que se supone gastado en equipo al llegar a un nivel */
export const gearBudget = (level: number) => (level <= 1 ? 0 : Math.round(25 * level ** 1.8));

/** Parte de ese oro que ha llegado a gastar un grupo novato */
const CASUAL_GEAR = 0.25;

/** Un personaje jugado con sentido pero sin ser perfecto: raza y trasfondo al azar, y casi todo a su atributo y a Constitución */
export async function createHero(game: Game, classId: string, level: number, casual = false, name = classId) {
  const { content, characters, db } = game;
  const klass = content.findById('classes', classId);
  const main = klass.mainStat;
  const races = content.findAll('races');
  const suited = races.filter((r) => (r.statModifiers[main] ?? 0) > 0);
  const { id } = await characters.create('player', {
    name, classId, raceId: (Math.random() < 0.7 ? pick(suited) : pick(races)).id, backgroundId: pick(content.findAll('backgrounds')).id, traitIds: ['trait_brave', 'trait_proud', 'trait_tidy'],
  } as any);
  await characters.grantXp(db as any, id, cumulativeXpForLevel(level));

  const devotion = 0.5 + Math.random() * 0.2;
  for (let points = (level - 1) * 2; points > 0; points--) {
    const roll = Math.random();
    await characters.allocateStatPoint(id, roll < devotion ? main : roll < 0.9 ? 'con' : pick(['dex', 'wis', klass.resourceStat]), 1);
  }

  for (let spent = 0; spent < Math.floor(level / 2); spent++) {
    const { learnedSkills } = await characters.findById(id);
    const atLevel = (spent + 1) * 2; // cada punto se gasta al ganarlo
    const known = (skillId: string) => learnedSkills.find((s) => s.skillId === skillId);
    const tier = [...SKILL_CHOICE_TIERS].reverse().find((t) => t <= atLevel);
    const fresh = tier ? (klass.skillTiers[tier] as string[]).filter((s) => !known(s)) : [];
    const upgradeable = learnedSkills.filter((s) => {
      const skill = content.findById('skills', s.skillId);
      return skill.upgradeable !== false && s.rank < (skill.maxRank ?? 10);
    });
    if (fresh.length > 0 && (Math.random() < 0.5 || upgradeable.length === 0)) await characters.chooseSkill(id, tier!, pick(fresh));
    else if (upgradeable.length > 0) {
      const newest = Math.max(...upgradeable.map((s) => skillRequiredLevel(klass, s.skillId)));
      const { skillId } = pick(Math.random() < 0.6 ? upgradeable.filter((s) => skillRequiredLevel(klass, s.skillId) === newest) : upgradeable);
      const own = Object.keys(klass.skillTiers).find((t) => klass.skillTiers[t].includes(skillId));
      await characters.chooseSkill(id, own ? Number(own) : 1, skillId);
    }
  }

  await buyGear(game, id, classId, gearBudget(level) * (casual ? CASUAL_GEAR : 1));
  return id;
}

async function buyGear({ content, characters, db }: Game, id: string, classId: string, budget: number) {
  const klass = content.findById('classes', classId);
  const main = klass.mainStat as string;
  const flat = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
  const start = (await characters.findById(id)).inventory.find((i) => i.equippedSlot === 'mainHand');
  const startWeapon = content.findById('items', start!.itemId!).equipable;
  const attribute = startWeapon.weaponDamage.split('+')[1];
  const usesMain = { str: 'FUE', dex: 'DES', int: 'INT', wis: 'SAB', cha: 'CAR' }[main] === attribute;

  const worth = (item: any) => {
    const stats = item.statModifiers ?? {};
    let value = (stats[main] ?? 0) * 2 + (stats.con ?? 0) * 1.5 + (stats.dex ?? 0) * 0.3 + (stats.wis ?? 0) * 0.3 + (item.equipable.armorBonus ?? 0) * 0.5 + (item.equipable.equipmentBonus ?? 0) * 0.3;
    if (item.equipable.weaponDamage) {
      const [dice, by] = item.equipable.weaponDamage.split('+');
      const sameReach = (item.equipable.range ?? 1) >= (startWeapon.range ?? 1);
      if (by !== attribute || !sameReach) return -1;
      value += usesMain ? rollWeaponDamage(dice, flat, () => 0.5).total : 0;
    }
    return value;
  };

  const twoHanded = startWeapon.handedness === 'two';
  const slots = ['mainHand', 'armor', 'helmet', ...(twoHanded ? [] : ['offHand']), 'accessory1', 'accessory2', 'ring1', 'ring2', 'necklace'];
  let left = budget;
  for (const [i, slot] of slots.entries()) {
    const current = (await characters.findById(id)).inventory.find((it) => it.equippedSlot === slot);
    const now = current ? worth(content.findById('items', current.itemId!)) : 0;
    const share = (left / (slots.length - i)) * 1.5;
    const options = content
      .findAll('items')
      .filter((item) => item.equipable && item.price && item.price <= Math.min(left, share) && fitsSlot(item, slot))
      .filter((item) => slot !== 'mainHand' || twoHanded || item.equipable.handedness !== 'two')
      .filter((item) => klass.heavyArmor || !item.equipable.heavy)
      .filter((item) => worth(item) > now)
      .sort((a, b) => worth(b) - worth(a));
    if (options.length === 0) continue;
    const bought = pick(options.slice(0, 2));
    left -= bought.price;
    await db.inventoryItem.create({ data: { characterId: id, itemId: bought.id } });
    const added = (await characters.findById(id)).inventory.find((it) => it.itemId === bought.id && it.equippedSlot === null)!;
    await characters.equipItem(id, added.id, slot);
  }
}

/** Con toda la vida y el recurso, y dos pociones acordes a su nivel */
export async function rest({ characters, db }: Game, id: string, level: number) {
  await characters.setVitals(id, { currentHp: await characters.getMaxHp(id), currentMp: await characters.getMaxResource(id) });
  if (level >= 5) await db.inventoryItem.create({ data: { characterId: id, itemId: level >= 10 ? 'greater_health_potion' : 'health_potion', quantity: 2 } });
}
