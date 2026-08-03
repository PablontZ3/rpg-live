import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';
import {
  CoreStats,
  CRIT_DAMAGE_MULTIPLIER,
  abilityModifier,
  critChance,
  magicalDefense,
  physicalDefense,
  resolveCritical,
  rollAttack,
  rollDie,
  rollInitiative,
  rollWeaponDamage,
  sortByInitiative,
  statAbbr,
  weaponAttackStat,
} from './combat.formulas';
import { StartCombatDto, UseSkillDto, MoveDto, UseItemDto, BasicAttackDto } from './dto/combat-events.dto';
import { EnemyTargetCandidate, resolveEnemyBehavior } from './enemy-ai';

interface ParticipantSnapshot {
  participantId: string;
  kind: 'character' | 'enemy' | 'npc';
  refId: string;
  stats: CoreStats;
  armor: number;
  equipment: number;
  hp: number;
  mp?: number; // solo personajes: maná actual, para poder cobrar el coste de las habilidades
  classAccuracyBonus: number;
  weaponDamage?: string; // solo personajes: notación del arma equipada, si hay una
  posX: number | null;
  posY: number | null;
}

export type CombatOutcome = 'victory' | 'defeat' | null;

/**
 * CombatService
 * ---------------------------------------------------------------------------
 * Orquesta el estado de un combate en base de datos apoyándose exclusivamente
 * en las funciones puras de combat.formulas.ts para cualquier cálculo. Este
 * servicio es el que decide QUÉ se calcula y CUÁNDO (turnos, validaciones,
 * persistencia, fin de combate); las fórmulas deciden CÓMO.
 */
