import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CombatAttackService, ParticipantSnapshot } from './combat-attack.service';
import { CombatMovementService } from './combat-movement.service';
import { CombatOutcome } from './combat-lifecycle.service';
import { participantHp } from './combat.sides';
import { canAffectNpc, dealsDamage, isSpell, skillEffects, skillRange, skillTarget } from './combat.skills';
import { EnemyTargetCandidate, resolveEnemyBehavior } from './enemy-ai';

export interface EnemyTurnSummary {
  actorName: string;
  targetName: string;
  hit: boolean;
  damage: number;
  isCritical?: boolean;
  skillName?: string;
  /** Habilidad sin golpe (mejora, invocación, maldición...): lo ocurrido está en `effects` */
  isSupport?: boolean;
  effects?: string[];
  /** Criatura invocada por el grupo, no un enemigo */
  isAlly?: boolean;
  combatEnded?: CombatOutcome;
}

/** Probabilidad de usar una habilidad en vez del ataque básico; enemies.json puede cambiarla con `skillChance` */
const ENEMY_SKILL_CHANCE = 0.35;
/** Por debajo de esta fracción de vida compensa curarse */
const HEAL_BELOW_RATIO = 0.6;

interface Battlefield {
  self: ParticipantSnapshot;
  selfHpRatio: number;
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
   * el grupo. Devuelve un resumen ligero sin tiradas de dado completas.
   */
  async resolveEnemyTurn(combatId: string, enemyParticipantId: string): Promise<EnemyTurnSummary | null> {
    const participant = await this.prisma.combatParticipant.findUnique({ where: { id: enemyParticipantId }, include: { enemy: true } });
    if (!participant?.enemy) return null;
    const template = this.content.findById('enemies', participant.enemy.enemyId);

    const field = await this.readBattlefield(combatId, enemyParticipantId, template.hp);
    if (!field || field.foes.length === 0) return null;
    const { self } = field;

    try {
      const skill = this.pickSkill(template, field);
      if (skill && skillTarget(skill) !== 'enemy') {
        const target = skillTarget(skill) === 'self' ? self : this.weakestAlly(field);
        return await this.act(combatId, self, target, skill);
      }

      const reach = participant.movementLeft + (skill ? skillRange(skill) : 1);
      const candidates: EnemyTargetCandidate[] = field.foes
        .filter((foe) => foe.kind !== 'npc' || !skill || canAffectNpc(skill))
        .map((foe) => ({ participantId: foe.participantId, currentHp: foe.hp, distance: this.movement.distanceBetween(self, foe) }))
        .filter((c) => c.distance <= reach);

      if (candidates.length === 0) {
        // Nadie a tiro este turno: se acerca al más próximo en vez de quedarse quieto
        const [closest] = [...field.foes].sort((a, b) => this.movement.distanceBetween(self, a) - this.movement.distanceBetween(self, b));
        await this.movement.moveIntoRange(enemyParticipantId, closest.participantId, 1);
        return null;
      }

      const chosenId = resolveEnemyBehavior(template.behavior)(candidates, { selfHpRatio: field.selfHpRatio });
      const target = field.foes.find((f) => f.participantId === chosenId);
      return target ? await this.act(combatId, self, target, skill) : null;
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
    const [closest] = [...field.foes].sort((a, b) => this.movement.distanceBetween(self, a) - this.movement.distanceBetween(self, b));
    try {
      return await this.act(combatId, self, closest, null);
    } catch (error: any) {
      this.logger.error(`Falló el turno de ${self.name}: ${error.message}`, error.stack);
      return null;
    }
  }

  private async act(combatId: string, self: ParticipantSnapshot, target: ParticipantSnapshot, skill: any | null): Promise<EnemyTurnSummary | null> {
    const action = { combatId, actorParticipantId: self.participantId, targetParticipantId: target.participantId };
    const result: any = skill ? await this.attack.useSkill({ ...action, skillId: skill.id }) : await this.attack.basicAttack(action);
    if (result.outOfRange) return null; // el objetivo está rodeado: no ha llegado a atacar

    return {
      actorName: self.name,
      targetName: target.name,
      hit: result.hit,
      damage: result.damage,
      isCritical: result.isCritical,
      skillName: skill?.name,
      isSupport: result.isSupport,
      effects: result.effects,
      isAlly: self.isParty,
      combatEnded: result.combatEnded,
    };
  }

  private async readBattlefield(combatId: string, selfId: string, maxHp?: number): Promise<Battlefield | null> {
    const rows = await this.prisma.combatParticipant.findMany({
      where: { combatId },
      include: { npc: true, character: { include: { statusEffects: true } }, enemy: { include: { statusEffects: true } } },
      orderBy: { id: 'asc' },
    });
    const alive = rows.filter((p) => participantHp(p) > 0);
    const snapshots: ParticipantSnapshot[] = [];
    for (const p of alive) snapshots.push(await this.attack.snapshot(p.id));

    const self = snapshots.find((s) => s.participantId === selfId);
    if (!self) return null;
    const sameSide = snapshots.filter((s) => s.isParty === self.isParty);
    // Encantado: sus objetivos son los de su propio bando
    const foes = self.traits.turnsAgainstAllies ? sameSide.filter((s) => s !== self) : snapshots.filter((s) => s.isParty !== self.isParty);

    return {
      self,
      selfHpRatio: self.hp / (maxHp ?? self.hp),
      allies: self.traits.turnsAgainstAllies ? [self] : sameSide,
      foes,
      statusIds: new Map(alive.map((p) => [p.id, new Set((p.character ?? p.enemy)?.statusEffects.map((s) => s.statusId))])),
      activeSummons: alive.filter((p) => p.isSummon && p.isAlly === self.isParty).length,
    };
  }

  /** Una habilidad de la ficha que ahora mismo sirva de algo, o null para el ataque básico */
  private pickSkill(template: any, field: Battlefield): any | null {
    if (Math.random() >= (template.skillChance ?? ENEMY_SKILL_CHANCE)) return null;
    const known = new Set<string>(template.skills ?? []);
    const usable = this.content
      .findAll('skills')
      .filter((s) => known.has(s.id) && !(field.self.traits.blocksMagic && isSpell(s)))
      .filter((s) => dealsDamage(s) || skillEffects(s).some((e) => this.isWorthUsing(e, field)));
    return usable.length > 0 ? usable[Math.floor(Math.random() * usable.length)] : null;
  }

  private isWorthUsing(effect: ReturnType<typeof skillEffects>[number], field: Battlefield): boolean {
    const affected = { self: [field.self], allies: field.allies, enemies: field.foes, target: field.foes }[effect.on ?? 'target'];
    switch (effect.type) {
      case 'status':
        return affected.some((s) => s.kind !== 'npc' && !field.statusIds.get(s.participantId)?.has(effect.statusId));
      case 'heal':
        return field.selfHpRatio < HEAL_BELOW_RATIO;
      case 'summon':
        return field.activeSummons === 0;
      default:
        return false;
    }
  }

  /** El aliado al que más le hace falta: el que tenga menos vida */
  private weakestAlly(field: Battlefield): ParticipantSnapshot {
    return [...field.allies].sort((a, b) => a.hp - b.hp)[0];
  }
}
