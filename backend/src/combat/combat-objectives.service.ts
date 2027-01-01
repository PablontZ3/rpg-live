import { randomUUID } from 'crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { requireText } from '../common/validators/text';
import { rollCheck } from '../dice/check.rules';
import { edgeOn } from '../dice/proficiency.rules';
import { CharactersService } from '../characters/characters.service';
import { CombatAttackService } from './combat-attack.service';
import { canStillSave } from './combat.death';
import { findCombatant, groundOf, loadField } from './combat.field';
import { MAX_OBJECTIVES, Objective, ObjectiveSetup, describeAttempt, isWithinReach, objectiveProblem } from './combat.objectives';
import { sameSide } from './combat.sides';

/** Lo que se hace en un combate sin pelear: cumplir objetivos, y animar a los demás desde el suelo */
@Injectable()
export class CombatObjectivesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly attack: CombatAttackService,
    private readonly characters: CharactersService,
  ) {}

  /** Devuelve la frase para el registro */
  async add(combatId: string, setup: ObjectiveSetup & { name?: unknown }): Promise<string> {
    const name = requireText(setup.name, 'El objetivo', 100);
    const proficiency = setup.proficiencyId ? this.content.findById('proficiencies', String(setup.proficiencyId)) : null;
    if (proficiency) setup = { ...setup, stat: proficiency.stat };
    const { status, objectives, terrain } = await this.read(combatId);
    if (status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    const problem = objectiveProblem(setup, groundOf(this.content, { terrain }));
    if (problem) throw new BadRequestException(problem);
    if (objectives.length >= MAX_OBJECTIVES) throw new BadRequestException(`Un combate no puede tener más de ${MAX_OBJECTIVES} objetivos.`);
    const { stat, difficulty, needed, posX, posY } = setup as Partial<Objective>;
    const objective: Objective = {
      id: randomUUID(), name, stat: stat ?? null, proficiencyId: proficiency?.id ?? null, difficulty: stat ? difficulty! : null, needed: needed!, done: 0, posX: posX ?? null, posY: posY ?? null,
    };
    await this.save(combatId, [...objectives, objective]);
    return `Nuevo objetivo: «${name}»${needed! > 1 ? ` (${needed} veces)` : ''}.`;
  }

  async remove(combatId: string, objectiveId: unknown): Promise<string> {
    const { objectives } = await this.read(combatId);
    const objective = this.find(objectives, objectiveId);
    await this.save(combatId, objectives.filter((o) => o !== objective));
    return `El máster retira el objetivo «${objective.name}».`;
  }

  /** Intentarlo gasta la acción principal, salga o no */
  async attempt(combatId: string, actorParticipantId: string, objectiveId: unknown): Promise<string> {
    const field = await loadField(this.prisma, combatId);
    this.attack.assertMainAction(field, actorParticipantId);
    const actor = this.attack.snapshotsOf(field).find(actorParticipantId);
    if (actor.hp <= 0) throw new BadRequestException('No puedes actuar mientras estás inconsciente (HP ≤ 0).');
    const objectives = (field.objectives as unknown as Objective[] | null) ?? [];
    const objective = this.find(objectives, objectiveId);
    if (objective.done >= objective.needed) throw new BadRequestException('Ese objetivo ya está cumplido.');
    if (!isWithinReach(objective, actor)) throw new BadRequestException(`Estás lejos: acércate a la casilla de «${objective.name}».`);

    const { character } = findCombatant(field, actorParticipantId);
    const { edge } = edgeOn(character ? this.characters.edgeSources(character) : [], objective.proficiencyId);
    const roll = objective.stat ? rollCheck(actor.stats, objective.stat, objective.difficulty!, edge) : null;
    const after = !roll || roll.success ? { ...objective, done: objective.done + 1 } : objective;
    await this.attack.consumeMainAction(actorParticipantId);
    if (after !== objective) await this.save(combatId, objectives.map((o) => (o === objective ? after : o)));
    return describeAttempt(actor.name, after, roll);
  }

  /**
   * Quien ha fallado las tres salvaciones ya no tira: una vez por ronda, puede
   * dar a un compañero el estado marcado con `cheerAction` en status_effects.json.
   */
  async cheer(combatId: string, actorParticipantId: string, targetParticipantId: string): Promise<string> {
    const field = await loadField(this.prisma, combatId);
    if (field.status !== 'ACTIVE') throw new BadRequestException('Este combate ya ha terminado.');
    const { find } = this.attack.snapshotsOf(field);
    const actor = find(actorParticipantId);
    const participant = findCombatant(field, actorParticipantId);
    if (actor.kind !== 'character' || actor.hp > 0 || canStillSave(participant)) throw new BadRequestException('Solo puede animar quien ha caído y ya no tira para levantarse.');
    if (participant.cheeredRound === field.round) throw new BadRequestException('Ya has animado a alguien en esta ronda.');
    const ally = find(targetParticipantId);
    if (!sameSide(actor, ally)) throw new BadRequestException('Solo puedes animar a los tuyos.');
    if (ally.hp <= 0) throw new BadRequestException(`${ally.name} también ha caído.`);
    const status = this.content.findAll('status_effects').find((s) => s.cheerAction);
    if (!status) throw new BadRequestException('En este juego no se puede animar.');

    await this.prisma.combatParticipant.update({ where: { id: actorParticipantId }, data: { cheeredRound: field.round } });
    await this.attack.applyStatus(ally, { statusId: status.id, duration: status.defaultDuration ?? 1 });
    return `${actor.name}, desde el suelo, anima a ${ally.name}: ${status.name}.`;
  }

  private async read(combatId: string) {
    const { status, objectives, terrain } = await this.prisma.combat.findUniqueOrThrow({ where: { id: combatId }, select: { status: true, objectives: true, terrain: true } });
    return { status, terrain, objectives: (objectives as unknown as Objective[] | null) ?? [] };
  }

  private save(combatId: string, objectives: Objective[]) {
    return this.prisma.combat.update({ where: { id: combatId }, data: { objectives: objectives as unknown as Prisma.InputJsonValue } });
  }

  private find(objectives: Objective[], id: unknown): Objective {
    const found = objectives.find((o) => o.id === id);
    if (!found) throw new BadRequestException('Ese objetivo ya no existe.');
    return found;
  }
}
