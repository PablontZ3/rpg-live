import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CombatAttackService, ParticipantSnapshot } from './combat-attack.service';
import { CombatMovementService } from './combat-movement.service';
import { CombatOutcome } from './combat-lifecycle.service';
import { trimAction } from './combat.log';
import { participantHp, sameSide } from './combat.sides';
import { dealsDamage, isSpell, skillEffects, skillRange, skillTarget } from './combat.skills';
import { COWARD_FLEES_BELOW, EnemyTargetCandidate, HELPS_ALLIES, KEEPS_DISTANCE, resolveEnemyBehavior, skillChanceFor } from './enemy-ai';
import { physicalDefense } from './combat.formulas';

export interface EnemyTurnSummary {
  actorName: string;
  /** Sin ataque: se acerca, huye... La frase entera, ya redactada */
  text?: string;
  targetName?: string;
  hit?: boolean;
  damage?: number;
  /** Criatura invocada por el grupo, no un enemigo */
  isAlly?: boolean;
  /** Posición entre los turnos y estados resueltos a la vez, para contarlos en su orden */
  order?: number;
  /** El resto de la tirada, igual que en `lastAction` (ver combat.log.ts) */
  [field: string]: unknown;
  combatEnded?: CombatOutcome;
}

/** Probabilidad de usar una habilidad en vez del ataque básico; enemies.json puede cambiarla con `skillChance` */
const ENEMY_SKILL_CHANCE = 0.35;
/** Por debajo de esta fracción de vida compensa curarse */
const HEAL_BELOW_RATIO = 0.6;

const pickOne = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

interface Battlefield {
  self: ParticipantSnapshot;
  hpRatios: Map<string, number>; // participante → fracción de su vida máxima
  allies: ParticipantSnapshot[]; // incluye a `self`
  foes: ParticipantSnapshot[];
  statusIds: Map<string, Set<string>>; // participante → estados que ya lleva
  activeSummons: number;
}

@Injectable()
export class EnemyAiService {
  private readonly logger = new Logger(EnemyAiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly attack: CombatAttackService,
    private readonly movement: CombatMovementService,
  ) {}

  /**
   * Resuelve el turno de una criatura de la IA: un enemigo, o una invocada por
   * el grupo. Devuelve qué ha hecho, con sus tiradas.
   */
  async resolveEnemyTurn(combatId: string, enemyParticipantId: string): Promise<EnemyTurnSummary | null> {
    const participant = await this.prisma.combatParticipant.findUnique({ where: { id: enemyParticipantId }, include: { enemy: true } });
    if (!participant?.enemy) return null;
    const template = this.content.findById('enemies', participant.enemy.enemyId);

    const field = await this.readBattlefield(combatId, enemyParticipantId);
    if (!field || field.foes.length === 0) return null;
    const { self } = field;
    const selfHpRatio = field.hpRatios.get(self.participantId)!;
    const keepsDistance = KEEPS_DISTANCE.has(template.behavior);

    try {
      const cornered = template.behavior === 'coward' && selfHpRatio < COWARD_FLEES_BELOW;
      if (cornered && (await this.movement.flee(enemyParticipantId, field.foes)) > 0) {
        return this.moveSummary(self, 'huye malherido');
      }

      const skill = this.pickSkill(template, field);
      if (skill && skillTarget(skill) !== 'enemy') {
        const target = skillTarget(skill) === 'self' ? self : this.weakestAlly(field);
        if (keepsDistance) await this.movement.keepDistance(self.participantId, target, skillRange(skill, self.weaponRange), field.foes);
        return await this.act(combatId, self, target, skill);
      }

      const range = skill ? skillRange(skill, self.weaponRange) : self.weaponRange;
      const reach = participant.movementLeft + range;
      const packmates = field.allies.filter((ally) => ally !== self);
      const ward = packmates.length > 0 ? this.weakestAlly({ ...field, allies: packmates }) : self;
      const candidates: EnemyTargetCandidate[] = field.foes
        .map((foe) => ({
          participantId: foe.participantId,
          currentHp: foe.hp,
          distance: this.movement.distanceBetween(self, foe),
          armor: physicalDefense(foe.stats, foe.armor, foe.traits.armor),
          packmates: packmates.filter((ally) => this.movement.distanceBetween(ally, foe) <= 1).length,
          distanceToWard: this.movement.distanceBetween(ward, foe),
        }))
        .filter((c) => c.distance <= reach);

      if (candidates.length === 0) {
        // Nadie a tiro este turno: se acerca al más próximo en vez de quedarse quieto
        return await this.approach(self, this.closestFoe(field));
      }

      const chosenId = resolveEnemyBehavior(template.behavior)(candidates, cornered ? {} : { selfHpRatio }); // acorralado, pelea
      const target = field.foes.find((f) => f.participantId === chosenId);
      if (!target) return null;
      if (keepsDistance) await this.movement.keepDistance(self.participantId, target, range, field.foes);
      return await this.act(combatId, self, target, skill);
    } catch (error: any) {
      this.logger.error(`Falló el turno de ${template.name}: ${error.message}`, error.stack);
      return null;
    }
  }

  /** Turno de un NPC que no lleva el máster: se acerca al hostil más próximo y lo ataca si llega */
  async resolveNpcTurn(combatId: string, npcParticipantId: string): Promise<EnemyTurnSummary | null> {
    const field = await this.readBattlefield(combatId, npcParticipantId);
    if (!field || field.foes.length === 0) return null;
    const { self } = field;
    try {
      return await this.act(combatId, self, this.closestFoe(field), null);
    } catch (error: any) {
      this.logger.error(`Falló el turno de ${self.name}: ${error.message}`, error.stack);
      return null;
    }
  }

