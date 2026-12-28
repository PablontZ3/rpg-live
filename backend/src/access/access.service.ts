import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { CampaignStatus } from '@prisma/client';
import { PrismaService } from '../prisma.service';

/** Papel real de un usuario en UNA campaña (no confundir con `User.role`, que solo dice si dirige alguna) */
export type CampaignRole = 'MASTER' | 'PLAYER' | null;

export interface CampaignRef {
  id: string;
  code: string;
  masterId: string;
}

const FINISHED = 'La campaña ha terminado: reábrela para hacer cambios.';
const CAMPAIGN_REF = { id: true, code: true, masterId: true } as const;

/**
 * AccessService
 * ---------------------------------------------------------------------------
 * Única fuente de verdad sobre quién puede tocar qué. Tener rol MASTER en el
 * token solo significa "dirige alguna campaña": cada acción debe comprobar
 * además que esa campaña (o ese personaje, o ese combate) es la suya.
 *
 * Los datos que llegan por socket no pasan por el ValidationPipe global, así
 * que aquí se comprueba que los ids sean texto antes de consultar.
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  private requireId(value: unknown): string {
    if (typeof value !== 'string' || value === '') throw new BadRequestException('Falta un identificador válido.');
    return value;
  }

  async findCampaign(ref: { id: unknown } | { code: unknown }): Promise<CampaignRef> {
    const where = 'id' in ref ? { id: this.requireId(ref.id) } : { code: this.requireId(ref.code) };
    const campaign = await this.prisma.campaign.findUnique({ where, select: CAMPAIGN_REF });
    if (!campaign) throw new NotFoundException('Campaña no encontrada.');
    return campaign;
  }

  private async roleIn(campaign: CampaignRef, userId: string): Promise<CampaignRole> {
    if (campaign.masterId === this.requireId(userId)) return 'MASTER';
    const member = await this.prisma.campaignMember.findUnique({
      where: { campaignId_userId: { campaignId: campaign.id, userId } },
      select: { kicked: true },
    });
    return member && !member.kicked ? 'PLAYER' : null;
  }

  // --- Campañas --------------------------------------------------------------

  async campaignRole(code: string, userId: string): Promise<CampaignRole> {
    return this.roleIn(await this.findCampaign({ code }), userId);
  }

  /** Máster de la campaña o jugador que sigue en ella */
  async assertMember(ref: { id: unknown } | { code: unknown }, userId: string): Promise<CampaignRef> {
    const campaign = await this.findCampaign(ref);
    if (!(await this.roleIn(campaign, userId))) throw new ForbiddenException('No participas en esta campaña.');
    return campaign;
  }

  /** Un jugador de la campaña, con el nombre por el que se le conoce en la mesa */
  async findPlayer(campaignId: string, userId: string): Promise<{ userId: string; name: string } | null> {
    const member = await this.prisma.campaignMember.findUnique({
      where: { campaignId_userId: { campaignId, userId: this.requireId(userId) } },
      select: { kicked: true, character: { select: { name: true } }, user: { select: { displayName: true } } },
    });
    return member && !member.kicked ? { userId, name: member.character?.name ?? member.user.displayName } : null;
  }

  async assertMaster(ref: { id: unknown } | { code: unknown }, userId: string): Promise<CampaignRef> {
    const campaign = await this.findCampaign(ref);
    if (campaign.masterId !== userId) throw new ForbiddenException('Solo el máster de esta campaña puede hacer esto.');
    return campaign;
  }

  /** Terminada, la campaña solo se consulta: para cambiar algo de la partida hay que reabrirla */
  async assertNotFinished(campaignId: string) {
    const finished = await this.prisma.campaign.count({ where: { id: this.requireId(campaignId), status: 'FINISHED' } });
    if (finished > 0) throw new BadRequestException(FINISHED);
  }

  // --- Personajes --------------------------------------------------------------

  /** Campañas en las que el personaje está jugando ahora */
  async campaignsOfCharacter(characterId: string): Promise<(CampaignRef & { status: CampaignStatus })[]> {
    const memberships = await this.prisma.campaignMember.findMany({
      where: { characterId: this.requireId(characterId), kicked: false },
      select: { campaign: { select: { ...CAMPAIGN_REF, status: true } } },
    });
    return memberships.map((m) => m.campaign);
  }

  private async isOwner(characterId: string, userId: string): Promise<boolean> {
    const character = await this.prisma.character.findUnique({
      where: { id: this.requireId(characterId) },
      select: { ownerId: true },
    });
    if (!character) throw new NotFoundException('Personaje no encontrado.');
    return character.ownerId === this.requireId(userId);
  }

  async assertCharacterOwner(characterId: string, userId: string) {
    if (!(await this.isOwner(characterId, userId))) {
      throw new ForbiddenException('No puedes modificar el personaje de otro jugador.');
    }
  }

  /** Recompensas y ajustes: solo el máster de una campaña sin terminar en la que juega el personaje */
  async assertCharacterMaster(characterId: string, userId: string) {
    const campaigns = (await this.campaignsOfCharacter(characterId)).filter((c) => c.masterId === userId);
    if (campaigns.length === 0) throw new ForbiddenException('Solo el máster de la campaña de este personaje puede hacer esto.');
    if (campaigns.every((c) => c.status === 'FINISHED')) throw new BadRequestException(FINISHED);
  }

  async assertCharacterOwnerOrMaster(characterId: string, userId: string) {
    if (await this.isOwner(characterId, userId)) return;
    await this.assertCharacterMaster(characterId, userId);
  }

  /** Ver la ficha: su dueño y quienes comparten campaña con él */
  async assertCanViewCharacter(characterId: string, userId: string) {
    if (await this.isOwner(characterId, userId)) return;
    for (const campaign of await this.campaignsOfCharacter(characterId)) {
      if (await this.roleIn(campaign, userId)) return;
    }
    throw new ForbiddenException('No compartes campaña con este personaje.');
  }

  /** Quitar de en medio a quien está combatiendo dejaría un hueco en el orden de turnos */
  async assertNotInCombat(characterId: string, message: string, campaignId?: string) {
    const fighting = await this.prisma.combatParticipant.count({
      where: { characterId: this.requireId(characterId), combat: { status: 'ACTIVE', campaignId } },
    });
    if (fighting > 0) throw new BadRequestException(message);
  }

  /** Los dos juegan en esa campaña y, si el grupo está separado, están en la misma escena */
  async isTogether(campaignId: string, characterId: string, otherId: string): Promise<boolean> {
    const members = await this.prisma.campaignMember.findMany({
      where: { campaignId, kicked: false, characterId: { in: [characterId, otherId] } },
      select: { characterId: true, scene: true },
    });
    const sceneOf = (id: string) => members.find((m) => m.characterId === id)?.scene;
    const scene = sceneOf(characterId);
    return scene !== undefined && scene === sceneOf(otherId);
  }

  /** Con el grupo separado, el combate puede ser de la otra escena: a ese personaje no le afecta */
  async isFightElsewhere(campaignId: string, characterId: string): Promise<boolean> {
    const members = await this.prisma.campaignMember.findMany({
      where: { campaignId, kicked: false, characterId: { not: null } },
      select: { characterId: true, scene: true, character: { select: { combatants: { where: { combat: { campaignId, status: 'ACTIVE' } }, select: { id: true } } } } },
    });
    const me = members.find((m) => m.characterId === characterId);
    return !!me && members.every((m) => m.scene !== me.scene || m.character!.combatants.length === 0);
  }

  // --- Combate -----------------------------------------------------------------

  private async campaignOfCombat(combatId: unknown): Promise<CampaignRef> {
    const combat = await this.prisma.combat.findUnique({
      where: { id: this.requireId(combatId) },
      select: { campaign: { select: CAMPAIGN_REF } },
    });
    if (!combat) throw new NotFoundException('Combate no encontrado.');
    return combat.campaign;
  }

  async assertCombatMember(combatId: string, userId: string): Promise<CampaignRef> {
    return this.assertMember({ id: (await this.campaignOfCombat(combatId)).id }, userId);
  }

  async assertCombatMaster(combatId: string, userId: string): Promise<CampaignRef> {
    return this.assertMaster({ id: (await this.campaignOfCombat(combatId)).id }, userId);
  }

  /**
   * Actuar con un participante: el máster de esa campaña con cualquiera
   * (enemigos y NPC incluidos); un jugador, solo con su personaje.
   */
  async assertCanAct(combatId: string, participantId: string, userId: string): Promise<CampaignRef> {
    const participant = await this.prisma.combatParticipant.findUnique({
      where: { id: this.requireId(participantId) },
      select: {
        combatId: true,
        character: { select: { ownerId: true } },
        combat: { select: { campaign: { select: CAMPAIGN_REF } } },
      },
    });
    if (!participant || participant.combatId !== combatId) {
      throw new NotFoundException('Participante no encontrado en este combate.');
    }

    const { campaign } = participant.combat;
    const role = await this.roleIn(campaign, userId);
    if (role === 'MASTER') return campaign;
    if (role === 'PLAYER' && participant.character?.ownerId === userId) return campaign;
    throw new ForbiddenException('Solo puedes actuar con tu propio personaje.');
  }

  /** El máster ajusta la vida de un participante: devuelve también a qué combate pertenece de verdad */
  async assertParticipantMaster(participantId: string, userId: string): Promise<{ combatId: string; campaign: CampaignRef }> {
    const participant = await this.prisma.combatParticipant.findUnique({
      where: { id: this.requireId(participantId) },
      select: { combatId: true },
    });
    if (!participant) throw new NotFoundException('Participante no encontrado en este combate.');
    return { combatId: participant.combatId, campaign: await this.assertCombatMaster(participant.combatId, userId) };
  }

  /** Solo entran en combate los personajes, enemigos y NPC de esa campaña */
  async assertCombatants(campaignId: string, characterIds: unknown, enemyInstanceIds: unknown, npcIds: unknown = []) {
    const characters = this.uniqueIds(characterIds);
    const enemies = this.uniqueIds(enemyInstanceIds);
    const npcs = this.uniqueIds(npcIds);
    const [members, instances, ownNpcs] = await Promise.all([
      this.prisma.campaignMember.findMany({
        where: { campaignId, kicked: false, characterId: { in: characters } },
        select: { characterId: true },
      }),
      this.prisma.enemyInstance.count({ where: { campaignId, id: { in: enemies } } }),
      this.prisma.npcInstance.count({ where: { campaignId, id: { in: npcs } } }),
    ]);
    if (new Set(members.map((m) => m.characterId)).size !== characters.length || instances !== enemies.length || ownNpcs !== npcs.length) {
      throw new ForbiddenException('Alguno de los combatientes no pertenece a esta campaña.');
    }
  }

  private uniqueIds(ids: unknown): string[] {
    if (!Array.isArray(ids)) throw new BadRequestException('Falta la lista de combatientes.');
    return [...new Set(ids.map((id) => this.requireId(id)))];
  }
}
