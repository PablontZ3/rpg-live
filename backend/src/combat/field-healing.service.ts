import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';
import { CoreStats, abilityModifier, rollDice } from './combat.formulas';
import { applySkillRank, healsOutsideCombat, skillEffects, skillRequiredLevel, skillTarget } from './combat.skills';

/**
 * Curar y reanimar con habilidades fuera de combate. Cuestan lo mismo que en él,
 * y solo cuentan sus curas: los estados duran turnos, y aquí no los hay.
 */
@Injectable()
export class FieldHealingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
  ) {}

  /** `characterId` y los suyos: con quienes está ahora mismo en esa campaña */
  async companions(campaignId: string, characterId: string): Promise<string[]> {
    const members = await this.prisma.campaignMember.findMany({
      where: { campaignId, kicked: false, characterId: { not: null } },
      select: { characterId: true, scene: true },
    });
    const me = members.find((m) => m.characterId === characterId);
    if (!me) throw new ForbiddenException('Tu personaje no está en esta campaña.');
    return members.filter((m) => m.scene === me.scene).map((m) => m.characterId!);
  }

  /** Dentro de la cola de todos los `companions`: puede curar a varios */
  async use(campaignId: string, characterId: string, skillId: string, targetId: string | undefined) {
    const allies = await this.companions(campaignId, characterId);
    const { status } = await this.prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { status: true } });
    if (status === 'PAUSED' || status === 'FINISHED' || status === 'LOBBY') throw new BadRequestException('La partida no está en marcha.');

    const caster = await this.prisma.character.findUniqueOrThrow({ where: { id: characterId }, include: { inventory: true, learnedSkills: true } });
    if (caster.currentHp <= 0) throw new BadRequestException('No puedes curar mientras estás inconsciente (HP ≤ 0).');
    const klass = this.content.findById('classes', caster.classId);
    const base = this.content.findById('skills', skillId);
    const learned = caster.learnedSkills.find((s) => s.skillId === skillId);
    if (!learned || caster.level < skillRequiredLevel(klass, skillId)) throw new BadRequestException(`Ahora no puedes usar "${base.name}".`);
    const skill = applySkillRank(base, learned.rank);
    if (!healsOutsideCombat(skill)) throw new BadRequestException(`"${skill.name}" solo sirve en combate.`);
    const cost = skill.cost ?? 0;
    if (caster.currentMp < cost) throw new BadRequestException(`No tienes ${klass.resourceName ?? 'recurso'} suficiente: cuesta ${cost} y te quedan ${caster.currentMp}.`);

    const aimed = skillTarget(skill) === 'self' ? characterId : (targetId ?? characterId);
    if (!allies.includes(aimed)) throw new BadRequestException('Ese compañero no está contigo.');
    const { stats } = this.characters.equippedEffects(caster);

    // Quien pelea ahora, aquí o en otra campaña, se cura en su combate
    const busy = await this.prisma.combatParticipant.findMany({ where: { characterId: { in: allies }, combat: { status: 'ACTIVE' } }, select: { characterId: true } });
    const isBusy = (id: string) => busy.some((b) => b.characterId === id);
    if (isBusy(characterId)) throw new BadRequestException('Estás en combate: úsala en tu turno.');
    if (isBusy(aimed)) throw new BadRequestException('Ese compañero está en combate.');

    const party = await this.prisma.character.findMany({ where: { id: { in: allies.filter((id) => !isBusy(id)) } }, include: { inventory: true } });
    const healed = new Map<string, number>(); // personaje → vida con la que queda
    for (const effect of skillEffects(skill)) {
      if (effect.type !== 'heal' && effect.type !== 'revive') continue;
      const scope = effect.on ?? 'target';
      const reached = party.filter((c) => (scope === 'allies' ? true : c.id === (scope === 'self' ? characterId : aimed)));
      for (const c of reached) {
        const hp = healed.get(c.id) ?? c.currentHp;
        const { hp: maxHp } = this.characters.maxVitals(c);
        if (effect.type === 'revive' ? hp > 0 : hp <= 0 || hp >= maxHp) continue;
        const modifier = 'stat' in effect && effect.stat ? abilityModifier(stats[effect.stat as keyof CoreStats]) : 0;
        const amount = effect.maxHpRatio
          ? Math.round(maxHp * effect.maxHpRatio)
          : Math.round((rollDice(('dice' in effect && effect.dice) || 8) + modifier) * (('multiplier' in effect && effect.multiplier) || 1));
        healed.set(c.id, Math.min(maxHp, hp + Math.max(1, amount)));
      }
    }
    if (healed.size === 0) throw new BadRequestException(`"${skill.name}" no serviría de nada ahora: ${skillEffects(skill).some((e) => e.type === 'revive') ? 'elige a un compañero caído' : 'elige a alguien herido y en pie'}.`);

    await this.characters.setVitals(characterId, { currentMp: caster.currentMp - cost });
    const parts: string[] = [];
    for (const c of party) {
      const hp = healed.get(c.id);
      if (hp === undefined) continue;
      await this.characters.setVitals(c.id, { currentHp: hp });
      parts.push(c.currentHp <= 0 ? `${c.name} se levanta con ${hp} de vida` : `${c.name} recupera ${hp - c.currentHp} de vida`);
    }
    return { message: `${caster.name} usa ${skill.name}: ${parts.join(', ')}.` };
  }
}
