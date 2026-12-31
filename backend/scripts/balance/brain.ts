/** Cómo juega su turno un jugador simulado: elige la acción que más aporta, a ojo, y la hace con los servicios reales */
import { CombatAttackService, ParticipantSnapshot } from '../../src/combat/combat-attack.service';
import { CRIT_DAMAGE_MULTIPLIER, abilityModifier, critChance, magicalDefense, physicalDefense, rollWeaponDamage, weaponAttackStat } from '../../src/combat/combat.formulas';
import { applySkillRank, dealsDamage, isSpell, skillEffects, skillRequiredLevel, skillTarget } from '../../src/combat/combat.skills';
import { perTurnAmount } from '../../src/combat/combat.status';
import { holdsCell, sameSide } from '../../src/combat/combat.sides';
import { cellToward } from '../../src/combat/combat.grid';
import { groundOf } from '../../src/combat/combat.field';
import { Game } from './game';

type Fighter = ParticipantSnapshot & { maxHp: number; statuses: Set<string> };
interface Option { value: number; skill: any | null; target: Fighter }

const middle = () => 0.5;
const average = (dice: number | string) => {
  const [count, sides] = String(dice).includes('d') ? String(dice).split('d').map(Number) : [1, Number(dice)];
  return (count || 1) * (sides + 1) / 2;
};

function estimate(actor: ParticipantSnapshot, target: ParticipantSnapshot, skill: any | null): number {
  const isStat = skill?.damageSource === 'stat' && actor.kind === 'character';
  const magic = skill?.school === 'magic';
  const defense = magic ? magicalDefense(target.stats, target.equipment, target.traits.magicArmor) : physicalDefense(target.stats, target.armor, target.traits.armor);
  const key = isStat ? CombatAttackService.spellStat(skill, actor) : weaponAttackStat(actor.weaponDamage);
  const modifier = abilityModifier(actor.stats[key]);
  const need = defense - modifier - actor.classAccuracyBonus - (skill?.accuracyBonus ?? 0) - actor.traits.accuracy;
  const hits = Math.min(0.95, Math.max(0.05, (21 - need) / 20));
  const crit = Math.min(1, (critChance(actor.stats) + (skill?.critBonus ?? 0) * 100 + actor.traits.crit) / 100);
  const base = isStat ? average(skill.damageDie ?? 6) + modifier : rollWeaponDamage(actor.weaponDamage, actor.stats, middle).total + (skill?.bonusDamageDie ? average(skill.bonusDamageDie) : 0);
  return hits * Math.max(1, base * (skill?.damageMultiplier ?? 1) * (1 + crit * (CRIT_DAMAGE_MULTIPLIER - 1)) * actor.traits.damageMultiplier) * target.traits.damageTakenMultiplier;
}

/** Lo que vale un golpe: lo que quita de verdad, y algo más si derriba */
function worthOfHit(actor: Fighter, victim: Fighter, skill: any | null) {
  const damage = estimate(actor, victim, skill);
  return Math.min(damage, victim.hp) + (damage >= victim.hp ? threat(victim) : (damage / victim.hp) * threat(victim) * 0.5);
}

/** Daño que se espera de alguien en su próximo turno contra un objetivo corriente */
const threat = (f: ParticipantSnapshot) => Math.max(1, rollWeaponDamage(f.weaponDamage, f.stats, middle).total) * 0.6;