  private async act(combatId: string, self: ParticipantSnapshot, target: ParticipantSnapshot, skill: any | null): Promise<EnemyTurnSummary | null> {
    const action = { combatId, actorParticipantId: self.participantId, targetParticipantId: target.participantId };
    const result: any = skill ? await this.attack.useSkill({ ...action, skillId: skill.id }) : await this.attack.basicAttack(action);
    if (result.outOfRange) return this.approach(self, target); // lejos o rodeado: no ha llegado a atacar

    return {
      ...trimAction(result),
      actorName: self.name,
      targetName: result.target.name, // puede haberse puesto otro delante
      skillName: skill?.name,
      isAlly: self.isParty,
    } as EnemyTurnSummary;
  }

  /** Nadie a tiro este turno: se acerca en vez de quedarse quieto */
  private async approach(self: ParticipantSnapshot, target: ParticipantSnapshot): Promise<EnemyTurnSummary | null> {
    const { moved } = await this.movement.moveIntoRange(self.participantId, target.participantId, self.weaponRange, { approach: true });
    return moved > 0 ? this.moveSummary(self, `se acerca a ${target.name}`) : null;
  }

  private moveSummary(self: ParticipantSnapshot, what: string): EnemyTurnSummary {
    return { actorName: self.name, text: `${self.name} ${what}.`, isAlly: self.isParty };
  }

  private closestFoe(field: Battlefield): ParticipantSnapshot {
    const distance = (foe: ParticipantSnapshot) => this.movement.distanceBetween(field.self, foe);
    return [...field.foes].sort((a, b) => distance(a) - distance(b))[0];
  }

  private async readBattlefield(combatId: string, selfId: string): Promise<Battlefield | null> {
    const rows = await this.prisma.combatParticipant.findMany({
      where: { combatId },
      include: { npc: { include: { statusEffects: true } }, character: { include: { statusEffects: true } }, enemy: { include: { statusEffects: true } } },
      orderBy: { id: 'asc' },
    });
    const alive = rows.filter((p) => participantHp(p) > 0);
    const snapshots: ParticipantSnapshot[] = [];
    const hpRatios = new Map<string, number>();
    for (const p of alive) {
      const snapshot = await this.attack.snapshot(p.id);
      snapshots.push(snapshot);
      hpRatios.set(p.id, snapshot.hp / (await this.attack.maxHpOf(snapshot)));
    }

    const self = snapshots.find((s) => s.participantId === selfId);
    if (!self) return null;
    const ownSide = snapshots.filter((s) => sameSide(s, self));
    // Encantado: sus objetivos son los de su propio bando
    const foes = self.traits.turnsAgainstAllies ? ownSide.filter((s) => s !== self) : snapshots.filter((s) => !sameSide(s, self));

    return {
      self,
      hpRatios,
      allies: self.traits.turnsAgainstAllies ? [self] : ownSide,
      foes,
      statusIds: new Map(alive.map((p) => [p.id, new Set((p.character ?? p.enemy ?? p.npc)?.statusEffects.map((s) => s.statusId))])),
      activeSummons: alive.filter((p) => p.isSummon && p.isAlly === self.isParty && p.team === self.team).length,
    };
  }

  /** Una habilidad de la ficha que ahora mismo sirva de algo, o null para el ataque básico */
  private pickSkill(template: any, field: Battlefield): any | null {
    // Sin nadie a quien cuidar lucha como los demás: curándose sin parar no acabaría nunca el combate
    const helper = HELPS_ALLIES.has(template.behavior) && field.allies.length > 1;
    const skillChance = skillChanceFor(template.behavior, template.skillChance ?? ENEMY_SKILL_CHANCE, field.hpRatios.get(field.self.participantId)!);
    if (!helper && Math.random() >= skillChance) return null;
    const known = new Set<string>(template.skills ?? []);
    const usable = this.content
      .findAll('skills')
      .filter((s) => known.has(s.id) && !(field.self.traits.blocksMagic && isSpell(s)))
      .filter((s) => dealsDamage(s) || skillEffects(s).some((e) => this.isWorthUsing(s, e, field)));
    if (helper) {
      // Primero cura, luego refuerza; solo ataca si nadie lo necesita
      const helps = usable.filter((s) => skillTarget(s) !== 'enemy');
      const heals = helps.filter((s) => skillEffects(s).some((e) => e.type === 'heal' && this.isWorthUsing(s, e, field)));
      if (helps.length > 0) return pickOne(heals.length > 0 ? heals : helps);
      if (Math.random() >= skillChance) return null;
    }
    return usable.length > 0 ? pickOne(usable) : null;
  }

  private isWorthUsing(skill: any, effect: ReturnType<typeof skillEffects>[number], field: Battlefield): boolean {
    const target = { self: [field.self], ally: [this.weakestAlly(field)], enemy: field.foes }[skillTarget(skill)];
    const affected = { self: [field.self], allies: field.allies, enemies: field.foes, target }[effect.on ?? 'target'];
    switch (effect.type) {
      case 'status':
        return affected.some((s) => {
          const current = field.statusIds.get(s.participantId);
          return !current?.has(effect.statusId) && !current?.has(this.content.findById('status_effects', effect.statusId).thenImmune?.statusId);
        });
      case 'heal':
        return affected.some((s) => field.hpRatios.get(s.participantId)! < HEAL_BELOW_RATIO);
      case 'summon':
        return field.activeSummons === 0;
      default:
        return false;
    }
  }

  /** El aliado al que más le hace falta: el más malherido para lo que aguanta */
  private weakestAlly(field: Battlefield): ParticipantSnapshot {
    return [...field.allies].sort((a, b) => field.hpRatios.get(a.participantId)! - field.hpRatios.get(b.participantId)!)[0];
  }
}
