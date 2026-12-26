import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma.service';
import { ContentService } from '../content/content.service';
import { CharactersService } from '../characters/characters.service';
import { AddEnemyDto, CreateCampaignDto, JoinCampaignDto, UpdateCampaignDto } from './dto/create-campaign.dto';
import { CreateNpcDto, UpdateNpcDto } from './dto/npc.dto';
import { CampaignMembersChangedEvent } from './events/campaign-members-changed.event';
import { CampaignListUpdatedEvent } from './events/campaign-list-updated.event';

function randomCode(): string {
  const words = ['DRAGON', 'FOREST', 'CRYPT', 'RIVER', 'PEAK', 'RUINS', 'TOWER', 'CAVE', 'MARSH'];
  const word = words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(Math.random() * 9000 + 1000);
  return `${word}-${num}`;
}

@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  // ---------------------------------------------------------------------
  // CRUD del Máster
  // ---------------------------------------------------------------------

  async create(masterId: string, dto: CreateCampaignDto) {
    let code = randomCode();
    while (await this.prisma.campaign.findUnique({ where: { code } })) {
      code = randomCode();
    }
    const passwordHash = dto.password ? await bcrypt.hash(dto.password, 10) : null;

    // Auto-upgrade user to MASTER role if they're creating their first campaign
    const user = await this.prisma.user.findUnique({ where: { id: masterId } });
    let wasUpgraded = false;
    if (user && user.role === 'PLAYER') {
      await this.prisma.user.update({
        where: { id: masterId },
        data: { role: 'MASTER' },
      });
      wasUpgraded = true;
    }

    const campaign = await this.prisma.campaign.create({
      data: {
        name: dto.name,
        description: dto.description,
        imageUrl: dto.imageUrl,
        maxPlayers: dto.maxPlayers ?? 6,
        visibility: dto.visibility ?? 'PUBLIC',
        passwordHash,
        code,
        masterId,
      },
    });

    // Notificar a todos los clientes del lobby que la lista de campañas cambió
    this.eventEmitter.emit('lobby.campaignListUpdated', new CampaignListUpdatedEvent());

    return { campaign, wasUpgraded, userDisplayName: user?.displayName };
  }

  async assertMaster(campaignId: string, userId: string) {
    const campaign = await this.prisma.campaign.findUnique({ where: { id: campaignId } });
    if (!campaign) throw new NotFoundException('Campaña no encontrada.');
    if (campaign.masterId !== userId) throw new ForbiddenException('Solo el máster de esta campaña puede hacer esto.');
    return campaign;
  }

  async update(campaignId: string, masterId: string, dto: UpdateCampaignDto) {
    await this.assertMaster(campaignId, masterId);
    const data: any = { ...dto };
    if (dto.password) {
      data.passwordHash = await bcrypt.hash(dto.password, 10);
      delete data.password;
    } else {
      delete data.password;
    }
    const campaign = await this.prisma.campaign.update({ where: { id: campaignId }, data });

    // Notificar a todos los clientes del lobby que la lista de campañas cambió
    this.eventEmitter.emit('lobby.campaignListUpdated', new CampaignListUpdatedEvent());

    return campaign;
  }

  async remove(campaignId: string, masterId: string) {
    await this.assertMaster(campaignId, masterId);

    // Eliminar todas las dependencias en cascada dentro de una transacción
    await this.prisma.$transaction(async (tx) => {
      // 1. Eliminar participantes de combates de la campaña
      const combats = await tx.combat.findMany({ where: { campaignId }, select: { id: true } });
      const combatIds = combats.map(c => c.id);
      if (combatIds.length > 0) {
        await tx.combatParticipant.deleteMany({ where: { combatId: { in: combatIds } } });
      }

      // 2. Eliminar combates de la campaña
      await tx.combat.deleteMany({ where: { campaignId } });

      // 3. Eliminar instancias de enemigos de la campaña
      await tx.enemyInstance.deleteMany({ where: { campaignId } });

      // 4. Eliminar instancias de NPCs de la campaña
      await tx.npcInstance.deleteMany({ where: { campaignId } });

      // 5. Eliminar misiones de la campaña
      await tx.quest.deleteMany({ where: { campaignId } });

      // 6. Eliminar eventos de la campaña
      await tx.gameEvent.deleteMany({ where: { campaignId } });

      // 7. Eliminar mensajes de chat de la campaña
      await tx.chatMessage.deleteMany({ where: { campaignId } });

      // 8. Eliminar miembros de la campaña
      await tx.campaignMember.deleteMany({ where: { campaignId } });

      // 9. Finalmente, eliminar la campaña
      await tx.campaign.delete({ where: { id: campaignId } });
    });

    // Notificar a todos los clientes del lobby que la lista de campañas cambió
    this.eventEmitter.emit('lobby.campaignListUpdated', new CampaignListUpdatedEvent());

    return { success: true, message: 'Campaña eliminada correctamente' };
  }

  async setOpen(campaignId: string, masterId: string, isOpen: boolean) {
    await this.assertMaster(campaignId, masterId);
    return this.prisma.campaign.update({ where: { id: campaignId }, data: { isOpen } });
  }

  /** El máster decide cuándo empieza la partida: LOBBY -> EXPLORATION */
  async startGame(campaignId: string, masterId: string) {
    await this.assertMaster(campaignId, masterId);
    return this.prisma.campaign.update({ where: { id: campaignId }, data: { status: 'EXPLORATION' } });
  }

  /** El máster añade un enemigo nuevo a la campaña desde el catálogo — reutilizable a lo largo de toda la campaña, no solo en el primer combate */
  async addEnemy(campaignId: string, masterId: string, dto: AddEnemyDto) {
    await this.assertMaster(campaignId, masterId);
    const template = this.content.findById('enemies', dto.enemyId);
    return this.prisma.enemyInstance.create({
      data: {
        campaignId,
        enemyId: dto.enemyId,
        displayName: dto.displayName ?? template.name,
        currentHp: template.hp,
        posX: dto.posX,
        posY: dto.posY,
      },
    });
  }

  async removeEnemy(campaignId: string, masterId: string, enemyInstanceId: string) {
    await this.assertMaster(campaignId, masterId);
    return this.prisma.enemyInstance.delete({ where: { id: enemyInstanceId } });
  }

  // ---------------------------------------------------------------------
  // NPC: personajes del máster. Con vida pueden entrar en combate del lado
  // del grupo; sin ella (null) solo existen en la historia.
  // ---------------------------------------------------------------------

  async createNpc(campaignId: string, masterId: string, dto: CreateNpcDto) {
    await this.assertMaster(campaignId, masterId);
    return this.prisma.npcInstance.create({ data: { ...dto, campaignId } });
  }

  async updateNpc(campaignId: string, masterId: string, npcId: string, dto: UpdateNpcDto) {
    await this.assertMaster(campaignId, masterId);
    const npc = await this.findNpc(campaignId, npcId);
    if (dto.currentHp !== undefined && dto.currentHp !== npc.currentHp && (await this.isNpcInCombat(npcId))) {
      throw new BadRequestException('Está en combate: cambia su vida desde el panel de combate.');
    }
    return this.prisma.npcInstance.update({ where: { id: npcId }, data: dto });
  }

  async removeNpc(campaignId: string, masterId: string, npcId: string) {
    await this.assertMaster(campaignId, masterId);
    await this.findNpc(campaignId, npcId);
    if (await this.isNpcInCombat(npcId)) {
      throw new BadRequestException('No se puede eliminar un NPC que está en combate.');
    }
    return this.prisma.npcInstance.delete({ where: { id: npcId } });
  }

  private async findNpc(campaignId: string, npcId: string) {
    const npc = await this.prisma.npcInstance.findFirst({ where: { id: npcId, campaignId } });
    if (!npc) throw new NotFoundException('NPC no encontrado en esta campaña.');
    return npc;
  }

  private async isNpcInCombat(npcId: string) {
    return (await this.prisma.combatParticipant.count({ where: { npcId, combat: { status: 'ACTIVE' } } })) > 0;
  }

  // ---------------------------------------------------------------------
  // Misiones: el máster crea objetivos con seguimiento (distinto de un
  // evento narrativo puntual — una misión persiste hasta que se marca
  // completada).
  // ---------------------------------------------------------------------

  async createQuest(campaignId: string, masterId: string, dto: { title: string; description: string; xpReward?: number; selectedPlayers?: string[] }) {
    await this.assertMaster(campaignId, masterId);
    return this.prisma.quest.create({
      data: {
        campaignId,
        title: dto.title,
        description: dto.description,
        xpReward: dto.xpReward ?? null,
        selectedPlayers: dto.selectedPlayers ?? [],
      }
    });
  }

  async setQuestCompleted(campaignId: string, masterId: string, questId: string, completed: boolean) {
    await this.assertMaster(campaignId, masterId);
    const quest = await this.prisma.quest.findUnique({ where: { id: questId } });
    if (!quest) throw new NotFoundException('Misión no encontrada.');

    // Si se marca como completada y tiene recompensa de XP, asignarla a los jugadores seleccionados
    if (completed && !quest.completed && quest.xpReward && quest.xpReward > 0) {
      const campaign = await this.prisma.campaign.findUnique({
        where: { id: campaignId },
        include: { members: { include: { character: true } } },
      });
      if (!campaign) throw new NotFoundException('Campaña no encontrada.');

      const targetCharacters = quest.selectedPlayers.length > 0
        ? campaign.members.filter(m => m.character && quest.selectedPlayers.includes(m.character.id)).map(m => m.character).filter(Boolean)
        : campaign.members.filter(m => m.character).map(m => m.character).filter(Boolean);

      // Asignar XP a cada personaje seleccionado
      for (const char of targetCharacters) {
        if (char) {
          await this.characters.dmAdjustXp(char.id, quest.xpReward);
        }
      }
    }

    return this.prisma.quest.update({ where: { id: questId }, data: { completed } });
  }

  async removeQuest(campaignId: string, masterId: string, questId: string) {
    await this.assertMaster(campaignId, masterId);
    return this.prisma.quest.delete({ where: { id: questId } });
  }

  /** "Ver campañas disponibles" en la pantalla de stand-by: solo públicas y abiertas */
  findPublic() {
    return this.prisma.campaign.findMany({
      where: { visibility: 'PUBLIC', isOpen: true, status: 'LOBBY' },
      include: { _count: { select: { members: true } }, master: { select: { displayName: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Campañas de un máster concreto, para su panel de gestión */
  findMasteredBy(masterId: string) {
    return this.prisma.campaign.findMany({
      where: { masterId },
      include: { _count: { select: { members: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findByCode(code: string) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { code },
      include: {
        members: {
          include: {
            character: { include: { inventory: true, learnedSkills: true } },
            user: { select: { displayName: true } },
          },
          where: { kicked: false },
        },
        enemies: { where: { isAlive: true } },
        npcs: { orderBy: { name: 'asc' } },
        events: { orderBy: { createdAt: 'desc' }, take: 20 },
        quests: true,
      },
    });
    if (!campaign) throw new NotFoundException(`No existe ninguna campaña con código "${code}".`);
    return campaign;
  }

  /**
   * Un jugador se une a la campaña con un código (+ contraseña si la tiene),
   * llevando un personaje YA elegido de antemano (dto.characterId es
   * obligatorio). Una vez fijado, el personaje queda bloqueado para esta
   * campaña: si el jugador vuelve a llamar a join (p. ej. tras recargar la
   * página), se ignora cualquier characterId distinto y se conserva el que
   * ya tenía — el mismo personaje puede, eso sí, unirse a OTRAS campañas.
   */
  async join(code: string, userId: string, dto: JoinCampaignDto) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { code },
      include: { members: { where: { kicked: false } } },
    });
    if (!campaign) throw new NotFoundException(`No existe ninguna campaña con código "${code}".`);
    if (campaign.masterId === userId) {
      throw new ForbiddenException('Eres el Máster de esta campaña: gestiónala desde /master, no puedes unirte como jugador.');
    }
    if (!campaign.isOpen) throw new ForbiddenException('Esta campaña no admite nuevos jugadores ahora mismo.');

    if (campaign.passwordHash) {
      const valid = dto.password && (await bcrypt.compare(dto.password, campaign.passwordHash));
      if (!valid) throw new UnauthorizedException('Contraseña de la campaña incorrecta.');
    }

    const existing = campaign.members.find((m) => m.userId === userId);
    if (!existing && campaign.maxPlayers && campaign.members.length >= campaign.maxPlayers) {
      throw new BadRequestException('La campaña ha alcanzado el número máximo de jugadores.');
    }

    const character = await this.prisma.character.findUnique({ where: { id: dto.characterId } });
    if (!character || character.ownerId !== userId) {
      throw new ForbiddenException('Ese personaje no te pertenece.');
    }

    const lockedCharacterId = existing?.characterId ?? dto.characterId;

    const member = await this.prisma.campaignMember.upsert({
      where: { campaignId_userId: { campaignId: campaign.id, userId } },
      update: { characterId: lockedCharacterId, kicked: false },
      create: { campaignId: campaign.id, userId, characterId: lockedCharacterId },
    });
    this.eventEmitter.emit('lobby.membersChanged', new CampaignMembersChangedEvent(campaign.id, code));
    return member;
  }

  async leave(campaignId: string, userId: string) {
    const { campaign, ...member } = await this.prisma.campaignMember.delete({
      where: { campaignId_userId: { campaignId, userId } },
      include: { campaign: { select: { code: true } } },
    });
    this.eventEmitter.emit('lobby.membersChanged', new CampaignMembersChangedEvent(campaignId, campaign.code));
    return member;
  }

  /** El máster expulsa a un jugador de la sala de espera / partida */
  async kick(campaignId: string, masterId: string, memberUserId: string) {
    await this.assertMaster(campaignId, masterId);
    return this.prisma.campaignMember.update({
      where: { campaignId_userId: { campaignId, userId: memberUserId } },
      data: { kicked: true },
    });
  }

  setReady(campaignId: string, userId: string, isReady: boolean) {
    return this.prisma.campaignMember.update({
      where: { campaignId_userId: { campaignId, userId } },
      data: { isReady },
    });
  }

  /** Corrección administrativa del máster (el jugador no puede cambiar su propio personaje una vez unido) */
  async masterReassignCharacter(campaignId: string, masterId: string, memberUserId: string, characterId: string) {
    await this.assertMaster(campaignId, masterId);
    return this.prisma.campaignMember.update({
      where: { campaignId_userId: { campaignId, userId: memberUserId } },
      data: { characterId },
    });
  }

  // ---------------------------------------------------------------------
  // Vistas de lectura
  // ---------------------------------------------------------------------

  /** Vista reducida para la Pantalla General: solo lo global, nada de datos privados de personaje */
  async findScreenView(code: string) {
    const campaign = await this.findByCode(code);
    const activeCombat = await this.prisma.combat.findFirst({
      where: { campaignId: campaign.id, status: 'ACTIVE' },
      include: { participants: { include: { character: true, enemy: true, npc: true } } },
    });

    // Obtener IDs de personajes y calcular maxHp en batch (evita N+1 queries)
    const characterIds = campaign.members
      .filter((m) => m.character)
      .map((m) => m.character!.id);

    const maxHpMap = await this.characters.getMaxHpBatch(characterIds);

    // En combate, la posición de cada uno vive en su participante
    const positionOf = (key: 'characterId' | 'enemyId', id: string) => {
      const participant = activeCombat?.participants.find((p) => p[key] === id);
      return { posX: participant?.posX ?? null, posY: participant?.posY ?? null };
    };

    const players = campaign.members
      .filter((m) => m.character)
      .map((m) => ({
        name: m.character!.name,
        level: m.character!.level,
        isAlive: m.character!.isAlive,
        ...positionOf('characterId', m.character!.id),
        currentHp: m.character!.currentHp,
        maxHp: maxHpMap.get(m.character!.id) ?? 0,
        isReady: m.isReady,
        displayName: m.user?.displayName ?? m.character!.name,
      }));

    return {
      name: campaign.name,
      status: campaign.status,
      location: campaign.location,
      currentTurn: campaign.currentTurn,
      mapWidth: campaign.mapWidth,
      mapHeight: campaign.mapHeight,
      mapShape: campaign.mapShape,
      players,
      enemiesAlive: campaign.enemies.map((e) => ({
        id: e.id,
        displayName: e.displayName,
        currentHp: e.currentHp,
        ...positionOf('enemyId', e.id),
      })),
      activeCombat: activeCombat
        ? {
            round: activeCombat.round,
            turnIndex: activeCombat.turnIndex,
            turnOrder: activeCombat.participants
              .sort((a, b) => b.initiative - a.initiative)
              .map((p) => p.character?.name ?? p.enemy?.displayName ?? p.npc?.name),
          }
        : null,
      recentEvents: campaign.events,
    };
  }

  updateStatus(campaignId: string, status: 'LOBBY' | 'EXPLORATION' | 'COMBAT' | 'PAUSED' | 'FINISHED') {
    return this.prisma.campaign.update({ where: { id: campaignId }, data: { status } });
  }
}