export async function playTurn(game: Game, combatId: string, stats: (id: string) => { damage: number; healing: number; spent: number; idle: number }, casual = false) {
  const state = await game.lifecycle.getCombatState(combatId);
  const me = state.participants[state.turnIndex];
  const character = me.character!;
  const ground = groundOf(game.content, state);
  const cellOf = (f: ParticipantSnapshot) => ({ x: f.posX!, y: f.posY! });
  const field: Fighter[] = [];
  for (const p of state.participants) {
    const snapshot = await game.attack.snapshot(p.id);
    const maxHp = p.characterId ? await game.characters.getMaxHp(p.characterId) : (p.enemy ? game.content.findById('enemies', p.enemy.enemyId).hp : p.maxHp!);
    field.push({ ...snapshot, maxHp, statuses: new Set(p.statuses.map((s) => s.id)) });
  }
  const self = field.find((f) => f.participantId === me.id)!;
  const allies = field.filter((f) => sameSide(f, self));
  const foes = field.filter((f) => !sameSide(f, self) && f.hp > 0);
  const tally = stats(character.id);

  await drinkPotion(game, character.id, self);
  if (me.usedMainAction) return;

  const { learnedSkills, level } = await game.characters.findById(character.id);
  const klass = game.content.findById('classes', character.classId);
  const mp = (await game.characters.findById(character.id)).currentMp;
  const skills = learnedSkills
    .filter((s) => level >= skillRequiredLevel(klass, s.skillId))
    .map((s) => applySkillRank(game.content.findById('skills', s.skillId), s.rank))
    .filter((s) => (s.cost ?? 0) <= mp && !(self.traits.blocksMagic && isSpell(s)));

  const options: Option[] = foes.map((target) => ({ value: worthOfHit(self, target, null), skill: null, target }));
  for (const skill of skills) {
    const aim = skillTarget(skill);
    const revives = skillEffects(skill).some((e) => e.type === 'revive');
    const targets = aim === 'enemy' ? foes : aim === 'self' ? [self] : allies.filter((a) => (revives ? a.hp <= 0 && a.kind === 'character' : a.hp > 0));
    for (const target of targets) {
      let value = 0;
      if (dealsDamage(skill)) {
        const near = skill.area ? foes.filter((f) => f !== target && (skill.area === 'all' || (game.movement.distanceBetween(target, f) <= skill.area && ground.sees(cellOf(target), cellOf(f))))) : [];
        for (const victim of [target, ...near]) value += worthOfHit(self, victim, skill);
      }
      for (const effect of skillEffects(skill)) value += worthOfEffect(game, effect, self, target, allies, foes, skill);
      options.push({ value, skill, target });
    }
  }

  const before = field.map((f) => f.hp);
  // Un novato no calcula: a veces pega al que no toca o gasta lo caro en quien ya caía
  if (casual) for (const option of options) option.value *= 0.2 + Math.random() * 1.6;
  options.sort((a, b) => b.value - a.value);
  for (const { skill, target } of options.slice(0, 8)) {
    if (await attempt(game, combatId, self, target, skill, tally, before, field)) return;
  }
  // Nadie a tiro: se acerca al más próximo y vuelve a probar con el arma
  const foe = [...foes].sort((a, b) => game.movement.distanceBetween(self, a) - game.movement.distanceBetween(self, b))[0];
  const cells = (standing: boolean) => field.filter((f, i) => f !== self && (f.hp > 0) === standing && f.posX !== null && holdsCell(state.participants[i])).map((f) => ({ x: f.posX!, y: f.posY! }));
  const current = (await game.lifecycle.getCombatState(combatId)).participants.find((p) => p.id === me.id)!;
  const step = cellToward({ x: self.posX!, y: self.posY! }, { x: foe.posX!, y: foe.posY! }, self.weaponRange, current.movementLeft, { standing: cells(true), fallen: cells(false), ground });
  tally.idle++; // se descuenta si al final llega a alguien
  if (step.steps === 0) return;
  try {
    await game.movement.manualMove(combatId, me.id, step.cell.x, step.cell.y);
  } catch {
    return;
  }
  for (const target of foes) {
    if (!(await attempt(game, combatId, self, target, null, tally, before, field))) continue;
    tally.idle--;
    return;
  }
}

async function attempt(game: Game, combatId: string, self: Fighter, target: Fighter, skill: any | null, tally: any, before: number[], field: Fighter[]) {
  const action = { combatId, actorParticipantId: self.participantId, targetParticipantId: target.participantId };
  try {
    const result: any = skill ? await game.attack.useSkill({ ...action, skillId: skill.id }) : await game.attack.basicAttack(action);
    if (result.outOfRange) return false;
    if (skill) tally.spent += skill.cost ?? 0;
    for (const [i, f] of field.entries()) {
      const table = f.kind === 'character' ? 'character' : f.kind === 'npc' ? 'npcInstance' : 'enemyInstance';
      const hp = game.db.rows(table).find((r) => r.id === f.refId)?.currentHp ?? 0;
      if (!sameSide(f, self)) tally.damage += Math.max(0, before[i] - hp);
      else tally.healing += Math.max(0, hp - before[i]);
    }
    return true;
  } catch (error: any) {
    if (error?.status !== 400) throw error;
    return false;
  }
}

