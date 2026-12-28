import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';
import { resolveItemDefinition } from '../characters/equipment.util';
import { UsableEffect } from '../common/interfaces/item-definition.interface';
import { CombatAttackService } from './combat-attack.service';
import { CombatLifecycleService, CombatOutcome } from './combat-lifecycle.service';
import { cellFarthestFrom, manhattan } from './combat.grid';
import { PvpRules } from './combat.pvp';
import { itemStatus, itemTarget, needsCombat, usableProblem } from './combat.items';
import { participantHp, sameSide, sideOf } from './combat.sides';
import { StatusOwner, applyStatusEffect } from './status-effects.util';
import { ItemUsedEvent } from './events/item-used.event';

type CombatState = Awaited<ReturnType<CombatLifecycleService['getCombatState']>>;
type Participant = CombatState['participants'][number];

interface UseContext {
  characterId: string;
  itemName: string;
  usable: UsableEffect;
  targetId?: string;
  combat: CombatState | null;
  self: Participant | null;
}

/** Lo que hará el objeto, ya validado: `apply` no debería fallar */
interface ItemPlan {
  message: string;
  /** Si devuelve frases, se añaden al mensaje: lo que solo se sabe al hacerlo */
  apply: () => Promise<unknown>;
}

/**
 * Uso de consumibles, dentro y fuera de combate. Todo sale del `usable` de
 * content/items.json (ver combat.items.ts). Primero se comprueba que el objeto
 * vaya a servir de algo y solo entonces se gasta.
 */
