import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CampaignsService } from './campaigns.service';
import { CreateCampaignDto, JoinCampaignDto, UpdateCampaignDto, AddEnemyDto } from './dto/create-campaign.dto';
import { CreateQuestDto, CompleteQuestDto } from './dto/quest.dto';
import { CreateNpcDto, UpdateNpcDto } from './dto/npc.dto';
import { UpdateCampaignStatusDto } from './dto/campaign-status.dto';
import { RenameEnemyDto } from './dto/encounter.dto';
import { SplitPartyDto } from './dto/split-party.dto';
import { SaveAdventureDto } from './dto/adventure.dto';
import { AwardDto } from './dto/award.dto';
import { RestDto } from './dto/rest.dto';
import { DmGuard } from '../auth/dm.guard';
import { OptionalJwtGuard } from '../auth/optional-jwt.guard';
import { AuthService } from '../auth/auth.service';
import { RoomService } from '../realtime/room.service';

@Controller('campaigns')
export class CampaignsController {
  constructor(
    private readonly campaigns: CampaignsService,
    private readonly auth: AuthService,
    private readonly rooms: RoomService,
  ) {}

  // --- Panel del Máster: CRUD de campañas ---------------------------------

  // Note: Create campaign doesn't need DmGuard - users auto-upgrade to MASTER on first creation
  @UseGuards(AuthGuard('jwt'))
  @Post()
  async create(@Req() req, @Body() dto: CreateCampaignDto) {
    const result = await this.campaigns.create(req.user.sub, dto);

    // Si el usuario fue promocionado de PLAYER a MASTER, generar nuevo token
    if (result.wasUpgraded && result.userDisplayName) {
      const newToken = this.auth.generateToken(req.user.sub, 'MASTER', result.userDisplayName);
      return {
        ...result.campaign,
        newToken, // El frontend debe actualizar localStorage con este token
        roleUpgraded: true
      };
    }

    return result.campaign;
  }

  // Note: Allow PLAYER users to fetch their campaigns (will be empty until they create one)
  @UseGuards(AuthGuard('jwt'))
  @Get('mastered')
  findMastered(@Req() req) {
    return this.campaigns.findMasteredBy(req.user.sub);
  }

