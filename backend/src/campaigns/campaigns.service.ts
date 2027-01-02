import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type AbilityCheck, type Quest } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma.service';
import { styleError } from '../characters/customization.rules';
import { ContentService } from '../content/content.service';
import { CharactersService, XpGrant } from '../characters/characters.service';
import { AddEnemyDto, CreateCampaignDto, JoinCampaignDto, UpdateCampaignDto } from './dto/create-campaign.dto';
import { CreateNpcDto, UpdateNpcDto } from './dto/npc.dto';
import { CampaignMembersChangedEvent } from './events/campaign-members-changed.event';
import { MembershipEndedEvent } from './events/membership-ended.event';
import { CampaignListUpdatedEvent } from './events/campaign-list-updated.event';
import { CampaignDeletedEvent } from './events/campaign-deleted.event';
import { UpdateCampaignStatusDto } from './dto/campaign-status.dto';
import { AccessService } from '../access/access.service';
import { SplitPartyDto } from './dto/split-party.dto';
import { isSplit, receivedBy } from './scenes';
import { GameLockService } from '../realtime/game-lock.service';
import { RoomService } from '../realtime/room.service';
import { AwardDto } from './dto/award.dto';
import { RestType } from '../characters/rest.rules';
import { npcVitals } from './npc.rules';
import { ON_STAGE, nextEnemyName } from './enemy-names';
import { CreateQuestDto } from './dto/quest.dto';
import { Spoils, describeSpoils, isEmpty } from '../economy/loot.rules';
import { restoreDuelists } from '../combat/duel.util';
import { lockCharacters } from '../characters/inventory.util';
import { readProgress } from './adventure.rules';
import { readPosition } from '../world/world.service';
import { PlacesService } from './places.service';
import { TimeService } from './time.service';
import { withoutPassword } from './campaign.view';
import { BranchesService } from './branches.service';
import { isPlaying } from '../world/branches.rules';

function randomCode(): string {
  const words = ['DRAGON', 'FOREST', 'CRYPT', 'RIVER', 'PEAK', 'RUINS', 'TOWER', 'CAVE', 'MARSH'];
  const word = words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(Math.random() * 9000 + 1000);
  return `${word}-${num}`;
}

/** "50 de experiencia y 20 de oro" */
const rewardText = (xp: number, spoils: string) => [...(xp > 0 ? [`${xp} de experiencia`] : []), ...(spoils ? [spoils] : [])].join(spoils.includes(' y ') ? ', ' : ' y ');

