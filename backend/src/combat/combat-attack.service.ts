import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';
import { CombatMovementService } from './combat-movement.service';
import { CombatLifecycleService, CombatOutcome } from './combat-lifecycle.service';
import { OpportunityAttackEvent } from './events/opportunity-attack.event';
import {
  CoreStats,
  CRIT_DAMAGE_MULTIPLIER,
  abilityModifier,
  critChance,
  enemyWeaponDamage,
  magicalDefense,
  physicalDefense,
  resolveCritical,
  rollAttack,
  rollDice,
  rollWeaponDamage,
  statAbbr,
  weaponAttackStat,
} from './combat.formulas';
import { NPC_STATS } from './combat.sides';
import { SupportEffect, applySkillRank, dealsDamage, lifeStealRatio, statusOnHit, supportEffect } from './combat.skills';

interface ParticipantSnapshot {
  participantId: string;
  kind: 'character' | 'enemy' | 'npc';
  refId: string;
  stats: CoreStats;
  armor: number;
  equipment: number;
  hp: number;
  mp?: number;
  classAccuracyBonus: number;
  weaponDamage?: string;
  posX: number | null;
  posY: number | null;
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

  /** Construye la instantánea de estadísticas de un participante para resolver ataques */
  async snapshot(participantId: string): Promise<ParticipantSnapshot> {
    const p = await this.prisma.combatParticipant.findUnique({
      where: { id: participantId },
      include: { character: true, enemy: true, npc: true },
    });
    if (!p) throw new NotFoundException('Participante no encontrado en este combate.');

    if (p.character) {
      const c = p.character;
      const klass = this.content.findById('classes', c.classId);
      const equipped = await this.characters.getEquippedEffects(c.id);
      return {
        participantId,
        kind: 'character',
        refId: c.id,
        stats: equipped.stats,
        armor: c.armor + equipped.armorBonus,
        equipment: c.equipment + equipped.equipmentBonus,
        hp: c.currentHp,
        mp: c.currentMp,
        classAccuracyBonus: klass.accuracyBonus ?? 0,
        weaponDamage: equipped.weaponDamage,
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
        stats: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: template.speed },
        armor: template.defense,
        equipment: template.defense,
        hp: p.enemy.currentHp,
        classAccuracyBonus: 0,
        weaponDamage: enemyWeaponDamage(template.damage),
        posX: p.posX,
        posY: p.posY,
      };
    }
    if (p.npc) {
      return {
        participantId,
        kind: 'npc',
        refId: p.npc.id,
        stats: NPC_STATS,
        armor: 0,
        equipment: 0,
        hp: p.npc.currentHp ?? 0,
        classAccuracyBonus: 0,
        posX: p.posX,
        posY: p.posY,
      };
    }
    throw new BadRequestException('Este participante ya no existe.');
  }

  async assertMainAction(combatId: string, actorParticipantId: string) {
    const combat = await this.lifecycle.getCombatState(combatId);
    if (combat.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    const current = combat.participants[combat.turnIndex];
    if (!current || current.id !== actorParticipantId) {
      throw new BadRequestException('No es tu turno todavía.');
    }
    if (current.usedMainAction) {
      throw new BadRequestException('Ya has usado tu acción principal este turno.');
    }
  }

  async consumeMainAction(actorParticipantId: string) {
    await this.prisma.combatParticipant.update({
      where: { id: actorParticipantId },
      data: { usedMainAction: true },
    });
  }

  async useSkill(dto: UseSkillDto) {
    await this.assertMainAction(dto.combatId, dto.actorParticipantId);

    const actor = await this.snapshot(dto.actorParticipantId);
    const skill = await this.resolveSkill(actor, dto.skillId);
    const target = await this.snapshot(dto.targetParticipantId);

    // Validar que el actor esté vivo
    if (actor.hp <= 0) {
      throw new BadRequestException('No puedes actuar mientras estás inconsciente (HP ≤ 0).');
    }

    if (!dealsDamage(skill)) {
      const effect = supportEffect(skill);
      if (!effect) {
        throw new BadRequestException(`"${skill.name}" todavía no tiene efecto en combate. No has gastado nada.`);
      }
      return this.useSupportSkill(dto, actor, target, skill, effect);
    }

    // Validar que el objetivo esté vivo
    if (target.hp <= 0) {
      throw new BadRequestException('El objetivo ya está fuera de combate.');
    }

    // El daño de un enemigo sale siempre de su ficha, también en sus hechizos
    const damageSource: 'weapon' | 'stat' = skill.damageSource === 'stat' && actor.kind === 'character' ? 'stat' : 'weapon';
    const range = skill.range ?? (skill.damageSource === 'weapon' ? 1 : 3);
    const movement = await this.movement.moveIntoRange(dto.actorParticipantId, dto.targetParticipantId, range);
    if (!movement.inRange) {
      return {
        hit: false,
        outOfRange: true,
        moved: movement.moved,
        distanceRemaining: movement.distanceRemaining,
        actor,
        target,
        skill,
        damage: 0,
        combatEnded: null as CombatOutcome,
      };
    }

    await this.payCost(actor, skill);
    await this.consumeMainAction(dto.actorParticipantId);

    const isMagic = skill.school === 'magic';
    const targetArmor = isMagic
      ? magicalDefense(target.stats, target.equipment)
      : physicalDefense(target.stats, target.armor);

    const attackStatKey: keyof CoreStats = damageSource === 'weapon'
      ? weaponAttackStat(actor.weaponDamage)
      : ((skill.mainStat ?? (isMagic ? 'int' : 'wis')) as keyof CoreStats);
    const attackerModifier = abilityModifier(actor.stats[attackStatKey]);

    const attack = rollAttack(attackerModifier, (actor.classAccuracyBonus ?? 0) + (skill.accuracyBonus ?? 0), targetArmor);

    if (!attack.hit) {
      return {
        hit: false,
        moved: movement.moved,
        attackRoll: attack.roll,
        attackTotal: attack.total,
        attackerModifier,
        attackStatAbbr: statAbbr(attackStatKey),
        targetArmor,
        actor,
        target,
        skill,
        damage: 0,
        combatEnded: null as CombatOutcome,
      };
    }

    const isCritical = attack.isNatural20 || resolveCritical(critChance(actor.stats) + (skill.critBonus ? skill.critBonus * 100 : 0));

    let damage: number;
    let damagePayload: Record<string, unknown>;

    if (damageSource === 'weapon') {
      const weaponRoll = rollWeaponDamage(actor.weaponDamage, actor.stats);
      const bonusRoll = skill.bonusDamageDie ? rollDice(skill.bonusDamageDie) : 0;
      const rawTotal = weaponRoll.total + bonusRoll;
      damage = Math.max(1, Math.round(rawTotal * (skill.damageMultiplier ?? 1) * (isCritical ? CRIT_DAMAGE_MULTIPLIER : 1)));
      damagePayload = {
        damageSource,
        weaponNotation: weaponRoll.notation,
        weaponRolls: weaponRoll.rolls,
        weaponStatModifier: weaponRoll.statModifier ? { abbr: statAbbr(weaponRoll.statModifier.key), value: weaponRoll.statModifier.value } : null,
        bonusDamageDie: skill.bonusDamageDie ?? null,
        bonusDamageRoll: skill.bonusDamageDie ? bonusRoll : null,
      };
    } else {
      const damageDie = skill.damageDie ?? 6;
      const damageRoll = rollDice(damageDie);
      const modifier = attackerModifier;
      const rawTotal = damageRoll + modifier;
      damage = Math.max(1, Math.round(rawTotal * (skill.damageMultiplier ?? 1) * (isCritical ? CRIT_DAMAGE_MULTIPLIER : 1)));
      damagePayload = {
        damageSource,
        damageDie,
        damageRoll,
        mainStatValue: modifier,
        mainStatAbbr: statAbbr(attackStatKey),
      };
    }

    const status = statusOnHit(skill);
    if (status) await this.applyStatus(target, status);

    const targetHpAfter = await this.applyDamageToParticipant(target, damage);
    const lifeSteal = lifeStealRatio(skill);
    if (lifeSteal > 0) await this.healCharacter(actor, Math.round(damage * lifeSteal));
    const combatEnded = await this.lifecycle.checkAndFinishCombat(dto.combatId);

    return {
      hit: true,
      moved: movement.moved,
      attackRoll: attack.roll,
      attackTotal: attack.total,
      attackerModifier,
      attackStatAbbr: statAbbr(attackStatKey),
      targetArmor,
      isCritical,
      ...damagePayload,
      actor,
      target,
      targetHpAfter,
      skill,
      damage,
      combatEnded,
    };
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
    });
    if (!learned) throw new BadRequestException(`No has aprendido "${skill.name}".`);
    return applySkillRank(skill, learned.rank);
  }

  private async payCost(actor: ParticipantSnapshot, skill: any) {
    const cost = skill.cost ?? 0;
    if (actor.kind !== 'character' || cost <= 0) return;
    if ((actor.mp ?? 0) < cost) {
      throw new BadRequestException('No tienes maná suficiente para esta habilidad.');
    }
    await this.prisma.character.update({ where: { id: actor.refId }, data: { currentMp: { decrement: cost } } });
  }

  /** Habilidades de apoyo: curan, reaniman o protegen a un aliado; no hay tirada de ataque */
  private async useSupportSkill(dto: UseSkillDto, actor: ParticipantSnapshot, target: ParticipantSnapshot, skill: any, effect: SupportEffect) {
    if (actor.kind !== 'character' || target.kind !== 'character') {
      throw new BadRequestException(`"${skill.name}" solo se puede usar sobre un aliado.`);
    }
    if (effect.kind === 'revive' && target.hp > 0) {
      throw new BadRequestException(`"${skill.name}" solo sirve con un aliado caído.`);
    }
    if (effect.kind !== 'revive' && target.hp <= 0) {
      throw new BadRequestException('Ese aliado ha caído: hay que reanimarlo.');
    }

    const movement = await this.movement.moveIntoRange(dto.actorParticipantId, dto.targetParticipantId, skill.range ?? 3);
    const base = { isSupport: true, hit: false, moved: movement.moved, actor, target, skill, damage: 0, combatEnded: null as CombatOutcome };
    if (!movement.inRange) {
      return { ...base, outOfRange: true, distanceRemaining: movement.distanceRemaining };
    }

    await this.payCost(actor, skill);
    await this.consumeMainAction(dto.actorParticipantId);

    if (effect.kind === 'status') {
      await this.applyStatus(target, effect.status!);
      return { ...base, hit: true, healing: 0, targetHpAfter: target.hp };
    }

    const max = await this.characters.getMaxHp(target.refId);
    const amount = effect.maxHpRatio
      ? Math.round(max * effect.maxHpRatio)
      : Math.max(1, Math.round((rollDice(8) + abilityModifier(actor.stats.wis)) * skill.healMultiplier));
    const targetHpAfter = await this.healCharacter(target, amount);
    return { ...base, hit: true, healing: targetHpAfter - target.hp, targetHpAfter };
  }

  /** Cura (o reanima) a un personaje sin pasar de su vida máxima */
  private async healCharacter(target: ParticipantSnapshot, amount: number): Promise<number> {
    if (target.kind !== 'character') return target.hp;
    const max = await this.characters.getMaxHp(target.refId);
    const newHp = Math.max(target.hp, Math.min(max, target.hp + amount));
    await this.prisma.character.update({ where: { id: target.refId }, data: { currentHp: newHp, isAlive: newHp > 0 } });
    return newHp;
  }

  private async applyStatus(target: ParticipantSnapshot, status: { statusId: string; duration: number }) {
    if (target.kind === 'npc') return; // los NPC no guardan estados alterados
    await this.prisma.statusEffectInstance.create({
      data: {
        statusId: status.statusId,
        remainingTurns: status.duration,
        characterId: target.kind === 'character' ? target.refId : undefined,
        enemyInstanceId: target.kind === 'enemy' ? target.refId : undefined,
      },
    });
  }

  /**
   * Ataque de oportunidad: ejecutado cuando un personaje se aleja de un
   * enemigo adyacente. No requiere turno del atacante ni consume acción.
   */
  async opportunityAttack(dto: BasicAttackDto) {
    const actor = await this.snapshot(dto.actorParticipantId);
    const target = await this.snapshot(dto.targetParticipantId);

    // No se mueve ni se verifica alcance (el ataque se ejecuta desde la posición actual)
    const targetArmor = physicalDefense(target.stats, target.armor);
    const attackStatKey = weaponAttackStat(actor.weaponDamage);
    const attackerModifier = abilityModifier(actor.stats[attackStatKey]);
    const attack = rollAttack(attackerModifier, actor.classAccuracyBonus ?? 0, targetArmor);

    if (!attack.hit) {
      return {
        hit: false,
        isOpportunityAttack: true,
        attackRoll: attack.roll,
        attackTotal: attack.total,
        attackerModifier,
        attackStatAbbr: statAbbr(attackStatKey),
        targetArmor,
        actor,
        target,
        damage: 0,
        combatEnded: null as CombatOutcome,
      };
    }

    const isCritical = attack.isNatural20 || resolveCritical(critChance(actor.stats));
    const weaponRoll = rollWeaponDamage(actor.weaponDamage, actor.stats);
    const rawDamage = isCritical ? weaponRoll.total * CRIT_DAMAGE_MULTIPLIER : weaponRoll.total;
    const damage = Math.max(1, Math.round(rawDamage));

    const targetHpAfter = await this.applyDamageToParticipant(target, damage);
    const combatEnded = await this.lifecycle.checkAndFinishCombat(dto.combatId);

    return {
      hit: true,
      isOpportunityAttack: true,
      attackRoll: attack.roll,
      attackTotal: attack.total,
      attackerModifier,
      attackStatAbbr: statAbbr(attackStatKey),
      targetArmor,
      isCritical,
      weaponNotation: weaponRoll.notation,
      weaponRolls: weaponRoll.rolls,
      weaponStatModifier: weaponRoll.statModifier
        ? { abbr: statAbbr(weaponRoll.statModifier.key), value: weaponRoll.statModifier.value }
        : null,
      actor,
      target,
      targetHpAfter,
      damage,
      combatEnded,
    };
  }

  async basicAttack(dto: BasicAttackDto) {
    await this.assertMainAction(dto.combatId, dto.actorParticipantId);

    const actor = await this.snapshot(dto.actorParticipantId);
    const target = await this.snapshot(dto.targetParticipantId);

    // Validar que el actor esté vivo
    if (actor.hp <= 0) {
      throw new BadRequestException('No puedes actuar mientras estás inconsciente (HP ≤ 0).');
    }

    // Validar que el objetivo esté vivo
    if (target.hp <= 0) {
      throw new BadRequestException('El objetivo ya está fuera de combate.');
    }

    const movement = await this.movement.moveIntoRange(dto.actorParticipantId, dto.targetParticipantId, 1);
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

    const targetArmor = physicalDefense(target.stats, target.armor);
    const attackStatKey = weaponAttackStat(actor.weaponDamage);
    const attackerModifier = abilityModifier(actor.stats[attackStatKey]);
    const attack = rollAttack(attackerModifier, actor.classAccuracyBonus ?? 0, targetArmor);

    if (!attack.hit) {
      return {
        hit: false,
        isBasicAttack: true,
        moved: movement.moved,
        attackRoll: attack.roll,
        attackTotal: attack.total,
        attackerModifier,
        attackStatAbbr: statAbbr(attackStatKey),
        targetArmor,
        actor,
        target,
        damage: 0,
        combatEnded: null as CombatOutcome,
      };
    }

    const isCritical = attack.isNatural20 || resolveCritical(critChance(actor.stats));
    const weaponRoll = rollWeaponDamage(actor.weaponDamage, actor.stats);
    const rawDamage = isCritical ? weaponRoll.total * CRIT_DAMAGE_MULTIPLIER : weaponRoll.total;
    const damage = Math.max(1, Math.round(rawDamage));

    const targetHpAfter = await this.applyDamageToParticipant(target, damage);
    const combatEnded = await this.lifecycle.checkAndFinishCombat(dto.combatId);

    return {
      hit: true,
      isBasicAttack: true,
      moved: movement.moved,
      attackRoll: attack.roll,
      attackTotal: attack.total,
      attackerModifier,
      attackStatAbbr: statAbbr(attackStatKey),
      targetArmor,
      isCritical,
      weaponNotation: weaponRoll.notation,
      weaponRolls: weaponRoll.rolls,
      weaponFlatModifier: weaponRoll.flatModifier,
      weaponStatModifier: weaponRoll.statModifier ? { abbr: statAbbr(weaponRoll.statModifier.key), value: weaponRoll.statModifier.value } : null,
      actor,
      target,
      targetHpAfter,
      damage,
      combatEnded,
    };
  }

  async applyDamageToParticipant(target: ParticipantSnapshot, damage: number): Promise<number> {
    const newHp = Math.max(0, target.hp - damage);
    if (target.kind === 'character') {
      await this.prisma.character.update({
        where: { id: target.refId },
        data: { currentHp: newHp, isAlive: newHp > 0 },
      });
    } else if (target.kind === 'enemy') {
      await this.prisma.enemyInstance.update({
        where: { id: target.refId },
        data: { currentHp: newHp, isAlive: newHp > 0 },
      });
    } else {
      await this.prisma.npcInstance.update({ where: { id: target.refId }, data: { currentHp: newHp } });
    }
    return newHp;
  }

  async dmAdjustHp(participantId: string, delta: number) {
    const snap = await this.snapshot(participantId);
    const participant = await this.prisma.combatParticipant.findUnique({ where: { id: participantId } });

    let max: number;
    let entity;
    if (snap.kind === 'character') {
      max = await this.characters.getMaxHp(snap.refId);
      const newHp = Math.max(0, Math.min(max, snap.hp + delta));
      entity = await this.prisma.character.update({
        where: { id: snap.refId },
        data: { currentHp: newHp, isAlive: newHp > 0 },
      });
    } else if (snap.kind === 'npc') {
      max = participant?.maxHp ?? snap.hp;
      const newHp = Math.max(0, Math.min(max, snap.hp + delta));
      entity = await this.prisma.npcInstance.update({ where: { id: snap.refId }, data: { currentHp: newHp } });
    } else {
      const template = this.content.findById('enemies', (await this.prisma.enemyInstance.findUnique({ where: { id: snap.refId } }))!.enemyId);
      max = template.hp;
      const newHp = Math.max(0, Math.min(max, snap.hp + delta));
      entity = await this.prisma.enemyInstance.update({
        where: { id: snap.refId },
        data: { currentHp: newHp, isAlive: newHp > 0 },
      });
    }

    const combatEnded = participant ? await this.lifecycle.checkAndFinishCombat(participant.combatId) : null;
    return { entity, combatEnded };
  }
}