@Injectable()
export class CombatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
  ) {}

  async startCombat(dto: StartCombatDto) {
    const characters = await this.prisma.character.findMany({ where: { id: { in: dto.characterIds } } });
    const enemies = await this.prisma.enemyInstance.findMany({ where: { id: { in: dto.enemyInstanceIds } } });
    const modifiers = dto.initiativeModifiers ?? {};

    const combat = await this.prisma.combat.create({
      data: { campaignId: dto.campaignId, status: 'ACTIVE' },
    });

    const participantsData = [
      ...characters.map((c) => ({
        combatId: combat.id,
        characterId: c.id,
        initiative: rollInitiative(c.spd) + (modifiers[c.id] ?? 0),
        movementLeft: c.spd,
      })),
      ...await Promise.all(
        enemies.map(async (e) => {
          const template = this.content.findById('enemies', e.enemyId);
          return {
            combatId: combat.id,
            enemyId: e.id,
            initiative: rollInitiative(template.speed) + (modifiers[e.id] ?? 0),
            movementLeft: template.speed,
          };
        }),
      ),
    ];

    await this.prisma.combatParticipant.createMany({ data: participantsData });
    await this.prisma.campaign.update({ where: { id: dto.campaignId }, data: { status: 'COMBAT' } });

    return this.getCombatState(combat.id);
  }

  /** Recupera el combate ACTIVE de una campaña, si lo hay — para sobrevivir a un F5 */
  async findActiveByCampaign(campaignId: string) {
    const combat = await this.prisma.combat.findFirst({
      where: { campaignId, status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    });
    if (!combat) return null;
    return this.getCombatState(combat.id);
  }

  async getCombatState(combatId: string) {
    const combat = await this.prisma.combat.findUnique({
      where: { id: combatId },
      include: {
        participants: {
          include: { character: true, enemy: true, npc: true },
        },
      },
    });
    if (!combat) throw new NotFoundException('Combate no encontrado.');

    const ordered = sortByInitiative(combat.participants);
    return { ...combat, participants: ordered };
  }

  /** Construye la instantánea de estadísticas de un participante para poder calcular ataques */
  private async snapshot(participantId: string): Promise<ParticipantSnapshot> {
    const p = await this.prisma.combatParticipant.findUnique({
      where: { id: participantId },
      include: { character: true, enemy: true },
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
        posX: c.posX,
        posY: c.posY,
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
        posX: p.enemy.posX,
        posY: p.enemy.posY,
      };
    }
    throw new BadRequestException('Tipo de participante no soportado todavía (NPC).');
  }

  /**
   * Movimiento automático: en vez de mover manualmente y luego atacar, al
   * elegir un objetivo el sistema comprueba si el atacante puede llegar a
   * distancia de ataque (rango 1 = cuerpo a cuerpo/arma; rango mayor para
   * habilidades "puras" a distancia) y se acerca solo, gastando movimiento.
   * Si no llega ni acercándose al máximo, informa que está fuera de alcance
   * y NO se ejecuta el ataque (ni se consume la acción — ver callers).
   */
  private async moveIntoRange(
    actorParticipantId: string,
    actor: ParticipantSnapshot,
    target: ParticipantSnapshot,
    range: number,
  ): Promise<{ inRange: boolean; moved: number; distanceRemaining: number }> {
    if (actor.posX === null || actor.posY === null || target.posX === null || target.posY === null) {
      // Sin posiciones asignadas (combate sin mapa colocado) — se asume alcance directo.
      return { inRange: true, moved: 0, distanceRemaining: 0 };
    }

    const participant = await this.prisma.combatParticipant.findUnique({ where: { id: actorParticipantId } });
    const movementLeft = participant?.movementLeft ?? 0;

    let x = actor.posX;
    let y = actor.posY;
    let distance = Math.abs(target.posX - x) + Math.abs(target.posY - y);
    let moved = 0;

    while (distance > range && moved < movementLeft) {
      // Un paso hacia el objetivo: reduce primero el eje con mayor diferencia.
      if (Math.abs(target.posX - x) >= Math.abs(target.posY - y) && target.posX !== x) {
        x += target.posX > x ? 1 : -1;
      } else if (target.posY !== y) {
        y += target.posY > y ? 1 : -1;
      } else {
        break;
      }
      moved++;
      distance = Math.abs(target.posX - x) + Math.abs(target.posY - y);
    }

    if (moved > 0) {
      if (actor.kind === 'character') {
        await this.prisma.character.update({ where: { id: actor.refId }, data: { posX: x, posY: y } });
      } else if (actor.kind === 'enemy') {
        await this.prisma.enemyInstance.update({ where: { id: actor.refId }, data: { posX: x, posY: y } });
      }
      await this.prisma.combatParticipant.update({
        where: { id: actorParticipantId },
        data: { movementLeft: { decrement: moved } },
      });
    }

    return { inRange: distance <= range, moved, distanceRemaining: distance };
  }

  /**
   * Impide "acciones infinitas": comprueba que sea REALMENTE el turno de
   * quien actúa (según el orden de iniciativa) y que ese participante no
   * haya gastado ya su acción principal este turno. Lanza una excepción
   * clara si no se cumple cualquiera de las dos condiciones. No consume la
   * acción todavía — eso se hace aparte con `consumeMainAction`, después de
   * validar que la acción en sí es posible (ej. maná suficiente), para no
   * "quemar" el turno de alguien por un intento que iba a fallar de todos modos.
   */
  private async assertMainAction(combatId: string, actorParticipantId: string) {
    const combat = await this.getCombatState(combatId);
    const current = combat.participants[combat.turnIndex];
    if (!current || current.id !== actorParticipantId) {
      throw new BadRequestException('No es tu turno todavía.');
    }
    if (current.usedMainAction) {
      throw new BadRequestException('Ya has usado tu acción principal este turno.');
    }
  }

  private async consumeMainAction(actorParticipantId: string) {
    await this.prisma.combatParticipant.update({
      where: { id: actorParticipantId },
      data: { usedMainAction: true },
    });
  }

  /**
   * Resuelve el uso de una habilidad de un participante sobre otro con dados
   * VISIBLES: primero se tira un d20 de ataque contra el umbral que exige la
   * Precisión (un 20 natural siempre impacta y es crítico automático, un 1
   * natural siempre falla); si impacta, se tira el dado de daño propio de la
   * habilidad (content/skills.json → damageDie). Devuelve ambas tiradas para
   * que la interfaz las muestre tal cual, no un porcentaje oculto.
   */
  async useSkill(dto: UseSkillDto) {
    await this.assertMainAction(dto.combatId, dto.actorParticipantId);

    const skill = this.content.findById('skills', dto.skillId);
    const actor = await this.snapshot(dto.actorParticipantId);
    const target = await this.snapshot(dto.targetParticipantId);

    const damageSource: 'weapon' | 'stat' = skill.damageSource === 'stat' ? 'stat' : 'weapon';
    // Alcance: las habilidades "de arma" son cuerpo a cuerpo (rango 1); las
    // "puras" (hechizos) llegan más lejos, salvo que la propia habilidad
    // especifique lo contrario en content/skills.json.
    const range = skill.range ?? (damageSource === 'weapon' ? 1 : 3);
    const movement = await this.moveIntoRange(dto.actorParticipantId, actor, target, range);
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

    const cost = skill.cost ?? 0;
    if (actor.kind === 'character' && cost > 0) {
      if ((actor.mp ?? 0) < cost) {
        throw new BadRequestException('No tienes maná suficiente para esta habilidad.');
      }
      await this.prisma.character.update({ where: { id: actor.refId }, data: { currentMp: { decrement: cost } } });
    }
    await this.consumeMainAction(dto.actorParticipantId);

    const isMagic = skill.school === 'magic';
    const targetArmor = isMagic
      ? magicalDefense(target.stats, target.equipment)
      : physicalDefense(target.stats, target.armor);

    // El atributo que se suma a LA TIRADA DE ATAQUE (no solo al daño) depende
    // de qué mueve la habilidad: si es "de arma", el arma decide (FUE, o DES
    // si es un arma de finura); si es "pura", su propia característica manda
    // (normalmente INT o SAB, la que mejor le vaya, ej. una bola de fuego).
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
      // "Potenciadora": el daño parte del arma equipada (o puñetazo si no hay
      // ninguna) y le suma el dado extra propio de la habilidad, si tiene.
      // Así un pícaro que envenena con la daga sigue pegando con la daga.
      const weaponRoll = rollWeaponDamage(actor.weaponDamage, actor.stats);
      const bonusRoll = skill.bonusDamageDie ? rollDie(skill.bonusDamageDie) : 0;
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
      // Habilidad "pura": no depende del arma ni de la fuerza — solo de la
      // característica que mejor le vaya (normalmente INT o SAB), como una
      // bola de fuego.
      const damageDie = skill.damageDie ?? 6;
      const damageRoll = rollDie(damageDie);
      const modifier = attackerModifier; // misma característica que decidió la tirada de ataque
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

    if (skill.statusEffect) {
      // Modelado pero todavía sin motor de turnos que lo cuente/aplique cada
      // ronda (igual que los buffs de objetos) — se registra para más adelante.
      await this.prisma.statusEffectInstance.create({
        data: {
          statusId: skill.statusEffect.statusId,
          remainingTurns: skill.statusEffect.duration ?? 3,
          characterId: target.kind === 'character' ? target.refId : undefined,
          enemyInstanceId: target.kind === 'enemy' ? target.refId : undefined,
        },
      });
    }

    const targetHpAfter = await this.applyDamageToParticipant(target, damage);
    const combatEnded = await this.checkAndFinishCombat(dto.combatId);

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
   * Ataque básico: no cuesta maná, no es una habilidad. Usa el arma
   * equipada (si hay una) o un puñetazo desarmado (1d4) si no. Pensado para
   * cuando al jugador no le compensa gastar maná en una habilidad — el
   * "golpe de siempre" que nunca falta.
   */
  async basicAttack(dto: BasicAttackDto) {
    await this.assertMainAction(dto.combatId, dto.actorParticipantId);

    const actor = await this.snapshot(dto.actorParticipantId);
    const target = await this.snapshot(dto.targetParticipantId);

    const movement = await this.moveIntoRange(dto.actorParticipantId, actor, target, 1); // el ataque básico siempre es cuerpo a cuerpo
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

    const targetArmor = physicalDefense(target.stats, target.armor); // el ataque básico siempre es físico
    const attackStatKey = weaponAttackStat(actor.weaponDamage); // FUE por defecto desarmado, o la que pida el arma (ej. DES en una daga)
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
    const combatEnded = await this.checkAndFinishCombat(dto.combatId);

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

  /** Aplica daño y lo acota en 0 — la vida NUNCA queda en negativo. Marca isAlive. */
  private async applyDamageToParticipant(target: ParticipantSnapshot, damage: number): Promise<number> {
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
    }
    return newHp;
  }

  /**
   * Comprueba si el combate ha terminado (todos los personajes caídos =
   * derrota, todos los enemigos caídos = victoria) y, si es así, lo cierra
   * automáticamente — así un combate activo nunca se queda "colgado" a la
   * espera de que alguien lo cierre a mano.
   */
  private async checkAndFinishCombat(combatId: string): Promise<CombatOutcome> {
    const combat = await this.prisma.combat.findUnique({
      where: { id: combatId },
      include: { participants: { include: { character: true, enemy: true, npc: true } } },
    });
    if (!combat || combat.status !== 'ACTIVE') return null;

    const characterParticipants = combat.participants.filter((p) => p.character);
    const nonPlayerParticipants = combat.participants.filter((p) => p.enemy || p.npc);

    const allCharactersDown = characterParticipants.length > 0 && characterParticipants.every((p) => (p.character?.currentHp ?? 0) <= 0);
    const allEnemiesDown = nonPlayerParticipants.length > 0 && nonPlayerParticipants.every((p) => (p.enemy?.currentHp ?? p.npc?.currentHp ?? 0) <= 0);

    if (allCharactersDown) {
      await this.finishCombat(combatId);
      return 'defeat';
    }
    if (allEnemiesDown) {
      await this.finishCombat(combatId);
      await this.grantVictoryXp(combat.participants);
      return 'victory';
    }
    return null;
  }

  /** Reparte a partes iguales la XP total de los enemigos derrotados entre todos los personajes que participaron */
  private async grantVictoryXp(participants: { character: any; enemy: any }[]) {
    const characterIds = participants.filter((p) => p.character).map((p) => p.character.id);
    if (characterIds.length === 0) return;

    const totalXp = participants
      .filter((p) => p.enemy)
      .reduce((sum, p) => sum + (this.content.findById('enemies', p.enemy.enemyId).xpReward ?? 0), 0);
    if (totalXp === 0) return;

    const share = Math.max(1, Math.round(totalXp / characterIds.length));
    for (const characterId of characterIds) {
      await this.characters.dmAdjustXp(characterId, share);
    }
  }

  async move(dto: MoveDto) {
    const participant = await this.prisma.combatParticipant.findUnique({
      where: { id: dto.participantId },
      include: { character: true },
    });
    if (!participant) throw new NotFoundException('Participante no encontrado.');
    if (!participant.character) throw new BadRequestException('Solo los personajes de jugador se mueven con este evento.');

    const from = { x: participant.character.posX ?? 0, y: participant.character.posY ?? 0 };
    const distance = Math.abs(dto.toX - from.x) + Math.abs(dto.toY - from.y); // distancia Manhattan (grid cuadrada)
    if (distance > participant.movementLeft) {
      throw new BadRequestException('No tienes suficiente movimiento restante.');
    }

    await this.prisma.character.update({
      where: { id: participant.character.id },
      data: { posX: dto.toX, posY: dto.toY },
    });
    await this.prisma.combatParticipant.update({
      where: { id: dto.participantId },
      data: { movementLeft: { decrement: distance } },
    });

    return { participantId: dto.participantId, posX: dto.toX, posY: dto.toY };
  }

  /** Avanza el turno; si se completa la vuelta, incrementa `round` y resetea acciones/movimiento */
  async endTurn(combatId: string) {
    let combat = await this.advanceTurnPointer(combatId);

    // Turnos de enemigo en cadena: si el nuevo turno es de un enemigo (y no
    // de un NPC, que no tiene IA todavía), actúa solo y pasa el turno de
    // nuevo, repitiendo hasta que le toque a un personaje o el combate acabe.
    let safety = combat.participants.length * 2; // por si algo deja el combate en un estado raro, no bucles para siempre
    while (safety-- > 0) {
      const current = combat.participants[combat.turnIndex];
      const stillActive = await this.prisma.combat.findUnique({ where: { id: combatId }, select: { status: true } });
      if (!current?.enemy || stillActive?.status !== 'ACTIVE') break;

      await this.resolveEnemyTurn(combatId, current.id);
      combat = await this.advanceTurnPointer(combatId);
    }

    return combat;
  }

  /** Solo el avance del puntero de turno + reseteo de acciones al cerrar ronda — sin IA, para poder encadenar */
  private async advanceTurnPointer(combatId: string) {
    const combat = await this.getCombatState(combatId);
    const nextIndex = (combat.turnIndex + 1) % combat.participants.length;
    const nextRound = nextIndex === 0 ? combat.round + 1 : combat.round;

    await this.prisma.combat.update({
      where: { id: combatId },
      data: { turnIndex: nextIndex, round: nextRound },
    });

    if (nextIndex === 0) {
      await this.prisma.combatParticipant.updateMany({
        where: { combatId },
        data: { usedMainAction: false, usedSecondaryAction: false },
      });
    }

    return this.getCombatState(combatId);
  }

  /**
   * Turno de un enemigo controlado por IA: ataca a cualquier objetivo al que
   * pueda llegar este turno (movimiento + alcance de ataque básico); si
   * puede llegar a varios, ataca al más débil. El comportamiento concreto
   * (qué cuenta como "débil", si ataca o hace otra cosa) se decide en
   * enemy-ai.ts según `behavior` de la plantilla — así cada criatura puede
   * tener su propia IA sin tocar este método.
   */
  private async resolveEnemyTurn(combatId: string, enemyParticipantId: string) {
    const enemySnap = await this.snapshot(enemyParticipantId);
    const participant = await this.prisma.combatParticipant.findUnique({ where: { id: enemyParticipantId } });
    if (!participant || enemySnap.kind !== 'enemy') return;

    const template = this.content.findById('enemies', (await this.prisma.enemyInstance.findUnique({ where: { id: enemySnap.refId } }))!.enemyId);
    const behavior = resolveEnemyBehavior(template.behavior);

    const combat = await this.getCombatState(combatId);
    const characterParticipants = combat.participants.filter((p: any) => p.character && p.character.currentHp > 0);

    const candidates: EnemyTargetCandidate[] = [];
    for (const p of characterParticipants) {
      const targetSnap = await this.snapshot(p.id);
      const distance =
        enemySnap.posX === null || targetSnap.posX === null
          ? 0
          : Math.abs(targetSnap.posX! - enemySnap.posX!) + Math.abs(targetSnap.posY! - enemySnap.posY!);
      const reachable = distance <= (participant.movementLeft ?? 0) + 1; // +1 = alcance del ataque básico
      if (reachable) candidates.push({ participantId: p.id, currentHp: targetSnap.hp, distance });
    }

    const chosenId = behavior(candidates);
    if (!chosenId) return; // nadie alcanzable este turno — no hay nada que hacer

    try {
      await this.basicAttack({ combatId, actorParticipantId: enemyParticipantId, targetParticipantId: chosenId });
    } catch {
      // Si algo impide el ataque (ej. ya sin acción por alguna razón), el
      // enemigo simplemente no hace nada este turno en vez de romper el flujo.
    }
  }

  /** Reservado al DM: forzar el fin del combate en cualquier momento */
  async finishCombat(combatId: string) {
    const combat = await this.prisma.combat.update({
      where: { id: combatId },
      data: { status: 'FINISHED', finishedAt: new Date() },
    });
    await this.prisma.campaign.update({ where: { id: combat.campaignId }, data: { status: 'EXPLORATION' } });
    return combat;
  }

  /**
   * Reservado al DM: aplicar daño o curación manual por una cantidad
   * cualquiera (no solo ±10) — `delta` negativo daña, positivo cura. Se
   * acota entre 0 y la vida máxima real del combatiente (fórmula de nivel
   * para personajes, vida base de la plantilla para enemigos), así una
   * curación nunca "sobrecura" por encima del máximo.
   */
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
    } else {
      const template = this.content.findById('enemies', (await this.prisma.enemyInstance.findUnique({ where: { id: snap.refId } }))!.enemyId);
      max = template.hp;
      const newHp = Math.max(0, Math.min(max, snap.hp + delta));
      entity = await this.prisma.enemyInstance.update({
        where: { id: snap.refId },
        data: { currentHp: newHp, isAlive: newHp > 0 },
      });
    }

    const combatEnded = participant ? await this.checkAndFinishCombat(participant.combatId) : null;
    return { entity, combatEnded };
  }
}
