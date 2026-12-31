import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';
import { AutoMove, CombatMovementService } from './combat-movement.service';
import { CombatLifecycleService, CombatOutcome, NPC_IN_COMBAT } from './combat-lifecycle.service';
import { OpportunityAttackEvent } from './events/opportunity-attack.event';
import { TerrainHarm, TerrainHarmEvent } from './events/terrain-harm.event';
import {
  BURDEN,
  CoreStats,
  CRIT_DAMAGE_MULTIPLIER,
  abilityModifier,
  critChance,
  endure,
  enemyWeaponDamage,
  DefenseType,
  magicalDefense,
  movementFor,
  physicalDefense,
  resolveCritical,
  rollAttack,
  rollDice,
  rollWeaponDamage,
  sortByInitiative,
  statAbbr,
  weaponAttackStat,
} from './combat.formulas';
import { SkillEffect, applySkillRank, dealsDamage, isSpell, skillEffects, skillRange, skillRequiredLevel, skillTarget } from './combat.skills';
import { StatusApplication, StatusTraits, addStats, combineStatuses, damageTaken, perTurnAmount } from './combat.status';
import { endsAtFirstBlood } from './combat.pvp';
import { NPC_STATS, canStrike, combatOutcome, isFoe, isPartySide, sameSide } from './combat.sides';
import { COMBATANT, Combatant, Field, findCombatant, groundOf, inReadingOrder, loadField } from './combat.field';
import { nextEnemyName } from '../campaigns/enemy-names';
import { nearestFreeCell } from './combat.grid';
import { StatusOwner, absorbWithShields, applyStatusEffect, clearStatusEffects } from './status-effects.util';

export interface ParticipantSnapshot {
  participantId: string;
  kind: 'character' | 'enemy' | 'npc';
  refId: string;
  name: string;
  isParty: boolean;
  /** Equipo en un combate entre jugadores; null en los demás */
  team: number | null;
  /** Lo que cambian los estados alterados; `stats` ya lo incluye */
  traits: StatusTraits;
  stats: CoreStats;
  armor: number;
  equipment: number;
  hp: number;
  maxHp: number;
  /** Vida que ha perdido desde su último turno (`endure`) */
  damageSinceTurn: number;
  mp?: number;
  classId?: string;
  classAccuracyBonus: number;
  classMainStat?: keyof CoreStats;
  weaponDamage?: string;
  /** Casillas a las que llega con el arma (1 = cuerpo a cuerpo) */
  weaponRange: number;
  /** Fracción del daño que recupera como vida gracias a su equipo */
  lifeSteal: number;
  posX: number | null;
  posY: number | null;
  /** El terreno que pisa y le hace atacar con desventaja (`standOn`) */
  hamperedBy?: string;
}

export interface UseSkillDto {
  combatId: string;
  actorParticipantId: string;
  targetParticipantId: string;
  skillId: string;
}

export interface BasicAttackDto {
  combatId: string;
  actorParticipantId: string;
  targetParticipantId: string;
}

/** Tope de los estados que pone el máster a mano */
const MAX_STATUS_TURNS = 50;

export interface GuardDto {
  combatId: string;
  actorParticipantId: string;
  /** El aliado al que protege; sin él, se defiende */
  targetParticipantId?: string;
}