@Injectable()
export class CombatItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
    private readonly attack: CombatAttackService,
    private readonly lifecycle: CombatLifecycleService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async useItem(characterId: string, inventoryItemId: string, targetId?: string) {
    const character = await this.characters.findById(characterId);
    const item = character.inventory.find((i) => i.id === inventoryItemId);
    if (!item) throw new NotFoundException('Objeto no encontrado en el inventario de este personaje.');

    const { name: itemName, usable } = resolveItemDefinition(item, this.content);
    if (!usable) throw new BadRequestException(`"${itemName}" no es un objeto usable.`);
    const problem = usableProblem(usable, (id) => this.content.findAll('status_effects').some((s) => s.id === id));
    if (problem) throw new BadRequestException(`"${itemName}" está mal definido en items.json: ${problem}.`);
    if (character.currentHp <= 0) throw new BadRequestException('No puedes usar objetos mientras estás inconsciente (HP ≤ 0).');

    const { combat, self } = await this.findCombat(characterId);
    if (combat?.pvp && !(combat.pvp as unknown as PvpRules).allowItems) throw new BadRequestException('En este combate no se pueden usar objetos.');
    const plan = await this.plan({ characterId, itemName, usable, targetId, combat, self });

    if (self) await this.spendSecondaryAction(self.id);
    await this.spendItem(inventoryItemId);
    const notes = await plan.apply();

    const message = [`${character.name} usa ${itemName}:`, plan.message, ...(Array.isArray(notes) ? notes.map((n) => `${n}.`) : [])].filter(Boolean).join(' ');
    if (combat) {
      const combatEnded: CombatOutcome = await this.lifecycle.checkAndFinishCombat(combat.id);
      await this.eventEmitter.emitAsync('combat.itemUsed', new ItemUsedEvent(combat.id, combat.campaignId, message, combatEnded));
    }
    return { message };
  }

  /** El combate activo del personaje, si lo hay. En combate un objeto es la acción secundaria de su turno. */
  private async findCombat(characterId: string): Promise<Pick<UseContext, 'combat' | 'self'>> {
    const active = await this.prisma.combat.findFirst({
      where: { status: 'ACTIVE', participants: { some: { characterId } } },
      orderBy: { createdAt: 'desc' },
    });
    if (!active) return { combat: null, self: null };

    const combat = await this.lifecycle.getCombatState(active.id);
    const self = combat.participants[combat.turnIndex];
    if (self?.characterId !== characterId) throw new BadRequestException('En combate solo puedes usar objetos en tu turno.');
    if (self.usedSecondaryAction) throw new BadRequestException('Ya has usado tu acción secundaria este turno.');
    return { combat, self };
  }

  private async plan(ctx: UseContext): Promise<ItemPlan> {
    const { characterId, itemName, usable, combat, self } = ctx;
    if (needsCombat(usable) && !combat) throw new BadRequestException(`"${itemName}" solo sirve en combate.`);

    switch (usable.effect) {
      case 'heal': {
        const { currentHp } = await this.characters.findById(characterId);
        const after = Math.min(await this.characters.getMaxHp(characterId), currentHp + usable.value);
        if (after <= currentHp) throw new BadRequestException('Ya tienes la vida al máximo.');
        return {
          message: `recupera ${after - currentHp} de vida.`,
          apply: () => this.characters.setVitals(characterId, { currentHp: after }),
        };
      }
      case 'restore_mana': {
        const { currentMp } = await this.characters.findById(characterId);
        const after = Math.min(await this.characters.getMaxResource(characterId), currentMp + usable.value);
        if (after <= currentMp) throw new BadRequestException('Ya tienes el recurso al máximo.');
        return {
          message: `recupera ${after - currentMp} de recurso.`,
          apply: () => this.characters.setVitals(characterId, { currentMp: after }),
        };
      }
      case 'cure_status': {
        const status = this.content.findById('status_effects', usable.statusId);
        const where = { characterId, statusId: usable.statusId };
        if ((await this.prisma.statusEffectInstance.count({ where })) === 0) {
          throw new BadRequestException(`No tienes el estado "${status.name}".`);
        }
        return {
          message: `se libra del estado ${status.name}.`,
          apply: () => this.prisma.statusEffectInstance.deleteMany({ where }),
        };
      }
      case 'apply_status': {
        const definition = this.content.findById('status_effects', usable.statusId);
        const status = itemStatus(usable, definition);
        const enemies = itemTarget(usable) === 'self' ? [] : this.enemyTargets(ctx);
        const bearers: StatusOwner[] = enemies.length > 0
          ? enemies.map((e) => (e.characterId ? { characterId: e.characterId } : { enemyInstanceId: e.enemyId! }))
          : [{ characterId }];
        const who = enemies.length > 0 ? ` a ${this.names(enemies)}` : '';
        return {
          message: `${definition.name}${who} (${status.duration} ${status.duration === 1 ? 'turno' : 'turnos'}).`,
          apply: async () => {
            const affected: boolean[] = [];
            for (const bearer of bearers) affected.push(await applyStatusEffect(this.prisma, bearer, status, definition));
            return affected.every(Boolean) ? [] : [`${definition.name} no afecta a quien aún está prevenido`];
          },
        };
      }
      case 'revive': {
        const ally = await this.fallenAlly(ctx);
        const hp = Math.max(1, Math.round((await this.characters.getMaxHp(ally.id) * usable.hpPercent) / 100));
        return {
          message: `${ally.name} vuelve a levantarse con ${hp} de vida.`,
          apply: () => this.characters.setVitals(ally.id, { currentHp: hp }),
        };
      }
      case 'teleport': {
        const others = combat!.participants.filter((p) => p.id !== self!.id && p.posX !== null && p.posY !== null);
        const cellOf = (p: Participant) => ({ x: p.posX!, y: p.posY! });
        const threats = others.filter((p) => this.isRival(self!, p) && participantHp(p) > 0).map(cellOf);
        const cell = cellFarthestFrom(threats, others.map(cellOf));
        if (!cell) throw new BadRequestException('No hay ninguna casilla libre a la que escapar.');
        return {
          message: `aparece en (${cell.x}, ${cell.y}), lejos de los enemigos.`,
          apply: () => this.prisma.combatParticipant.update({ where: { id: self!.id }, data: { posX: cell.x, posY: cell.y } }),
        };
      }
      case 'damage': {
        const enemies = this.enemyTargets(ctx);
        return {
          message: '',
          apply: async () => {
            const notes: string[] = [];
            for (const enemy of enemies) {
              const target = await this.attack.snapshot(enemy.id);
              const lost = await this.attack.dealFlatDamage(target, usable.value, notes);
              if (lost > 0) notes.push(`${target.name} recibe ${lost} de daño${target.hp <= 0 ? ' y cae' : ''}`);
            }
            return notes;
          },
        };
      }
    }
  }

  private names(enemies: Participant[]): string {
    return enemies.map((e) => e.character?.name ?? e.enemy!.displayName ?? this.content.findById('enemies', e.enemy!.enemyId).name).join(', ');
  }

  private isRival(self: Participant, other: Participant): boolean {
    return !sameSide(sideOf(self), sideOf(other));
  }

  /** Enemigos en pie, a alcance y de una categoría a la que afecte el objeto */
  private enemyTargets({ usable, itemName, targetId, combat, self }: UseContext): Participant[] {
    const { range, targetCategories } = usable as { range?: number; targetCategories?: string[] };
    const alive = combat!.participants.filter((p) => this.isRival(self!, p) && participantHp(p) > 0);
    const affected = (p: Participant) =>
      !targetCategories || (!!p.enemy && targetCategories.includes(this.content.findById('enemies', p.enemy.enemyId).category));
    const inRange = (p: Participant) =>
      range === undefined || [p.posX, p.posY, self!.posX, self!.posY].includes(null) ||
      manhattan({ x: p.posX!, y: p.posY! }, { x: self!.posX!, y: self!.posY! }) <= range;

    if (itemTarget(usable) === 'enemies_in_range') {
      const targets = alive.filter((p) => affected(p) && inRange(p));
      if (targets.length === 0) throw new BadRequestException(`"${itemName}" no alcanza a ningún enemigo desde aquí.`);
      return targets;
    }

    const target = alive.find((p) => targetId && (p.enemyId === targetId || p.characterId === targetId));
    if (!target) throw new BadRequestException('Elige un enemigo en pie.');
    if (!affected(target)) throw new BadRequestException(`"${itemName}" solo afecta a: ${targetCategories!.join(', ')}.`);
    if (!inRange(target)) throw new BadRequestException(`Ese enemigo está demasiado lejos (alcance ${range}).`);
    return [target];
  }

  /** Un compañero caído: del mismo combate o, fuera de él, de la misma campaña y escena */
  private async fallenAlly({ characterId, targetId, combat, self }: UseContext) {
    const ally = targetId ? await this.prisma.character.findUnique({ where: { id: targetId } }) : null;
    const together = combat
      ? combat.participants.some((p) => p.characterId === targetId && !this.isRival(self!, p))
      : await this.meet(characterId, targetId ?? '');
    if (!ally || !together || ally.currentHp > 0) throw new BadRequestException('Elige un compañero caído.');
    return ally;
  }

  /** ¿Juegan juntos en alguna campaña y, si el grupo está separado, en la misma escena? */
  private async meet(characterId: string, otherId: string): Promise<boolean> {
    const members = await this.prisma.campaignMember.findMany({
      where: { characterId: { in: [characterId, otherId] }, kicked: false },
      select: { characterId: true, campaignId: true, scene: true },
    });
    const others = members.filter((m) => m.characterId === otherId);
    return members.some((m) => m.characterId === characterId && others.some((o) => o.campaignId === m.campaignId && o.scene === m.scene));
  }

  private async spendSecondaryAction(participantId: string) {
    const { count } = await this.prisma.combatParticipant.updateMany({
      where: { id: participantId, usedSecondaryAction: false },
      data: { usedSecondaryAction: true },
    });
    if (count === 0) throw new BadRequestException('Ya has usado tu acción secundaria este turno.');
  }

  /** Gasta una unidad; condicional, para que un doble clic no use dos veces la última */
  private async spendItem(inventoryItemId: string) {
    const { count: deleted } = await this.prisma.inventoryItem.deleteMany({ where: { id: inventoryItemId, quantity: { lte: 1 } } });
    if (deleted > 0) return;
    const { count } = await this.prisma.inventoryItem.updateMany({
      where: { id: inventoryItemId, quantity: { gt: 1 } },
      data: { quantity: { decrement: 1 } },
    });
    if (count === 0) throw new BadRequestException('Ya no te queda ese objeto.');
  }
}