  // Campañas en las que juega el usuario
  @UseGuards(AuthGuard('jwt'))
  @Get('playing')
  findPlaying(@Req() req) {
    return this.campaigns.findPlayedBy(req.user.sub);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Patch(':id')
  update(@Req() req, @Param('id') id: string, @Body() dto: UpdateCampaignDto) {
    return this.campaigns.update(id, req.user.sub, dto);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Delete(':id')
  remove(@Req() req, @Param('id') id: string) {
    return this.campaigns.remove(id, req.user.sub);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/open')
  open(@Req() req, @Param('id') id: string) {
    return this.campaigns.setOpen(id, req.user.sub, true);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/close')
  close(@Req() req, @Param('id') id: string) {
    return this.campaigns.setOpen(id, req.user.sub, false);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/start')
  start(@Req() req, @Param('id') id: string) {
    return this.campaigns.startGame(id, req.user.sub);
  }

  // Pausar, terminar o reanudar la partida
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Patch(':id/status')
  setStatus(@Req() req, @Param('id') id: string, @Body() dto: UpdateCampaignStatusDto) {
    return this.campaigns.setStatus(id, req.user.sub, dto);
  }

  // Todo el grupo recupera vida y recurso
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/rest')
  rest(@Req() req, @Param('id') id: string, @Body() dto: RestDto) {
    return this.campaigns.rest(id, req.user.sub, dto.type, dto.days);
  }

  // Experiencia y oro para cada jugador conectado
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/award')
  award(@Req() req, @Param('id') id: string, @Body() dto: AwardDto) {
    return this.campaigns.award(id, req.user.sub, dto);
  }

  // Por qué escena va el máster en la aventura preparada, y qué ha pasado en cada una
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Put(':id/adventure')
  saveAdventure(@Req() req, @Param('id') id: string, @Body() dto: SaveAdventureDto) {
    return this.campaigns.saveAdventure(id, req.user.sub, dto.progress ?? null);
  }

  // Separar al grupo en dos escenas, o volver a reunirlo
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/scenes')
  splitParty(@Req() req, @Param('id') id: string, @Body() dto: SplitPartyDto) {
    return this.campaigns.splitParty(id, req.user.sub, dto);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/readmit/:userId')
  readmit(@Req() req, @Param('id') id: string, @Param('userId') userId: string) {
    return this.campaigns.readmit(id, req.user.sub, userId);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/kick/:userId')
  async kick(@Req() req, @Param('id') id: string, @Param('userId') userId: string) {
    const { campaign, ...member } = await this.campaigns.kick(id, req.user.sub, userId);
    this.rooms.evictUser(campaign.code, userId);
    return member;
  }

  // El máster añade enemigos del catálogo a la campaña, reutilizable en
  // cualquier combate futuro (no solo el primero).
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/enemies')
  addEnemy(@Req() req, @Param('id') id: string, @Body() dto: AddEnemyDto) {
    return this.campaigns.addEnemy(id, req.user.sub, dto);
  }

  /** Quita todos los que no estén luchando */
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Delete(':id/enemies')
  removeAllEnemies(@Req() req, @Param('id') id: string) {
    return this.campaigns.removeAllEnemies(id, req.user.sub);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Patch(':id/enemies/:enemyInstanceId')
  renameEnemy(@Req() req, @Param('id') id: string, @Param('enemyInstanceId') enemyInstanceId: string, @Body() dto: RenameEnemyDto) {
    return this.campaigns.renameEnemy(id, req.user.sub, enemyInstanceId, dto.displayName);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Delete(':id/enemies/:enemyInstanceId')
  removeEnemy(@Req() req, @Param('id') id: string, @Param('enemyInstanceId') enemyInstanceId: string) {
    return this.campaigns.removeEnemy(id, req.user.sub, enemyInstanceId);
  }

  // NPC de la campaña: el máster los crea, los edita y los mete en combate como aliados
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/npcs')
  createNpc(@Req() req, @Param('id') id: string, @Body() dto: CreateNpcDto) {
    return this.campaigns.createNpc(id, req.user.sub, dto);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Patch(':id/npcs/:npcId')
  updateNpc(@Req() req, @Param('id') id: string, @Param('npcId') npcId: string, @Body() dto: UpdateNpcDto) {
    return this.campaigns.updateNpc(id, req.user.sub, npcId, dto);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Delete(':id/npcs/:npcId')
  removeNpc(@Req() req, @Param('id') id: string, @Param('npcId') npcId: string) {
    return this.campaigns.removeNpc(id, req.user.sub, npcId);
  }

  // Misiones: crear, marcar completada/pendiente, eliminar
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/quests')
  createQuest(@Req() req, @Param('id') id: string, @Body() dto: CreateQuestDto) {
    return this.campaigns.createQuest(id, req.user.sub, dto);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Patch(':id/quests/:questId')
  setQuestCompleted(@Req() req, @Param('id') id: string, @Param('questId') questId: string, @Body() dto: CompleteQuestDto) {
    return this.campaigns.setQuestCompleted(id, req.user.sub, questId, dto.completed);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Delete(':id/quests/:questId')
  removeQuest(@Req() req, @Param('id') id: string, @Param('questId') questId: string) {
    return this.campaigns.removeQuest(id, req.user.sub, questId);
  }

  // --- Pantalla de stand-by / lobby de jugador ----------------------------

  // "Ver campañas disponibles"
  @Get()
  findPublic() {
    return this.campaigns.findPublic();
  }

  @UseGuards(AuthGuard('jwt'))
  @Post(':code/join')
  join(@Req() req, @Param('code') code: string, @Body() dto: JoinCampaignDto) {
    return this.campaigns.join(code, req.user.sub, dto);
  }

  @UseGuards(AuthGuard('jwt'))
  @Delete(':id/leave')
  leave(@Req() req, @Param('id') id: string) {
    return this.campaigns.leave(id, req.user.sub);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post(':id/ready')
  ready(@Req() req, @Param('id') id: string, @Body('isReady') isReady: boolean) {
    return this.campaigns.setReady(id, req.user.sub, isReady);
  }

  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Get(':id/members/:userId/characters')
  memberCharacters(@Req() req, @Param('id') id: string, @Param('userId') userId: string) {
    return this.campaigns.memberCharacters(id, req.user.sub, userId);
  }

  // Corrección administrativa: el máster reasigna el personaje de un miembro
  // (los jugadores ya no pueden cambiar el suyo tras unirse).
  @UseGuards(AuthGuard('jwt'), DmGuard)
  @Post(':id/reassign-character')
  reassignCharacter(
    @Req() req,
    @Param('id') id: string,
    @Body('userId') userId: string,
    @Body('characterId') characterId: string,
  ) {
    return this.campaigns.masterReassignCharacter(id, req.user.sub, userId, characterId);
  }

  // --- Vistas de lectura ---------------------------------------------------

  @UseGuards(AuthGuard('jwt'))
  @Get(':code')
  findOne(@Req() req, @Param('code') code: string) {
    return this.campaigns.findForUser(code, req.user.sub);
  }

  // Vista de solo lectura para la Pantalla General (sin datos privados). Basta el
  // código de sala, salvo si la campaña tiene contraseña: entonces hay que participar en ella.
  @UseGuards(OptionalJwtGuard)
  @Get(':code/screen')
  async screenView(@Req() req, @Param('code') code: string) {
    await this.campaigns.assertCanWatch(code, req.user?.sub);
    return this.campaigns.findScreenView(code);
  }

  // Token de espectador de solo lectura para que la Pantalla General se una
  // a la room de Socket.IO sin necesitar una cuenta de usuario.
  @UseGuards(OptionalJwtGuard)
  @Get(':code/spectator-token')
  async spectatorToken(@Req() req, @Param('code') code: string) {
    await this.campaigns.assertCanWatch(code, req.user?.sub);
    return { token: this.auth.issueSpectatorToken(code) };
  }
}