function worthOfEffect(game: Game, effect: any, self: Fighter, target: Fighter, allies: Fighter[], foes: Fighter[], skill: any): number {
  const standing = allies.filter((a) => a.hp > 0);
  const recipients: Fighter[] = { target: [target], self: [self], allies: standing, enemies: foes }[(effect.on ?? 'target') as string]!;
  const chance = effect.chance ?? 0.7;
  const danger = foes.reduce((sum, f) => sum + threat(f), 0) / Math.max(1, standing.length);
  let value = 0;
  for (const r of recipients) {
    const hostile = !sameSide(r, self);
    if (effect.type === 'heal') {
      const amount = effect.maxHpRatio ? r.maxHp * effect.maxHpRatio : (average(effect.dice ?? 8) + (effect.stat ? abilityModifier((self.stats as any)[effect.stat]) : 0)) * (effect.multiplier ?? 1);
      const missing = r.maxHp - r.hp;
      value += Math.min(missing, amount) * (r.hp < r.maxHp * 0.5 ? 1.3 : 0.4);
    }
    if (effect.type === 'revive') value += r.maxHp * effect.maxHpRatio * 1.2;
    if (effect.type === 'lose_hp') value -= r.hp > r.maxHp * 0.6 ? r.maxHp * effect.maxHpRatio * 0.4 : 9999;
    if (effect.type === 'life_steal') value += Math.min(self.maxHp - self.hp, estimate(self, target, skill) * effect.ratio) * 0.7;
    if (effect.type === 'summon') value += threat({ ...self, weaponDamage: `1d${game.content.findById('enemies', effect.enemyId).damage}` }) * (effect.count ?? 1) * Math.min(4, effect.duration ?? 4);
    if (effect.type !== 'status' || r.statuses.has(effect.statusId)) continue;
    const def = game.content.findById('status_effects', effect.statusId);
    const kind = def.numericEffect?.type;
    const m = def.modifiers ?? {};
    const turns = Math.min(3, effect.duration);
    if (hostile) {
      if (kind === 'skip_turn' || kind === 'cannot_use_main_action') value += r.statuses.has(def.thenImmune?.statusId) ? 0 : threat(r) * turns * chance * (def.turnsAgainstAllies ? 1.8 : 1);
      if (kind === 'damage_per_turn') value += Math.min(r.hp, perTurnAmount(def.numericEffect, r.maxHp) * turns) * chance;
      if (m.accuracy < 0) value += (threat(r) * turns * -m.accuracy * chance) / 20;
      if (def.blocksMagic || m.movement < 0) value += threat(r) * 0.2;
    } else {
      const own = estimate(r, foes[0], null);
      value += own * ((m.damageMultiplier ?? 1) - 1) * turns * 1.2 + (own * (m.accuracy ?? 0) * turns) / 20;
      const danger1 = Math.min(danger, r.hp);
      value += danger1 * turns * (1 - (m.damageTakenMultiplier ?? 1)) * 0.8 + (danger1 * turns * (m.armor ?? 0)) / 20 + danger1 * turns * (def.reflectDamage ?? 0);
      if (def.absorb) value += Math.min(def.absorb, danger1 * turns);
      if (kind === 'heal_per_turn') value += Math.min(r.maxHp - r.hp, perTurnAmount(def.numericEffect, r.maxHp) * turns);
      if (def.evadeNextAttack) value += danger1 * 0.8;
      if (def.repeatNextSpell) value += own * 1.5;
      if (m.weaponDamage) value += 5;
    }
  }
  return value;
}

async function drinkPotion(game: Game, characterId: string, self: Fighter) {
  if (self.hp > self.maxHp * 0.45) return;
  const { inventory } = await game.characters.findById(characterId);
  const potion = inventory.find((i) => i.itemId === 'greater_health_potion') ?? inventory.find((i) => i.itemId === 'health_potion');
  if (!potion) return;
  await game.items.useItem(characterId, potion.id).catch(() => undefined);
  self.hp = game.db.rows('character').find((c) => c.id === characterId)!.currentHp;
}