@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly characters: CharactersService,
    private readonly eventEmitter: EventEmitter2,
    private readonly access: AccessService,
    private readonly rooms: RoomService,
    private readonly lock: GameLockService,
    private readonly places: PlacesService,
    private readonly branches: BranchesService,
    private readonly time: TimeService,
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

    const create = (branchId?: string) => this.prisma.campaign.create({
      data: {
        name: dto.name,
        description: dto.description,
        imageUrl: dto.imageUrl,
        maxPlayers: dto.maxPlayers ?? 6,
        visibility: dto.visibility ?? 'PUBLIC',
        sharedWorld: dto.sharedWorld ?? false,
        branchId,
        passwordHash,
        code,
        masterId,
      },
    });
    const campaign = await (dto.sharedWorld && dto.branchId ? this.lock.branches(async () => create(await this.branches.assertOpen(dto.branchId!))) : create());

    // Notificar a todos los clientes del lobby que la lista de campañas cambió
    this.eventEmitter.emit('lobby.campaignListUpdated', new CampaignListUpdatedEvent());

    return { campaign: withoutPassword(campaign), wasUpgraded, userDisplayName: user?.displayName };
  }

  private assertMaster(campaignId: string, userId: string) {
    return this.access.assertMaster({ id: campaignId }, userId);
  }

  /** Un cambio del máster en la partida: de uno en uno, y nunca en una campaña terminada */
  private async change<T>(campaignId: string, masterId: string, action: () => Promise<T>): Promise<T> {
    await this.assertMaster(campaignId, masterId);
    return this.lock.campaign(campaignId, async () => {
      await this.access.assertNotFinished(campaignId);
      return action();
    });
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
    // En la misma cola que unirse: nadie ocupa una plaza que se está quitando
    const changesWorld = dto.sharedWorld !== undefined || dto.branchId !== undefined;
    const campaign = await this.lock[changesWorld ? 'chronicle' : 'campaign'](campaignId, async () => {
      if (dto.maxPlayers !== undefined) await this.assertRoomFor(campaignId, dto.maxPlayers);
      if (changesWorld) Object.assign(data, await this.changeWorld(campaignId, dto));
      return this.prisma.campaign.update({ where: { id: campaignId }, data });
    });

    // Notificar a todos los clientes del lobby que la lista de campañas cambió
    this.eventEmitter.emit('lobby.campaignListUpdated', new CampaignListUpdatedEvent());
    if (dto.hideEnemyHp !== undefined) this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: campaign.code });

    return withoutPassword(campaign);
  }

  /** Con la crónica empezada ya no se cambia de mundo: sacaría a la luz, o borraría de él, lo que ya ha pasado */
  private async changeWorld(campaignId: string, { sharedWorld, branchId }: UpdateCampaignDto) {
    const { _count, status, ...before } = await this.prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { sharedWorld: true, branchId: true, status: true, _count: { select: { deeds: true, news: true } } } });
    if ((sharedWorld ?? before.sharedWorld) === before.sharedWorld && (branchId ?? before.branchId) === before.branchId) return {};
    if (_count.deeds + _count.news > 0) throw new BadRequestException('Esta campaña ya tiene algo en su crónica: no se puede cambiar de mundo ni de rama.');
    if ((await this.prisma.campaignPlace.count({ where: { campaignId, shared: true } })) > 0) throw new BadRequestException('Compartes lugares del mapa con el mundo público: deja de compartirlos antes de cambiar de mundo o de rama.');
    if (branchId) await this.branches.assertOpen(branchId);
    // Lo que ya había pasado en el mundo al que llega es su pasado
    return { playingSince: isPlaying(status) ? new Date() : null, awaySince: null };
  }

  private async assertRoomFor(campaignId: string, maxPlayers: number) {
    const playing = await this.prisma.campaignMember.count({ where: { campaignId, kicked: false } });
    if (playing > maxPlayers) {
      throw new BadRequestException(`Ya hay ${playing} jugadores en la campaña: el máximo no puede ser menor.`);
    }
  }

  async remove(campaignId: string, masterId: string) {
    const { code } = await this.assertMaster(campaignId, masterId);

    // Eliminar todas las dependencias en cascada dentro de una transacción
    const duelists = await this.lock.campaign(campaignId, () => this.prisma.$transaction(async (tx) => {
      // 1. Eliminar participantes de combates de la campaña
      const combats = await tx.combat.findMany({ where: { campaignId }, select: { id: true } });
      const combatIds = combats.map(c => c.id);
      // Un duelo que no es a muerte tampoco deja huella si se corta aquí
      const restored = await restoreDuelists(tx, { campaignId, status: 'ACTIVE' });
      // Al acabar un combate se van los estados; aquí no llega a acabar
      await tx.statusEffectInstance.deleteMany({
        where: { character: { combatants: { some: { combat: { campaignId, status: 'ACTIVE' } } } } },
      });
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

      // 9. Eliminar la crónica de un mundo privado y los lugares sin compartir. En el público, lo que hizo el grupo ya le ha pasado a los demás
      await tx.deed.deleteMany({ where: { campaignId, shared: false } });
      await tx.campaignPlace.deleteMany({ where: { campaignId, shared: false } });

      // 10. Finalmente, eliminar la campaña
      await tx.campaign.delete({ where: { id: campaignId } });
      return restored;
    }));
    for (const id of duelists) await this.characters.clampVitals(id);

    this.eventEmitter.emit('lobby.campaignDeleted', new CampaignDeletedEvent(code));
    // Notificar a todos los clientes del lobby que la lista de campañas cambió
    this.eventEmitter.emit('lobby.campaignListUpdated', new CampaignListUpdatedEvent());

    return { success: true, message: 'Campaña eliminada correctamente' };
  }

  async setOpen(campaignId: string, masterId: string, isOpen: boolean) {
    await this.assertMaster(campaignId, masterId);
    const campaign = await this.prisma.campaign.update({ where: { id: campaignId }, data: { isOpen } });
    this.eventEmitter.emit('lobby.campaignListUpdated', new CampaignListUpdatedEvent());
    return withoutPassword(campaign);
  }

  /** El máster decide cuándo empieza la partida: LOBBY -> EXPLORATION */
  async startGame(campaignId: string, masterId: string) {
    await this.assertMaster(campaignId, masterId);
    // Solo desde la sala de espera: repetirlo no debe sacar a nadie de un combate ni de una pausa
    await this.prisma.campaign.updateMany({ where: { id: campaignId, status: 'LOBBY' }, data: { status: 'EXPLORATION', playingSince: new Date() } });
    const campaign = await this.prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } });
    this.eventEmitter.emit('lobby.campaignListUpdated', new CampaignListUpdatedEvent());
    return withoutPassword(campaign);
  }

  /** El máster pausa, termina o reanuda la partida. Ni en la sala de espera ni en pleno combate. */
  async setStatus(campaignId: string, masterId: string, { status }: UpdateCampaignStatusDto) {
    const { code } = await this.assertMaster(campaignId, masterId);
    // Condicional en la propia escritura: un combate que empiece a la vez no se queda en pausa
    const { count } = await this.lock.campaign(campaignId, async () => {
      const changed = await this.prisma.campaign.updateMany({
        where: { id: campaignId, status: { notIn: ['LOBBY', 'COMBAT'] } },
        data: { status },
      });
      // En pausa, el mundo público sigue sin ellos
      if (changed.count > 0 && !isPlaying(status)) await this.prisma.campaign.updateMany({ where: { id: campaignId, playingSince: { not: null } }, data: { playingSince: null, awaySince: new Date() } });
      // Al reanudar, lo que hicieron otros durante la pausa ya es el pasado
      if (changed.count > 0 && isPlaying(status)) await this.prisma.campaign.updateMany({ where: { id: campaignId, playingSince: null }, data: { playingSince: new Date() } });
      return changed;
    });
    if (count === 0) throw new BadRequestException('Solo se puede pausar o terminar una partida empezada y sin un combate en curso.');
    this.eventEmitter.emit('lobby.membersChanged', new CampaignMembersChangedEvent(code));
    this.eventEmitter.emit('lobby.campaignListUpdated', new CampaignListUpdatedEvent());
    return { status };
  }

  /** "Goblin", "Goblin 2", "Goblin 3"...: con varios iguales hay que saber a cuál se ataca */
  private async nextEnemyName(campaignId: string, name: string): Promise<string> {
    const enemies = await this.prisma.enemyInstance.findMany({ where: { campaignId, ...ON_STAGE }, select: { displayName: true } });
    return nextEnemyName(enemies.map((e) => e.displayName ?? ''), name);
  }

  /** El máster añade un enemigo nuevo a la campaña desde el catálogo — reutilizable a lo largo de toda la campaña, no solo en el primer combate */
  async addEnemy(campaignId: string, masterId: string, dto: AddEnemyDto) {
    const template = this.content.findById('enemies', dto.enemyId);
    return this.change(campaignId, masterId, async () =>
      this.prisma.enemyInstance.create({
        data: {
          campaignId,
          enemyId: dto.enemyId,
          displayName: dto.displayName ?? (await this.nextEnemyName(campaignId, template.name)),
          currentHp: template.hp,
          posX: dto.posX,
          posY: dto.posY,
        },
      }),
    );
  }

  private async assertIdleEnemy(campaignId: string, enemyInstanceId: string, message: string) {
    const enemy = await this.prisma.enemyInstance.findUnique({ where: { id: enemyInstanceId } });
    if (enemy?.campaignId !== campaignId) throw new NotFoundException('Enemigo no encontrado en esta campaña.');
    const fighting = await this.prisma.combatParticipant.count({ where: { enemyId: enemyInstanceId, combat: { status: 'ACTIVE' } } });
    if (fighting > 0) throw new BadRequestException(message);
  }

  async renameEnemy(campaignId: string, masterId: string, enemyInstanceId: string, displayName: string) {
    return this.change(campaignId, masterId, async () => {
      await this.assertIdleEnemy(campaignId, enemyInstanceId, 'No se puede cambiar el nombre de un enemigo que está en combate.');
      return this.prisma.enemyInstance.update({ where: { id: enemyInstanceId }, data: { displayName } });
    });
  }

  async removeEnemy(campaignId: string, masterId: string, enemyInstanceId: string) {
    return this.change(campaignId, masterId, async () => {
      await this.assertIdleEnemy(campaignId, enemyInstanceId, 'No se puede quitar un enemigo que está en combate.');
      return this.prisma.enemyInstance.delete({ where: { id: enemyInstanceId } });
    });
  }

  async removeAllEnemies(campaignId: string, masterId: string) {
    return this.change(campaignId, masterId, async () => {
      const { count } = await this.prisma.enemyInstance.deleteMany({
        where: { campaignId, combatants: { none: { combat: { status: 'ACTIVE' } } } },
      });
      return { message: count === 1 ? 'Quitado 1 enemigo.' : `Quitados ${count} enemigos.` };
    });
  }

  // ---------------------------------------------------------------------
  // Descansos
  // ---------------------------------------------------------------------

  /** Descansa todo el grupo, esté conectado o no. Quien pelea en otra campaña se queda como está. El largo deja pasar los días */
  async rest(campaignId: string, masterId: string, type: RestType, days = 1) {
    const { code } = await this.assertMaster(campaignId, masterId);
    const party = await this.time.party(campaignId);
    if (party.length === 0) throw new BadRequestException('Todavía no hay personajes en la campaña.');

    return this.lock.characters(party.map((c) => c.id), async () => {
      await this.access.assertNotFinished(campaignId);
      if ((await this.prisma.combat.count({ where: { campaignId, status: 'ACTIVE' } })) > 0) throw new BadRequestException('No se puede descansar en mitad de un combate.');
      const { rested, busy } = await this.time.rest(campaignId, party, type);
      const skipped = busy.length > 0 ? ` ${busy.map((c) => c.name).join(', ')}: en un combate de otra campaña, no descansa.` : '';
      if (rested === 0) throw new BadRequestException(`Nadie puede descansar ahora.${skipped}`);
      const text = type === 'long'
        ? `${days > 1 ? `Pasan ${days} días y el grupo descansa` : 'El grupo hace un descanso largo'}: recupera toda la vida y el recurso, y los caídos se levantan.`
        : 'El grupo hace un descanso corto: quien está en pie recupera la mitad de la vida, y todos, la mitad del recurso.';
      const [event] = await this.prisma.$transaction([
        this.prisma.gameEvent.create({ data: { campaignId, type: 'NARRATION', text: text + skipped, automatic: true } }),
        ...(type === 'long' ? this.time.pass(campaignId, days) : []),
      ]);
      this.eventEmitter.emit('narrative.raised', { campaignCode: code, event });
      this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: code });
      return { message: text + skipped };
    }, campaignId);
  }

  /** Experiencia, oro y objetos para cada uno de los que están, sin pasar por una misión */
  async award(campaignId: string, masterId: string, dto: AwardDto) {
    const { xp, gold, items } = { xp: dto.xp ?? 0, gold: dto.gold ?? 0, items: dto.items ?? [] };
    const { code } = await this.assertMaster(campaignId, masterId);
    if (xp === 0 && gold === 0 && items.length === 0) throw new BadRequestException('Escribe cuánta experiencia o cuánto oro das.');
    const playing = await this.prisma.campaignMember.findMany({ where: { campaignId, kicked: false, characterId: { not: null } }, select: { characterId: true } });
    if (playing.length === 0) throw new BadRequestException('Todavía no hay personajes en la campaña.');

    return this.lock.characters(playing.map((m) => m.characterId!), async () => {
      await this.access.assertNotFinished(campaignId);
      const { present, absent } = await this.presentMembers(campaignId, code);
      if (present.length === 0) throw new BadRequestException('Ahora mismo no hay ningún jugador conectado.');
      const spoils: Spoils = { gold, items: items.map(({ itemId, quantity }) => ({ itemId, quantity })) };
      const grants = await this.prisma.$transaction((tx) => this.giveToEach(tx, present, spoils, xp));
      for (const grant of grants) await this.characters.announceXp(grant);

      const text = `${rewardText(xp, describeSpoils(spoils, (id) => this.content.findById('items', id).name))} para ${new Intl.ListFormat('es').format(present.map((m) => m.character!.name))}${present.length > 1 ? ' (cada uno)' : ''}.`;
      const event = await this.prisma.gameEvent.create({ data: { campaignId, type: 'NARRATION', text, automatic: true } });
      this.eventEmitter.emit('narrative.raised', { campaignCode: code, event });
      this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: code });
      return { message: absent.length > 0 ? `${text} Sin conexión, no lo reciben: ${absent.join(', ')}.` : text };
    }, campaignId);
  }

  async saveAdventure(campaignId: string, masterId: string, raw: unknown) {
    const progress = raw === null ? null : readProgress(raw, this.content.findAll('adventures'));
    if (raw !== null && !progress) throw new BadRequestException('Esa aventura no existe.');
    return this.change(campaignId, masterId, async () => {
      await this.prisma.campaign.update({ where: { id: campaignId }, data: { adventure: progress ? (progress as unknown as Prisma.InputJsonValue) : Prisma.DbNull } });
      return { adventure: progress };
    });
  }

  /** Quién recibe lo que da el máster: solo quien está. `characterIds` vacío es todo el grupo */
  private async presentMembers(campaignId: string, code: string, characterIds: string[] = []) {
    const members = await this.prisma.campaignMember.findMany({
      where: { campaignId, kicked: false, characterId: characterIds.length > 0 ? { in: characterIds } : { not: null } },
      include: { character: { select: { id: true, name: true } } },
    });
    const present = members.filter((m) => this.rooms.isPresent(code, m.userId));
    return { present, absent: members.filter((m) => !present.includes(m)).map((m) => m.character!.name) };
  }

  /** Quien abre la transacción llama después a `announceXp` con lo que devuelve */
  private async giveToEach(tx: Prisma.TransactionClient, members: { characterId: string | null }[], spoils: Spoils, xp: number) {
    await lockCharacters(tx, ...members.map((m) => m.characterId!));
    const given: XpGrant[] = [];
    for (const { characterId } of members) {
      await this.characters.grantSpoils(tx, characterId!, spoils);
      if (xp > 0) given.push(await this.characters.grantXp(tx, characterId!, xp));
    }
    return given;
  }

  /** Dos escenas a la vez: `userIds` va a la otra. Sin nadie, el grupo se reúne */
  async splitParty(campaignId: string, masterId: string, { userIds, scene }: SplitPartyDto) {
    return this.change(campaignId, masterId, async () => {
      const members = await this.prisma.campaignMember.findMany({
        where: { campaignId, kicked: false },
        select: {
          userId: true, scene: true, campaign: { select: { code: true } },
          character: { select: { name: true, combatants: { where: { combat: { campaignId, status: 'ACTIVE' } }, select: { id: true }, take: 1 } } },
        },
      });
      const leaving = members.filter((m) => userIds.includes(m.userId));
      if (leaving.length !== new Set(userIds).size) throw new BadRequestException('Alguno de esos jugadores ya no está en la campaña.');
      if (leaving.length > 0 && leaving.length === members.length) throw new BadRequestException('Deja al menos a un jugador en la escena principal.');
      if (leaving.length === 0 && !isSplit(members)) throw new BadRequestException('El grupo ya está junto.');
      // Pelearían en el mismo mapa sin poder hablarse
      const fighter = leaving.find((m) => m.character && m.character.combatants.length > 0);
      if (fighter) throw new BadRequestException(`${fighter.character!.name} está en el combate: solo puede irse a otro sitio quien no lucha, o cuando acabe.`);

      const text = leaving.length === 0
        ? 'El grupo vuelve a estar junto.'
        : `El grupo se separa. En «${scene}»: ${leaving.map((m) => m.character?.name ?? 'un jugador').join(', ')}.`;
      const [, , event] = await this.prisma.$transaction([
        this.prisma.campaignMember.updateMany({ where: { campaignId }, data: { scene: null } }),
        this.prisma.campaignMember.updateMany({ where: { campaignId, userId: { in: userIds } }, data: { scene } }),
        this.prisma.gameEvent.create({ data: { campaignId, type: 'NARRATION', text, automatic: true } }),
        // Quien se va sale de la tienda que hubiera abierta. El máster puede cambiarla de escena
        this.prisma.campaign.update({ where: { id: campaignId }, data: { shopAudience: leaving.length > 0 ? 'main' : null } }),
      ]);
      const campaignCode = members[0].campaign.code;
      this.eventEmitter.emit('narrative.raised', { campaignCode, event });
      this.eventEmitter.emit('lobby.campaignChanged', { campaignCode });
      return { message: text };
    });
  }

  // ---------------------------------------------------------------------
  // NPC: personajes del máster. Con vida pueden entrar en combate del lado
  // del grupo; sin ella (null) solo existen en la historia.
  // ---------------------------------------------------------------------

  async createNpc(campaignId: string, masterId: string, dto: CreateNpcDto) {
    this.assertPortrait(dto.portraitId);
    this.assertVoice(dto.voiceId);
    return this.change(campaignId, masterId, () => this.prisma.npcInstance.create({ data: { ...dto, ...npcVitals(dto), campaignId } }));
  }

  async updateNpc(campaignId: string, masterId: string, npcId: string, dto: UpdateNpcDto) {
    this.assertPortrait(dto.portraitId);
    this.assertVoice(dto.voiceId);
    return this.change(campaignId, masterId, async () => {
      const npc = await this.findNpc(campaignId, npcId);
      const vitals = npcVitals(dto, npc);
      if ((vitals.currentHp !== npc.currentHp || vitals.maxHp !== npc.maxHp) && (await this.isNpcInCombat(npcId))) {
        throw new BadRequestException('Está en combate: cambia su vida desde el panel de combate.');
      }
      return this.prisma.npcInstance.update({ where: { id: npcId }, data: { ...dto, ...vitals } });
    });
  }

  async removeNpc(campaignId: string, masterId: string, npcId: string) {
    return this.change(campaignId, masterId, async () => {
      await this.findNpc(campaignId, npcId);
      if (await this.isNpcInCombat(npcId)) {
        throw new BadRequestException('No se puede eliminar un NPC que está en combate.');
      }
      return this.prisma.npcInstance.delete({ where: { id: npcId } });
    });
  }

  private assertPortrait(id?: string | null) {
    const error = id ? styleError('portrait', this.content.findAll('customization').find((o) => o.id === id), 1) : null;
    if (error) throw new BadRequestException(error);
  }

  private assertVoice(id?: string | null) {
    if (id && !this.content.findAll('voices').some((v) => v.id === id)) throw new BadRequestException('Esa voz no existe.');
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

  async createQuest(campaignId: string, masterId: string, dto: CreateQuestDto) {
    return this.change(campaignId, masterId, () => this.prisma.quest.create({
      data: {
        campaignId,
        title: dto.title,
        description: dto.description,
        xpReward: dto.xpReward || null,
        goldReward: dto.goldReward || null,
        ...(dto.itemRewards?.length ? { itemRewards: dto.itemRewards.map(({ itemId, quantity }) => ({ itemId, quantity })) } : {}),
        selectedPlayers: dto.selectedPlayers ?? [],
      },
    }));
  }

  /** Marca una misión como completada o la reabre. La recompensa se entrega una sola vez, aunque se reabra y se vuelva a completar. */
  async setQuestCompleted(campaignId: string, masterId: string, questId: string, completed: boolean) {
    await this.assertMaster(campaignId, masterId);
    const { code } = await this.access.findCampaign({ id: campaignId });
    const playing = await this.prisma.campaignMember.findMany({ where: { campaignId, characterId: { not: null } }, select: { characterId: true } });
    return this.lock.characters(playing.map((m) => m.characterId!), async () => {
      await this.access.assertNotFinished(campaignId);
      const quest = await this.prisma.quest.findFirst({ where: { id: questId, campaignId } });
      if (!quest) throw new NotFoundException('Misión no encontrada: puede que se acabe de borrar.');
      const reward = completed ? await this.grantQuestReward(campaignId, code, quest) : null;
      return { ...(await this.prisma.quest.update({ where: { id: questId }, data: { completed } })), reward };
    }, campaignId);
  }

  /** La reciben solo quienes están conectados. Devuelve el reparto, para contárselo al máster; null si no hay nada que dar o ya se entregó */
  private async grantQuestReward(campaignId: string, code: string, quest: Quest) {
    const xp = quest.xpReward ?? 0;
    const spoils: Spoils = { gold: quest.goldReward ?? 0, items: (quest.itemRewards as unknown as Spoils['items']) ?? [] };
    if (quest.rewardGranted || (xp === 0 && isEmpty(spoils))) return null;
    const what = describeSpoils(spoils, (id) => this.content.findById('items', id).name);
    const text = rewardText(xp, what);

    const { present, absent } = await this.presentMembers(campaignId, code, quest.selectedPlayers);
    const names = present.map((m) => m.character!.name);
    // Sin nadie delante no se da por entregada: al reabrirla y completarla con ellos, la recibirán
    if (present.length === 0) return { text, rewarded: [], absent };

    // Condicional en la propia escritura: dos clics seguidos no pagan dos veces
    const grants = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.quest.updateMany({ where: { id: quest.id, rewardGranted: false }, data: { rewardGranted: true } });
      if (count === 0) return null;
      return this.giveToEach(tx, present, spoils, xp);
    });
    if (!grants) return null;
    for (const grant of grants) await this.characters.announceXp(grant);
    if (what) {
      const event = await this.prisma.gameEvent.create({
        data: { campaignId, type: 'NARRATION', text: `Misión completada: «${quest.title}». ${new Intl.ListFormat('es').format(names)}: ${text}${present.length > 1 ? ' (cada uno)' : ''}.`, automatic: true },
      });
      this.eventEmitter.emit('narrative.raised', { campaignCode: code, event });
      this.eventEmitter.emit('lobby.campaignChanged', { campaignCode: code });
    }
    return { text, rewarded: names, absent };
  }

  async removeQuest(campaignId: string, masterId: string, questId: string) {
    return this.change(campaignId, masterId, async () => {
      const quest = await this.prisma.quest.findUnique({ where: { id: questId } });
      if (quest?.campaignId !== campaignId) throw new NotFoundException('Misión no encontrada.');
      return this.prisma.quest.delete({ where: { id: questId } });
    });
  }

  /** "Ver campañas disponibles" en la pantalla de stand-by: solo públicas y abiertas */
  async findPublic() {
    const campaigns = await this.prisma.campaign.findMany({
      where: { visibility: 'PUBLIC', isOpen: true, status: 'LOBBY' },
      include: { _count: { select: { members: { where: { kicked: false } } } }, master: { select: { displayName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return campaigns.map(withoutPassword);
  }

  /** Campañas de un máster concreto, para su panel de gestión */
  async findMasteredBy(masterId: string) {
    const campaigns = await this.prisma.campaign.findMany({
      where: { masterId },
      include: { _count: { select: { members: { where: { kicked: false } } } } },
      orderBy: { createdAt: 'desc' },
    });
    return campaigns.map(withoutPassword);
  }

  /** Campañas en las que juega un usuario, para que pueda volver a ellas desde el lobby */
  async findPlayedBy(userId: string) {
    const memberships = await this.prisma.campaignMember.findMany({
      where: { userId, kicked: false },
      include: {
        character: { select: { name: true, level: true } },
        campaign: { include: { master: { select: { displayName: true } } } },
      },
      orderBy: { joinedAt: 'desc' },
    });
    return memberships.map(({ campaign, character }) => ({ ...withoutPassword(campaign), character }));
  }

  /** `viewer`: a quién se le enseña. Sin él, solo lo narrado a todos; el máster lo ve todo */
  async findByCode(code: string, viewer?: string) {
    const master = viewer && (await this.prisma.campaign.count({ where: { code, masterId: viewer } })) > 0;
    const campaign = await this.prisma.campaign.findUnique({
      where: { code },
      include: {
        members: {
          include: {
            character: { include: { inventory: true, learnedSkills: true, statusEffects: { select: { statusId: true } } } },
            user: { select: { displayName: true } },
          },
          where: { kicked: false },
          orderBy: { joinedAt: 'asc' },
        },
        enemies: { where: { isAlive: true } },
        npcs: { orderBy: { name: 'asc' } },
        events: { where: master ? {} : receivedBy(viewer ?? null), orderBy: { createdAt: 'desc' }, take: 20 },
        quests: true,
        marks: { select: { id: true, characterId: true, text: true }, orderBy: { createdAt: 'asc' } },
        _count: { select: { deeds: true, news: true } },
      },
    });
    if (!campaign) throw new NotFoundException(`No existe ninguna campaña con código "${code}".`);
    // Los compañeros ven la vida de cada uno sobre su máximo
    const members = campaign.members.map((m) => {
      if (!m.character) return { ...m, character: null };
      const { hp, mp } = this.characters.maxVitals(m.character);
      return { ...m, character: { ...m.character, maxHp: hp, maxMp: mp, modifiers: this.characters.modifiers(m.character) } };
    });
    const { _count, ...rest } = withoutPassword(campaign);
    const { world, key: placesKey } = await this.places.seenBy(campaign);
    const at = readPosition(campaign);
    // Con cuánto hay en la crónica, la pantalla sabe si enseñarla y cuándo volver a pedirla (ChronicleService)
    return { ...rest, date: this.time.date(campaign.days), position: at && world.describe(at), placesKey, chronicleSize: _count.deeds + _count.news, members };
  }

  /**
   * Lo que ve un usuario al abrir una sala. Quien todavía no participa recibe
   * solo la portada (para poder unirse): sin miembros, enemigos ni misiones.
   */
  async findForUser(code: string, userId: string) {
    const campaign = await this.findByCode(code, userId);
    if (campaign.masterId === userId) {
      const { adventure, journey, defeat } = await this.prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id }, select: { adventure: true, journey: true, defeat: true } });
      const kickedMembers = await this.prisma.campaignMember.findMany({
        where: { campaignId: campaign.id, kicked: true },
        select: { userId: true, user: { select: { displayName: true } } },
      });
      return { ...campaign, kickedMembers, adventure, journey, defeat };
    }
    // Los enemigos ya colocados son una sorpresa, y la descripción de un NPC, notas del máster
    if (campaign.members.some((m) => m.userId === userId)) return { ...campaign, enemies: [], npcs: campaign.npcs.map((npc) => ({ ...npc, description: null })) };
    const wasKicked = (await this.prisma.campaignMember.count({ where: { campaignId: campaign.id, userId, kicked: true } })) > 0;
    return { ...campaign, wasKicked, location: null, position: null, members: [], enemies: [], npcs: [], events: [], quests: [], marks: [] };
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
    const campaign = await this.prisma.campaign.findUnique({ where: { code }, select: { id: true } });
    if (!campaign) throw new NotFoundException(`No existe ninguna campaña con código "${code}".`);
    // De uno en uno: dos a la vez podrían ocupar la misma última plaza
    return this.lock.campaign(campaign.id, () => this.joinNow(code, userId, dto));
  }

  private async joinNow(code: string, userId: string, dto: JoinCampaignDto) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { code },
      include: { members: true },
    });
    if (!campaign) throw new NotFoundException(`No existe ninguna campaña con código "${code}".`);
    if (campaign.masterId === userId) {
      throw new ForbiddenException('Eres el Máster de esta campaña: gestiónala desde /master, no puedes unirte como jugador.');
    }

    // Quien ya está dentro vuelve a entrar siempre, con el personaje que eligió
    const existing = campaign.members.find((m) => m.userId === userId);
    if (existing?.kicked) throw new ForbiddenException('El máster te ha expulsado de esta campaña. Solo él puede readmitirte.');
    if (existing?.characterId) {
      this.rooms.admitUser(campaign.code, userId);
      return existing;
    }

    if (campaign.status === 'FINISHED') throw new ForbiddenException('Esta campaña ya ha terminado.');
    if (!campaign.isOpen) throw new ForbiddenException('Esta campaña no admite nuevos jugadores ahora mismo.');

    if (campaign.passwordHash) {
      const valid = dto.password && (await bcrypt.compare(dto.password, campaign.passwordHash));
      if (!valid) throw new ForbiddenException('Contraseña de la campaña incorrecta.');
    }

    const playing = campaign.members.filter((m) => !m.kicked).length;
    if (!existing && campaign.maxPlayers && playing >= campaign.maxPlayers) {
      throw new BadRequestException('La campaña ha alcanzado el número máximo de jugadores.');
    }

    const character = await this.prisma.character.findUnique({ where: { id: dto.characterId } });
    if (!character || character.ownerId !== userId) {
      throw new ForbiddenException('Ese personaje no te pertenece.');
    }

    const member = await this.prisma.campaignMember.upsert({
      where: { campaignId_userId: { campaignId: campaign.id, userId } },
      update: { characterId: dto.characterId },
      create: { campaignId: campaign.id, userId, characterId: dto.characterId },
    });
    this.rooms.admitUser(campaign.code, userId);
    this.eventEmitter.emit('lobby.membersChanged', new CampaignMembersChangedEvent(campaign.code));
    return member;
  }

  async leave(campaignId: string, userId: string) {
    const { masterId } = await this.access.assertMember({ id: campaignId }, userId);
    if (masterId === userId) throw new BadRequestException('Eres el Máster: para dejar esta campaña, elimínala.');
    const { campaign, ...member } = await this.lock.campaign(campaignId, async () => {
      await this.assertMemberNotInCombat(campaignId, userId, 'No puedes abandonar la campaña en mitad de un combate.');
      return this.prisma.campaignMember.delete({
        where: { campaignId_userId: { campaignId, userId } },
        include: { campaign: { select: { code: true } } },
      });
    });
    this.eventEmitter.emit('lobby.membershipEnded', new MembershipEndedEvent(campaign.code, userId));
    this.eventEmitter.emit('lobby.memberLeft', { campaignCode: campaign.code });
    return member;
  }

  /** El máster expulsa a un jugador de la sala de espera / partida */
  async kick(campaignId: string, masterId: string, memberUserId: string) {
    await this.assertMaster(campaignId, masterId);
    const member = await this.lock.campaign(campaignId, async () => {
      await this.assertMemberNotInCombat(campaignId, memberUserId, 'Está en combate: finalízalo antes de expulsarlo.');
      return this.prisma.campaignMember.update({
        where: { campaignId_userId: { campaignId, userId: memberUserId } },
        data: { kicked: true, isReady: false },
        include: { campaign: { select: { code: true } } },
      });
    });
    this.eventEmitter.emit('lobby.memberLeft', { campaignCode: member.campaign.code });
    return member;
  }

  /** Levanta una expulsión: el jugador podrá volver a unirse, como cualquiera */
  async readmit(campaignId: string, masterId: string, memberUserId: string) {
    await this.assertMaster(campaignId, masterId);
    await this.prisma.campaignMember.deleteMany({ where: { campaignId, userId: memberUserId, kicked: true } });
    return { success: true };
  }

  private async assertMemberNotInCombat(campaignId: string, userId: string, message: string) {
    const member = await this.prisma.campaignMember.findUnique({ where: { campaignId_userId: { campaignId, userId } } });
    if (!member) throw new NotFoundException('Ese jugador no está en la campaña.');
    if (member.characterId) await this.access.assertNotInCombat(member.characterId, message, campaignId);
  }

  async setReady(campaignId: string, userId: string, isReady: boolean) {
    if (typeof isReady !== 'boolean') throw new BadRequestException('Di si estás listo o no.');
    return this.prisma.campaignMember.update({
      where: { campaignId_userId: { campaignId, userId } },
      data: { isReady },
    });
  }

  /** Corrección administrativa del máster (el jugador no puede cambiar su propio personaje una vez unido) */
  async masterReassignCharacter(campaignId: string, masterId: string, memberUserId: string, characterId: string) {
    const { code } = await this.assertMaster(campaignId, masterId);
    await this.access.assertCharacterOwner(characterId, memberUserId);
    const where = { campaignId_userId: { campaignId, userId: memberUserId } };
    const { member, checks } = await this.change(campaignId, masterId, async () => {
      await this.assertMemberNotInCombat(campaignId, memberUserId, 'Está en combate: finalízalo antes de cambiar su personaje.');
      const before = await this.prisma.campaignMember.findUnique({ where, select: { characterId: true } });
      return this.prisma.$transaction(async (tx) => {
        const member = await tx.campaignMember.update({ where, data: { characterId } });
        const checks = before?.characterId ? await this.inheritPending(tx, campaignId, before.characterId, characterId) : [];
        return { member, checks };
      });
    });
    if (checks.length > 0) this.eventEmitter.emit('checks.changed', { campaignCode: code, masterId, checks });
    this.eventEmitter.emit('lobby.membersChanged', new CampaignMembersChangedEvent(code));
    return member;
  }

  /**
   * Lo pedido al personaje anterior era para el jugador: sin esto, su tirada se quedaría abierta sin que
   * nadie pudiera hacerla y su misión no pagaría a nadie. Devuelve las tiradas que cambian.
   */
  private async inheritPending(tx: Prisma.TransactionClient, campaignId: string, from: string, to: string) {
    if (from === to) return [];
    const swap = (ids: string[]) => [...new Set(ids.map((id) => (id === from ? to : id)))];
    const quests = await tx.quest.findMany({ where: { campaignId, rewardGranted: false, selectedPlayers: { has: from } } });
    for (const { id, selectedPlayers } of quests) await tx.quest.update({ where: { id }, data: { selectedPlayers: swap(selectedPlayers) } });

    const waiting = await tx.abilityCheck.findMany({
      where: { campaignId, isOpen: true, characterIds: { has: from }, rolls: { none: { characterId: from } } },
    });
    const checks: AbilityCheck[] = [];
    for (const { id, characterIds, edges } of waiting) {
      const { [from]: given, ...others } = (edges ?? {}) as Record<string, string>; // lo que marcó el máster era para el jugador
      checks.push(await tx.abilityCheck.update({
        where: { id },
        data: { characterIds: swap(characterIds), edges: given ? { ...others, [to]: given } : others },
        include: { rolls: { orderBy: { createdAt: 'asc' } } },
      }));
    }
    return checks;
  }

  /** Los personajes de un jugador de la campaña, para que el máster elija por cuál cambiarle el suyo */
  async memberCharacters(campaignId: string, masterId: string, memberUserId: string) {
    await this.assertMaster(campaignId, masterId);
    if (!(await this.access.findPlayer(campaignId, memberUserId))) throw new NotFoundException('Ese jugador no está en la campaña.');
    return this.prisma.character.findMany({
      where: { ownerId: memberUserId },
      select: { id: true, name: true, level: true, classId: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ---------------------------------------------------------------------
  // Vistas de lectura
  // ---------------------------------------------------------------------

  /** Quién puede abrir la Pantalla General: cualquiera con el código, o solo los participantes si hay contraseña */
  async assertCanWatch(code: string, userId?: string) {
    const { hasPassword, masterId, members } = await this.findByCode(code);
    const participates = !!userId && (masterId === userId || members.some((m) => m.userId === userId));
    if (hasPassword && !participates) {
      throw new ForbiddenException('Esta campaña tiene contraseña: entra con tu cuenta y únete a ella para ver la pantalla.');
    }
  }

  /** Vista reducida para la Pantalla General: solo lo global, nada de datos privados de personaje */
  async findScreenView(code: string) {
    const campaign = await this.findByCode(code);
    const activeCombat = await this.prisma.combat.findFirst({
      where: { campaignId: campaign.id, status: 'ACTIVE' },
      include: { participants: { include: { character: true, enemy: true, npc: true } } },
    });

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
        maxHp: m.character!.maxHp,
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
}