@Injectable()
export class CombatAttackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
    private readonly movement: CombatMovementService,
    private readonly lifecycle: CombatLifecycleService,
  ) {}

  /**
   * Event listener para ataques de oportunidad.
   * Escucha eventos emitidos por CombatMovementService cuando un personaje
   * se aleja de un enemigo adyacente.
   */
  @OnEvent('combat.opportunityAttack')
  async handleOpportunityAttack(event: OpportunityAttackEvent) {
    try {
      return await this.opportunityAttack({
        combatId: event.combatId,
        actorParticipantId: event.actorParticipantId,
        targetParticipantId: event.targetParticipantId,
      });
    } catch (error) {
      // Si falla el ataque, log pero no propagar el error
      console.error(`Error en ataque de oportunidad:`, error.message);
    }
  }

  /** Alguien ha pisado lava o algo parecido. El combate puede acabar ahí mismo */
  @OnEvent('combat.terrainHarm')
  async handleTerrainHarm({ combatId, participantId, terrainId }: TerrainHarmEvent): Promise<TerrainHarm> {
    const terrain = this.content.findById('terrain', terrainId);
    const target = await this.snapshot(participantId);
    const notes: string[] = [];
    const lost = await this.dealFlatDamage(target, perTurnAmount(terrain.damage, target.maxHp), notes);
    return { lost, hpAfter: target.hp, notes, combatEnded: lost > 0 ? await this.lifecycle.checkAndFinishCombat(combatId) : null };
  }

  /** Con qué atributo acierta y suma daño una habilidad `stat`: el suyo o, si no lo dice, el de la clase que la usa */
  static spellStat(skill: any, actor: Pick<ParticipantSnapshot, 'classMainStat'>): keyof CoreStats {
    return skill.mainStat ?? actor.classMainStat ?? 'int';
  }

  /** Las estadísticas de un combatiente, leyéndolo de la base. Si ya se tiene el combate leído, `snapshotOf` */
  async snapshot(participantId: string): Promise<ParticipantSnapshot> {
    const p = await this.prisma.combatParticipant.findUnique({ where: { id: participantId }, include: COMBATANT });
    if (!p) throw new NotFoundException('Participante no encontrado en este combate.');
    return this.snapshotOf(p);
  }

  /** Construye la instantánea de estadísticas de un participante para resolver ataques */
  snapshotOf(p: Combatant): ParticipantSnapshot {
    const participantId = p.id;
    const statuses = p.character?.statusEffects ?? p.enemy?.statusEffects ?? p.npc?.statusEffects ?? [];
    const traits = combineStatuses(statuses.map((s) => this.content.findById('status_effects', s.statusId)));

    if (p.character) {
      const c = p.character;
      const klass = this.content.findById('classes', c.classId);
      const equipped = this.characters.equippedEffects(c);
      traits.onWeaponHit.push(...equipped.onWeaponHit);
      return {
        participantId,
        kind: 'character',
        refId: c.id,
        name: c.name,
        isParty: true,
        team: p.team,
        traits,
        stats: addStats(equipped.stats, traits.stats),
        armor: c.armor + equipped.armorBonus,
        equipment: c.equipment + equipped.equipmentBonus,
        hp: c.currentHp,
        maxHp: this.characters.maxVitals(c).hp,
        damageSinceTurn: p.damageSinceTurn,
        mp: c.currentMp,
        classId: c.classId,
        classAccuracyBonus: (klass.accuracyBonus ?? 0) - (equipped.isBurdened ? BURDEN.accuracy : 0),
        classMainStat: klass.mainStat,
        weaponDamage: traits.weaponDamage ?? equipped.weaponDamage,
        weaponRange: traits.weaponDamage ? 1 : equipped.weaponRange,
        lifeSteal: equipped.lifeSteal,
        posX: p.posX,
        posY: p.posY,
      };
    }
    if (p.enemy) {
      const template = this.content.findById('enemies', p.enemy.enemyId);
      return {
        participantId,
        kind: 'enemy',
        refId: p.enemy.id,
        name: p.enemy.displayName ?? template.name,
        isParty: isPartySide(p),
        team: p.team,
        traits,
        stats: addStats({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: template.speed }, traits.stats),
        armor: template.defense,
        equipment: template.defense,
        hp: p.enemy.currentHp,
        maxHp: template.hp,
        damageSinceTurn: 0,
        classAccuracyBonus: template.accuracy ?? 0,
        weaponDamage: traits.weaponDamage ?? enemyWeaponDamage(template.damage),
        weaponRange: template.range ?? 1,
        lifeSteal: 0,
        posX: p.posX,
        posY: p.posY,
      };
    }
    if (p.npc) {
      return {
        participantId,
        kind: 'npc',
        refId: p.npc.id,
        name: p.npc.name,
        isParty: true,
        team: p.team,
        traits,
        stats: addStats(NPC_STATS, traits.stats),
        armor: 0,
        equipment: 0,
        hp: p.npc.currentHp ?? 0,
        maxHp: p.maxHp ?? p.npc.currentHp ?? 0,
        damageSinceTurn: 0,
        classAccuracyBonus: p.npc.accuracy,
        weaponDamage: traits.weaponDamage ?? p.npc.weaponDamage ?? undefined,
        weaponRange: 1,
        lifeSteal: 0,
        posX: p.posX,
        posY: p.posY,
      };
    }
    throw new BadRequestException('Este participante ya no existe.');
  }

  assertMainAction(field: Field, actorParticipantId: string) {
    if (field.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    const current = sortByInitiative(field.participants)[field.turnIndex];
    if (!current || current.id !== actorParticipantId) {
      throw new BadRequestException('No es tu turno todavía.');
    }
    if (current.usedMainAction) {
      const statuses = (current.character ?? current.enemy ?? current.npc)?.statusEffects ?? [];
      const block = statuses.map((s) => this.content.findById('status_effects', s.statusId)).find((s) => s.numericEffect?.type === 'cannot_use_main_action');
      if (block) throw new BadRequestException(`${block.name}: este turno no puedes atacar ni usar habilidades, pero sí moverte y usar un objeto.`);
      throw new BadRequestException('Ya has usado tu acción principal este turno.');
    }
  }

  /** Todos los combatientes. Los que intervienen en una acción salen siempre de la misma lista, para que compartan la vida actual */
  snapshotsOf(field: Field) {
    const all = inReadingOrder(field).map((p) => this.standOn(field, this.snapshotOf(p)));
    const find = (id: string) => {
      const found = all.find((s) => s.participantId === id);
      if (!found) throw new NotFoundException('Participante no encontrado en este combate.');
      return found;
    };
    return { all, find };
  }

  /** Pone al día dónde está y lo que le estorba el terreno: se llama otra vez si se mueve antes de atacar */
  private standOn(field: Field, snapshot: ParticipantSnapshot): ParticipantSnapshot {
    const p = findCombatant(field, snapshot.participantId);
    const { posX, posY } = p;
    const hamperedBy = posX === null || posY === null ? undefined : groundOf(this.content, field, p).hampers({ x: posX, y: posY })?.name;
    return Object.assign(snapshot, { posX, posY, hamperedBy });
  }

  /** Ya se ha acercado: dónde está ahora y cómo ha llegado. Devuelve la frase si se ha quedado por el camino */
  private arrive(field: Field, actor: ParticipantSnapshot, { harm }: AutoMove, effects: string[]): string | null {
    this.standOn(field, actor);
    if (!harm) return null;
    actor.hp = harm.hpAfter;
    if (harm.hpAfter <= 0 || harm.combatEnded) return harm.notes.map((note) => `${note}.`).join(' ');
    effects.push(...harm.notes);
    return null;
  }

  async consumeMainAction(actorParticipantId: string) {
    await this.prisma.combatParticipant.update({
      where: { id: actorParticipantId },
      data: { usedMainAction: true },
    });
  }

  /** `field`: el combate, si quien llama ya lo ha leído y no ha cambiado desde entonces */
  async useSkill(dto: UseSkillDto, field?: Field) {
    field ??= await loadField(this.prisma, dto.combatId);
    this.assertMainAction(field, dto.actorParticipantId);

    const { all: others, find } = this.snapshotsOf(field);
    const actor = find(dto.actorParticipantId);
    if (actor.hp <= 0) {
      throw new BadRequestException('No puedes actuar mientras estás inconsciente (HP ≤ 0).');
    }
    const skill = await this.resolveSkill(actor, dto.skillId);
    if (actor.traits.blocksMagic && isSpell(skill)) {
      throw new BadRequestException(`Estás silenciado: no puedes usar "${skill.name}".`);
    }
    this.assertCanPay(actor, skill);

    const onSelf = skillTarget(skill) === 'self' || dto.targetParticipantId === dto.actorParticipantId;
    const aimed = onSelf ? actor : find(dto.targetParticipantId);
    this.assertValidTarget(actor, aimed, skill);
    this.assertHealsSomeone(actor, aimed, skill, others);

    const movement = onSelf
      ? { inRange: true, moved: 0, distanceRemaining: 0, harm: null }
      : await this.movement.moveIntoRange(field, dto.actorParticipantId, dto.targetParticipantId, skillRange(skill, actor.weaponRange));
    const effects: string[] = [];
    const cutShort = this.arrive(field, actor, movement, effects);
    // Un área alcanza igual a los dos: contra ella no vale ponerse delante
    const target = movement.inRange && dealsDamage(skill) && !skill.area ? this.interceptedBy(field, actor, aimed, others, effects) : aimed;
    const base = {
      isSupport: !dealsDamage(skill),
      hit: false,
      moved: movement.moved,
      actor,
      target,
      skill,
      damage: 0,
      /** Frases en español con todo lo que ha pasado además del daño al objetivo */
      effects,
      combatEnded: null as CombatOutcome,
    };
    if (cutShort) return { ...base, message: cutShort, combatEnded: movement.harm!.combatEnded };
    if (!movement.inRange) {
      return { ...base, outOfRange: true, distanceRemaining: movement.distanceRemaining };
    }

    await this.payCost(actor, skill);
    await this.consumeMainAction(dto.actorParticipantId);

    const outcome = dealsDamage(skill)
      ? await this.resolveDamageSkill(field, actor, target, skill, others, base.effects)
      : { hit: false, struck: [] as ParticipantSnapshot[] };

    const hpBefore = target.hp;
    let landed = outcome.hit;
    for (const effect of skillEffects(skill)) {
      if (await this.applyEffect(dto.combatId, actor, target, skill, effect, others, outcome.struck, base.effects)) landed = true;
    }

    const { struck, ...payload } = outcome;
    return {
      ...base,
      ...payload,
      hit: base.isSupport ? landed : outcome.hit,
      ...(base.isSupport ? { healing: Math.max(0, target.hp - hpBefore) } : {}),
      targetHpAfter: target.hp,
      combatEnded: await this.finishIfDecided(field, others),
    };
  }

  /** Se mira con la vida que ha dejado el golpe, sin volver a leer: la base solo se consulta si de verdad acaba */
  private async finishIfDecided({ id: combatId, pvp }: Field, all: ParticipantSnapshot[]): Promise<CombatOutcome> {
    if (endsAtFirstBlood(pvp)) return this.lifecycle.checkAndFinishCombat(combatId); // cualquier herida lo acaba
    const standing = all.map((s) => ({ [s.kind]: { currentHp: s.hp }, isAlly: s.isParty, team: s.team }));
    return combatOutcome(standing) ? this.lifecycle.checkAndFinishCombat(combatId) : null;
  }

  private assertValidTarget(actor: ParticipantSnapshot, target: ParticipantSnapshot, skill: any) {
    const aim = skillTarget(skill);
    if (aim === 'self') return;
    if (aim === 'enemy') {
      if (!canStrike(actor, target)) throw new BadRequestException(`"${skill.name}" no se puede usar sobre ${actor === target ? 'uno mismo' : target.name}.`);
      if (target.hp <= 0) throw new BadRequestException('El objetivo ya está fuera de combate.');
      return;
    }
    if (!sameSide(actor, target)) throw new BadRequestException(`"${skill.name}" solo se puede usar sobre un aliado.`);
    const revives = skillEffects(skill).some((e) => e.type === 'revive');
    if (revives && target.hp > 0) throw new BadRequestException(`"${skill.name}" solo sirve con un aliado caído.`);
    if (!revives && target.hp <= 0) throw new BadRequestException('Ese aliado ha caído: hay que reanimarlo.');
  }

  /** Una habilidad que solo cura no gasta el turno ni el recurso de un jugador si no hay a quien curar */
  private assertHealsSomeone(actor: ParticipantSnapshot, target: ParticipantSnapshot, skill: any, others: ParticipantSnapshot[]) {
    const effects = skillEffects(skill);
    if (actor.kind !== 'character' || dealsDamage(skill) || effects.length === 0 || effects.some((e) => e.type !== 'heal')) return;
    const reached = effects.flatMap((e) => ('on' in e && e.on === 'allies' ? others.filter((o) => o.hp > 0 && sameSide(o, actor)) : 'on' in e && e.on === 'self' ? [actor] : [target]));
    if (reached.some((r) => r.hp < r.maxHp)) return;
    const [only, another] = new Set(reached);
    throw new BadRequestException(`${another ? 'Todos tienen ya' : only === actor ? 'Ya tienes' : `${only.name} ya tiene`} toda la vida: "${skill.name}" no serviría de nada. No has gastado el turno.`);
  }

  /** Golpea al objetivo y a los enemigos que pille el área sin un muro en medio (los aliados solo reciben si son el objetivo); con un hechizo repetido, dos veces */
  private async resolveDamageSkill(field: Field, actor: ParticipantSnapshot, target: ParticipantSnapshot, skill: any, others: ParticipantSnapshot[], notes: string[]) {
    const secondary = skill.area
      ? others.filter(
          (o) =>
            o !== target && o.hp > 0 && isFoe(actor, o) && (skill.area === 'all' || (this.movement.distanceBetween(target, o) <= skill.area && this.movement.sees(field, target, o))),
        )
      : [];

    const repeats = isSpell(skill) && actor.traits.repeatSpellStatusIds.length > 0;
    if (repeats) {
      await this.removeStatuses(actor, actor.traits.repeatSpellStatusIds);
      notes.push(`${skill.name} se lanza dos veces`);
    }

    const struck = new Set<ParticipantSnapshot>();
    let main: Awaited<ReturnType<CombatAttackService['strike']>> | null = null;
    let mainDamage = 0;
    for (let cast = 0; cast < (repeats ? 2 : 1); cast++) {
      for (const victim of [target, ...secondary]) {
        if (victim.hp <= 0 || actor.hp <= 0) continue;
        const result = await this.strike(actor, victim, skill, notes);
        if (result.hit) struck.add(victim);
        if (victim === target) {
          mainDamage += result.damage;
          if (!main || (!main.hit && result.hit)) main = result;
        } else {
          notes.push(result.hit ? `${victim.name} recibe ${result.damage} de daño${victim.hp <= 0 ? ' y cae' : ''}` : `${victim.name} evita el golpe`);
        }
      }
    }
    return { ...main!, damage: mainDamage, struck: [...struck] };
  }

  /**
   * Aplica un efecto de la habilidad a quien corresponda. Los efectos dañinos de
   * una habilidad sin golpe se resisten: con `chance` si la define, y si no con
   * una tirada contra la Armadura Mágica. Devuelve si ha afectado a alguien.
   */
  private async applyEffect(
    combatId: string,
    actor: ParticipantSnapshot,
    target: ParticipantSnapshot,
    skill: any,
    effect: SkillEffect,
    others: ParticipantSnapshot[],
    struck: ParticipantSnapshot[],
    notes: string[],
  ): Promise<boolean> {
    if (effect.type === 'summon') return this.summon(combatId, actor, effect, notes);
    if (effect.type === 'life_steal') return false; // se resuelve en cada golpe

    const alive = others.filter((o) => o.hp > 0);
    const recipients = {
      target: dealsDamage(skill) ? struck : [target],
      self: [actor],
      allies: alive.filter((o) => sameSide(o, actor)),
      enemies: alive.filter((o) => isFoe(actor, o)),
    }[effect.on ?? 'target']
      .filter((r) => (effect.type === 'revive' ? r.hp <= 0 : r.hp > 0));

    let landed = false;
    for (const recipient of recipients) {
      // También se resiste el aliado al que se ataca a propósito
      const attacked = isFoe(actor, recipient) || (skillTarget(skill) === 'enemy' && recipient === target);
      const rollsToResist = !dealsDamage(skill) && attacked;
      const lands = effect.chance !== undefined ? Math.random() < effect.chance : !rollsToResist || this.overcomesResistance(actor, recipient, skill);
      if (!lands) {
        if (rollsToResist) notes.push(`${recipient.name} resiste`);
        continue;
      }
      landed = true;

      switch (effect.type) {
        case 'status': {
          const def = this.content.findById('status_effects', effect.statusId);
          if (!(await this.applyStatus(recipient, effect))) {
            notes.push(`${recipient.name} aún está prevenido: ${def.name} no le afecta`);
            break;
          }
          notes.push(`${recipient.name}: ${def.name} (${effect.duration} ${effect.duration === 1 ? 'turno' : 'turnos'})`);
          break;
        }
        case 'heal': {
          const before = recipient.hp;
          const modifier = effect.stat ? abilityModifier(actor.stats[effect.stat as keyof CoreStats]) : 0;
          // Un enemigo cura con el `damage` de su ficha, igual que pega: así sirve a cualquier nivel
          const rolled = actor.kind === 'enemy' ? rollWeaponDamage(actor.weaponDamage, actor.stats).total : rollDice(effect.dice ?? 8) + modifier;
          const amount = effect.maxHpRatio
            ? Math.round(recipient.maxHp * effect.maxHpRatio)
            : Math.max(1, Math.round(rolled * (effect.multiplier ?? 1)));
          await this.healParticipant(recipient, amount);
          notes.push(`${recipient.name} recupera ${recipient.hp - before} de vida`);
          break;
        }
        case 'revive':
          await this.healParticipant(recipient, Math.max(1, Math.round(recipient.maxHp * effect.maxHpRatio)));
          notes.push(`${recipient.name} vuelve en pie con ${recipient.hp} de vida`);
          break;
        case 'lose_hp': {
          // Un sacrificio nunca derriba a quien lo hace
          const loss = Math.min(recipient.hp - 1, Math.round(recipient.maxHp * effect.maxHpRatio));
          await this.applyDamageToParticipant(recipient, loss);
          notes.push(`${recipient.name} sacrifica ${loss} de vida`);
          break;
        }
        case 'movement':
          await this.prisma.combatParticipant.update({
            where: { id: recipient.participantId },
            data: { movementLeft: { increment: effect.amount } },
          });
          notes.push(`${recipient.name} gana ${effect.amount} de movimiento`);
          break;
      }
    }
    return landed;
  }

  private overcomesResistance(actor: ParticipantSnapshot, recipient: ParticipantSnapshot, skill: any): boolean {
    const stat = CombatAttackService.spellStat(skill, actor);
    const bonus = (skill.accuracyBonus ?? 0) + actor.classAccuracyBonus + actor.traits.accuracy;
    return rollAttack(abilityModifier(actor.stats[stat]), bonus, magicalDefense(recipient.stats, recipient.equipment, recipient.traits.magicArmor), Math.random, !!actor.hamperedBy).hit;
  }

  /** Crea criaturas de enemies.json en el bando de quien las invoca; actúan las últimas de cada ronda */
  private async summon(combatId: string, actor: ParticipantSnapshot, effect: Extract<SkillEffect, { type: 'summon' }>, notes: string[]) {
    const template = this.content.findById('enemies', effect.enemyId);
    const combat = await this.prisma.combat.findUniqueOrThrow({
      where: { id: combatId },
      include: { participants: { include: { enemy: { select: { displayName: true } } } } },
    });
    const names = combat.participants.flatMap((p) => p.enemy?.displayName ?? []);
    const origin = await this.prisma.combatParticipant.findUniqueOrThrow({ where: { id: actor.participantId } });
    const occupied = combat.participants.flatMap((p) => (p.posX === null || p.posY === null ? [] : [{ x: p.posX, y: p.posY }]));
    let initiative = Math.min(...combat.participants.map((p) => p.initiative));

    let created = 0;
    for (let i = 0; i < (effect.count ?? 1); i++) {
      const cell = origin.posX === null || origin.posY === null ? null : nearestFreeCell({ x: origin.posX, y: origin.posY }, occupied, groundOf(this.content, combat));
      if (cell) occupied.push(cell);
      else if (origin.posX !== null) break; // mapa lleno
      // Por debajo de toda iniciativa: así no se desplaza `turnIndex`
      initiative -= 1;
      const displayName = nextEnemyName(names, template.name);
      names.push(displayName);
      await this.prisma.combatParticipant.create({
        data: {
          combat: { connect: { id: combatId } },
          enemy: { create: { enemyId: template.id, displayName, currentHp: template.hp, campaign: { connect: { id: combat.campaignId } } } },
          initiative,
          movementLeft: movementFor(template.speed),
          posX: cell?.x,
          posY: cell?.y,
          isAlly: actor.isParty,
          team: actor.team,
          isSummon: true,
          summonTurnsLeft: effect.duration,
        },
      });
      created++;
    }
    if (created > 0) notes.push(`${actor.name} invoca a ${template.name}${created > 1 ? ` (×${created})` : ''}`);
    return created > 0;
  }

  /**
   * Un golpe: tirada de ataque, daño y todo lo que los estados de ambos cambian
   * (precisión, multiplicadores, escudos, espinas, veneno en el arma, esquiva).
   * Actualiza la vida de `actor` y `target`. Sin `skill`, es un ataque básico.
   */
  private async strike(actor: ParticipantSnapshot, target: ParticipantSnapshot, skill: any | null, notes: string[]) {
    // El daño de un enemigo sale siempre de su ficha, también en sus hechizos
    const damageSource: 'weapon' | 'stat' = skill?.damageSource === 'stat' && actor.kind === 'character' ? 'stat' : 'weapon';
    const isMagic = skill?.school === 'magic';
    const targetArmor = isMagic
      ? magicalDefense(target.stats, target.equipment, target.traits.magicArmor)
      : physicalDefense(target.stats, target.armor, target.traits.armor);
    const attackStatKey: keyof CoreStats =
      damageSource === 'weapon' ? weaponAttackStat(actor.weaponDamage) : CombatAttackService.spellStat(skill, actor);
    const attackerModifier = abilityModifier(actor.stats[attackStatKey]);
    const bonus = (actor.classAccuracyBonus ?? 0) + (skill?.accuracyBonus ?? 0) + actor.traits.accuracy;
    const attack = rollAttack(attackerModifier, bonus, targetArmor, Math.random, !!actor.hamperedBy);
    const roll = {
      attackRoll: attack.roll,
      attackTotal: attack.total,
      attackerModifier,
      attackStatAbbr: statAbbr(attackStatKey),
      targetArmor,
      ...(attack.discarded === undefined ? {} : { disadvantage: { from: actor.hamperedBy, discarded: attack.discarded } }),
      defenseType: (isMagic ? 'magical' : 'physical') as DefenseType, // qué defensa es `targetArmor`, para nombrarla en el registro
    };

    if (target.traits.evadeStatusIds.length > 0) {
      await this.removeStatuses(target, target.traits.evadeStatusIds);
      target.traits.evadeStatusIds = [];
      notes.push(`${target.name} esquiva el ataque`);
      return { ...roll, hit: false, evaded: true, damage: 0, targetHpAfter: target.hp };
    }
    if (!attack.hit) return { ...roll, hit: false, damage: 0, targetHpAfter: target.hp };

    const critPercent = Math.max(0, critChance(actor.stats) + (skill?.critBonus ?? 0) * 100 + actor.traits.crit);
    const isCritical = attack.isNatural20 || resolveCritical(critPercent);

    let rawTotal: number;
    let damagePayload: Record<string, unknown>;
    if (damageSource === 'weapon') {
      const weaponRoll = rollWeaponDamage(actor.weaponDamage, actor.stats);
      const bonusRoll = skill?.bonusDamageDie ? rollDice(skill.bonusDamageDie) : 0;
      rawTotal = weaponRoll.total + bonusRoll;
      damagePayload = {
        damageSource,
        weaponNotation: weaponRoll.notation,
        weaponRolls: weaponRoll.rolls,
        weaponFlatModifier: weaponRoll.flatModifier,
        weaponStatModifier: weaponRoll.statModifier ? { abbr: statAbbr(weaponRoll.statModifier.key), value: weaponRoll.statModifier.value } : null,
        bonusDamageDie: skill?.bonusDamageDie ?? null,
        bonusDamageRoll: skill?.bonusDamageDie ? bonusRoll : null,
      };
    } else {
      const damageDie = skill.damageDie ?? 6;
      const damageRoll = rollDice(damageDie);
      rawTotal = damageRoll + attackerModifier;
      damagePayload = { damageSource, damageDie, damageRoll, mainStatValue: attackerModifier, mainStatAbbr: statAbbr(attackStatKey) };
    }

    // En el mismo orden en que se aplican, para poder enseñar la cuenta entera
    const multipliers = [
      { label: skill?.name ?? 'habilidad', value: skill?.damageMultiplier ?? 1 },
      { label: 'crítico', value: isCritical ? CRIT_DAMAGE_MULTIPLIER : 1 },
      { label: `estados de ${actor.name}`, value: actor.traits.damageMultiplier },
      { label: `estados de ${target.name}`, value: target.traits.damageTakenMultiplier },
    ].filter((m) => m.value !== 1);
    const dealt = Math.max(1, rawTotal * (skill?.damageMultiplier ?? 1) * (isCritical ? CRIT_DAMAGE_MULTIPLIER : 1) * actor.traits.damageMultiplier);
    const taken = damageTaken(dealt, target.traits);
    const damage = this.endured(target, taken);
    if (damage === 0) notes.push(`${target.name} es inmune al daño`);

    const hpBefore = target.hp;
    await this.applyDamageToParticipant(target, await this.absorbDamage(target, damage, notes));

    if (skill?.damageSource !== 'stat') {
      for (const status of target.hp > 0 ? actor.traits.onWeaponHit : []) {
        if (await this.applyStatus(target, status)) notes.push(`${target.name}: ${this.content.findById('status_effects', status.statusId).name}`);
      }
    }

    const drained = skillEffects(skill ?? {}).reduce((sum, e) => sum + (e.type === 'life_steal' ? e.ratio : 0), actor.lifeSteal);
    if (drained > 0 && hpBefore > target.hp) {
      const before = actor.hp;
      await this.healParticipant(actor, Math.round((hpBefore - target.hp) * drained));
      if (actor.hp > before) notes.push(`${actor.name} recupera ${actor.hp - before} de vida`);
    }

    const reflected = Math.round(damage * target.traits.reflectDamage);
    if (reflected > 0) {
      const suffered = await this.dealFlatDamage(actor, reflected, notes);
      if (suffered > 0) notes.push(`${actor.name} sufre ${suffered} de daño reflejado${actor.hp <= 0 ? ' y cae' : ''}`);
    }

    const critReason = !isCritical ? null : attack.isNatural20 ? 'natural20' : 'chance';
    return { ...roll, ...damagePayload, hit: true, isCritical, critReason, critPercent, multipliers, damage, endured: taken - damage, targetHpAfter: target.hp };
  }

  /** Los escudos se gastan antes que la vida; devuelve el daño que pasa */
  private async absorbDamage(target: ParticipantSnapshot, damage: number, notes: string[]): Promise<number> {
    const remaining = await absorbWithShields(this.prisma, this.ownerOf(target), damage);
    if (remaining < damage) notes.push(`${target.name} absorbe ${damage - remaining} de daño`);
    return remaining;
  }

  /** Solo los personajes, y no entre ellos: un enemigo no aguanta más por ser atacado entre todos */
  private endured(target: ParticipantSnapshot, damage: number): number {
    return target.kind === 'character' && target.team === null ? endure(damage, target.damageSinceTurn, target.maxHp) : damage;
  }

  /**
   * Daño que no sale de una tirada (agua bendita, espinas): también cuentan la
   * inmunidad, la reducción y los escudos. Devuelve la vida perdida.
   */
  async dealFlatDamage(target: ParticipantSnapshot, amount: number, notes: string[]): Promise<number> {
    const damage = this.endured(target, damageTaken(amount, target.traits));
    if (damage === 0) notes.push(`${target.name} es inmune al daño`);
    const before = target.hp;
    await this.applyDamageToParticipant(target, await this.absorbDamage(target, damage, notes));
    return before - target.hp;
  }

  /**
   * Un personaje solo usa habilidades aprendidas, con los valores de su rango;
   * un enemigo, las de su ficha.
   */
  private async resolveSkill(actor: ParticipantSnapshot, skillId: string) {
    const skill = this.content.findById('skills', skillId);
    if (actor.kind !== 'character') return skill;

    const learned = await this.prisma.characterSkill.findUnique({
      where: { characterId_skillId: { characterId: actor.refId, skillId } },
      include: { character: { select: { level: true } } },
    });
    if (!learned) throw new BadRequestException(`No has aprendido "${skill.name}".`);
    const required = skillRequiredLevel(this.content.findById('classes', actor.classId!), skillId);
    if (learned.character.level < required) throw new BadRequestException(`"${skill.name}" está bloqueada hasta que vuelvas al nivel ${required}.`);
    return applySkillRank(skill, learned.rank);
  }

  private assertCanPay(actor: ParticipantSnapshot, skill: any) {
    if (actor.kind === 'character' && (actor.mp ?? 0) < (skill.cost ?? 0)) {
      const { resourceName } = this.content.findById('classes', actor.classId!);
      throw new BadRequestException(`No tienes ${resourceName ?? 'recurso'} suficiente para esta habilidad: cuesta ${skill.cost} y te quedan ${actor.mp ?? 0}.`);
    }
  }

  private async payCost(actor: ParticipantSnapshot, skill: any) {
    const cost = skill.cost ?? 0;
    if (actor.kind !== 'character' || cost <= 0) return;
    await this.prisma.character.update({ where: { id: actor.refId }, data: { currentMp: { decrement: cost } } });
  }

  /** Cura (o reanima) a un combatiente sin pasar de su vida máxima */
  private async healParticipant(target: ParticipantSnapshot, amount: number): Promise<void> {
    const newHp = Math.max(target.hp, Math.min(target.maxHp, target.hp + amount));
    await this.setHp(target, newHp);
  }

  private ownerOf(target: ParticipantSnapshot): StatusOwner {
    if (target.kind === 'character') return { characterId: target.refId };
    return target.kind === 'npc' ? { npcInstanceId: target.refId } : { enemyInstanceId: target.refId };
  }

  applyStatus(target: ParticipantSnapshot, status: StatusApplication): Promise<boolean> {
    return applyStatusEffect(this.prisma, this.ownerOf(target), status, this.content.findById('status_effects', status.statusId));
  }

  private async removeStatuses(target: ParticipantSnapshot, statusIds: string[]) {
    await this.prisma.statusEffectInstance.deleteMany({ where: { ...this.ownerOf(target), statusId: { in: statusIds } } });
  }

  /**
   * Ataque de oportunidad: ejecutado cuando un personaje se aleja de un
   * enemigo adyacente. No requiere turno del atacante ni consume acción.
   */
  async opportunityAttack(dto: BasicAttackDto) {
    const field = await loadField(this.prisma, dto.combatId);
    const { all, find } = this.snapshotsOf(field);
    const actor = find(dto.actorParticipantId);
    const effects: string[] = [];
    const target = this.interceptedBy(field, actor, find(dto.targetParticipantId), all, effects);

    // No se mueve ni se verifica alcance (el ataque se ejecuta desde la posición actual)
    const result = await this.strike(actor, target, null, effects);
    return {
      ...result,
      isOpportunityAttack: true,
      actor,
      target,
      effects,
      combatEnded: await this.finishIfDecided(field, all),
    };
  }

  /** `field`: como en `useSkill` */
  async basicAttack(dto: BasicAttackDto, field?: Field) {
    field ??= await loadField(this.prisma, dto.combatId);
    this.assertMainAction(field, dto.actorParticipantId);

    const { all, find } = this.snapshotsOf(field);
    const actor = find(dto.actorParticipantId);
    const target = find(dto.targetParticipantId);

    // Validar que el actor esté vivo
    if (actor.hp <= 0) {
      throw new BadRequestException('No puedes actuar mientras estás inconsciente (HP ≤ 0).');
    }

    // Validar que el objetivo esté vivo
    if (target.hp <= 0) {
      throw new BadRequestException('El objetivo ya está fuera de combate.');
    }
    if (!canStrike(actor, target)) throw new BadRequestException(`No puedes atacar a ${actor.participantId === target.participantId ? 'tu propio personaje' : target.name}.`);

    const movement = await this.movement.moveIntoRange(field, dto.actorParticipantId, dto.targetParticipantId, actor.weaponRange);
    const effects: string[] = [];
    const cutShort = this.arrive(field, actor, movement, effects);
    if (cutShort) return { hit: false, isBasicAttack: true, moved: movement.moved, actor, target, damage: 0, message: cutShort, combatEnded: movement.harm!.combatEnded };
    if (!movement.inRange) {
      return {
        hit: false,
        isBasicAttack: true,
        outOfRange: true,
        moved: movement.moved,
        distanceRemaining: movement.distanceRemaining,
        actor,
        target,
        damage: 0,
        combatEnded: null as CombatOutcome,
      };
    }

    await this.consumeMainAction(dto.actorParticipantId);

    const struck = this.interceptedBy(field, actor, target, all, effects);
    const result = await this.strike(actor, struck, null, effects);
    return {
      ...result,
      isBasicAttack: true,
      moved: movement.moved,
      actor,
      target: struck,
      effects,
      combatEnded: await this.finishIfDecided(field, all),
    };
  }

  /** Quien se ha puesto delante del objetivo se lleva el golpe, si sigue a su lado y puede reaccionar */
  private interceptedBy(field: Field, actor: ParticipantSnapshot, target: ParticipantSnapshot, all: ParticipantSnapshot[], notes: string[]): ParticipantSnapshot {
    const { guardedById } = findCombatant(field, target.participantId);
    const guard = guardedById && guardedById !== actor.participantId ? all.find((s) => s.participantId === guardedById) : null;
    if (!guard) return target;
    if (guard.hp <= 0 || guard.traits.cannotReact || !sameSide(guard, target) || this.movement.distanceBetween(guard, target) > 1) return target;
    notes.push(`${guard.name} protege a ${target.name} y recibe el golpe`);
    return guard;
  }

  /**
   * Acción principal sin atacar. Sin objetivo se defiende: se pone el estado
   * marcado con `defendAction` en status_effects.json. Con un aliado, se coloca
   * a su lado y recibe los golpes que le dirijan. Los dos, hasta su próximo turno.
   */
  async guard({ combatId, actorParticipantId, targetParticipantId }: GuardDto): Promise<string> {
    const field = await loadField(this.prisma, combatId);
    this.assertMainAction(field, actorParticipantId);
    const { find } = this.snapshotsOf(field);
    const actor = find(actorParticipantId);
    if (actor.hp <= 0) throw new BadRequestException('No puedes actuar mientras estás inconsciente (HP ≤ 0).');

    if (!targetParticipantId || targetParticipantId === actorParticipantId) {
      const defend = this.content.findAll('status_effects').find((s) => s.defendAction);
      if (!defend) throw new BadRequestException('En este juego no hay ninguna defensa definida.');
      await this.consumeMainAction(actorParticipantId);
      await this.applyStatus(actor, { statusId: defend.id, duration: defend.defaultDuration ?? 1 });
      return `${actor.name} se defiende.`;
    }

    const ally = find(targetParticipantId);
    if (!sameSide(actor, ally)) throw new BadRequestException('Solo puedes proteger a alguien de tu bando.');
    if (ally.hp <= 0) throw new BadRequestException(`${ally.name} ha caído: hay que reanimarlo.`);
    const { inRange } = await this.movement.moveIntoRange(field, actorParticipantId, targetParticipantId, 1);
    if (!inRange) throw new BadRequestException(`No llegas junto a ${ally.name} para protegerlo.`);
    await this.consumeMainAction(actorParticipantId);
    await this.prisma.combatParticipant.update({ where: { id: targetParticipantId }, data: { guardedById: actorParticipantId } });
    return `${actor.name} protege a ${ally.name}: recibirá los golpes que le dirijan mientras siga a su lado.`;
  }

  async applyDamageToParticipant(target: ParticipantSnapshot, damage: number): Promise<number> {
    const before = target.hp;
    await this.setHp(target, Math.max(0, target.hp - damage));
    if (target.kind === 'character' && target.hp < before) {
      target.damageSinceTurn += before - target.hp;
      await this.prisma.combatParticipant.update({ where: { id: target.participantId }, data: { damageSinceTurn: target.damageSinceTurn } });
    }
    return target.hp;
  }

  private async setHp(target: ParticipantSnapshot, hp: number) {
    const data = { currentHp: hp, isAlive: hp > 0 };
    if (target.kind === 'character') await this.prisma.character.update({ where: { id: target.refId }, data });
    else if (target.kind === 'enemy') await this.prisma.enemyInstance.update({ where: { id: target.refId }, data });
    else await this.prisma.npcInstance.update({ where: { id: target.refId }, data: { currentHp: hp } });
    if (hp <= 0) await clearStatusEffects(this.prisma, this.ownerOf(target));
    const hasRisen = hp > 0 && target.hp <= 0;
    // Al caer o levantarse, la cuenta de la salvación empieza de cero
    if (target.kind === 'character' && hp > 0 !== target.hp > 0) {
      await this.prisma.combatParticipant.update({ where: { id: target.participantId }, data: { deathSuccesses: 0, deathFailures: 0 } });
    }
    target.hp = hp;
    if (hasRisen) await this.movement.makeRoom(target.participantId);
  }

  /** El máster pone un estado con los turnos justos que elige, o lo quita con 0. Devuelve la frase para el registro */
  async dmSetStatus(participantId: string, statusId: string, duration: number): Promise<string> {
    if (!Number.isInteger(duration) || duration < 0 || duration > MAX_STATUS_TURNS) {
      throw new BadRequestException(`Los turnos deben ser un número entre 1 y ${MAX_STATUS_TURNS}.`);
    }
    const { name, thenImmune } = this.content.findById('status_effects', String(statusId));
    const { combat } = await this.prisma.combatParticipant.findUniqueOrThrow({ where: { id: participantId }, select: { combat: { select: { status: true } } } });
    if (combat.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    const target = await this.snapshot(participantId);
    if (target.hp <= 0) throw new BadRequestException(`${target.name} está fuera de combate: los estados no le afectan.`);

    // Sin esto se quedaría la duración mayor, y no la elegida, o no le afectaría por estar prevenido
    await this.removeStatuses(target, thenImmune ? [statusId, thenImmune.statusId] : [statusId]);
    if (duration === 0) return `El máster le quita ${name} a ${target.name}.`;
    await this.applyStatus(target, { statusId, duration });
    return `El máster le pone ${name} a ${target.name} (${duration} ${duration === 1 ? 'turno' : 'turnos'}).`;
  }

  /** El máster sube o baja la vida de un combatiente, también para levantar a un caído */
  async dmAdjustHp(participantId: string, delta: number) {
    if (!Number.isSafeInteger(delta)) throw new BadRequestException('La cantidad debe ser un número entero.');
    const { leftAs, combat } = await this.prisma.combatParticipant.findUniqueOrThrow({ where: { id: participantId }, select: { leftAs: true, combat: { select: { status: true } } } });
    // Si acaba justo antes, difundirlo otra vez dejaría en pantalla un combate que ya no existe
    if (combat.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    if (leftAs) throw new BadRequestException('Ya no está en el combate.');
    const target = await this.snapshot(participantId);
    const before = target.hp;
    await this.setHp(target, Math.max(0, Math.min(target.maxHp, target.hp + delta)));

    const participant = await this.prisma.combatParticipant.findUniqueOrThrow({
      where: { id: participantId },
      include: { character: true, enemy: true, npc: { select: NPC_IN_COMBAT } },
    });
    return {
      entity: (participant.character ?? participant.enemy ?? participant.npc)!,
      /** Lo que ha cambiado de verdad, sin pasar de 0 ni del máximo */
      applied: target.hp - before,
      combatEnded: await this.lifecycle.checkAndFinishCombat(participant.combatId),
    };
  }
}
