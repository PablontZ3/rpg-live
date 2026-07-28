// Tipos compartidos entre las 3 interfaces del cliente.
// Reflejan (de forma simplificada) los modelos del backend/prisma/schema.prisma.

export type Role = 'PLAYER' | 'MASTER' | 'SCREEN';

export interface AuthPayload {
  accessToken: string;
  user: { sub: string; role: 'PLAYER' | 'MASTER'; displayName: string };
}

export interface CoreStats {
  str: number; dex: number; con: number;
  int: number; wis: number; cha: number; spd: number;
}

export interface Character extends CoreStats {
  id: string;
  name: string;
  raceId: string;
  classId: string;
  appearance: string | null;
  level: number;
  experience: number;
  unspentStatPoints: number;
  gold: number;
  currentHp: number;
  currentMp: number;
  posX: number | null;
  posY: number | null;
  armor: number;
  equipment: number;
  isAlive: boolean;
  ownerId?: string;
}

export interface CampaignMember {
  id: string;
  campaignId: string;
  userId: string;
  characterId: string | null;
  character?: Character | null;
  user?: { displayName: string };
  isReady: boolean;
  kicked: boolean;
  joinedAt: string;
}

export type CampaignVisibility = 'PUBLIC' | 'PRIVATE';

export interface Campaign {
  id: string;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  maxPlayers: number | null;
  visibility: CampaignVisibility;
  isOpen: boolean;
  status: CampaignStatus;
  location: string | null;
  members: CampaignMember[];
}

export interface EnemyInstance {
  id: string;
  enemyId: string;
  displayName: string | null;
  currentHp: number;
  posX: number | null;
  posY: number | null;
  isAlive: boolean;
}

export type CampaignStatus = 'LOBBY' | 'EXPLORATION' | 'COMBAT' | 'PAUSED' | 'FINISHED';

export interface ScreenPlayer {
  name: string;
  displayName: string;
  level: number;
  isAlive: boolean;
  posX: number | null;
  posY: number | null;
  currentHp: number;
  maxHp: number;
  isReady: boolean;
}

export interface ScreenView {
  name: string;
  status: CampaignStatus;
  location: string | null;
  currentTurn: number;
  mapWidth: number;
  mapHeight: number;
  mapShape: 'square' | 'hex';
  players: ScreenPlayer[];
  enemiesAlive: Pick<EnemyInstance, 'id' | 'displayName' | 'currentHp' | 'posX' | 'posY'>[];
  activeCombat: { round: number; turnIndex: number; turnOrder: (string | undefined)[] } | null;
  recentEvents: GameEvent[];
}

export interface GameEvent {
  id: string;
  type: 'NARRATION' | 'DECISION' | 'DICE_ROLL' | 'REWARD' | 'SYSTEM';
  text: string;
  options?: string[] | null;
  resolution?: string | null;
  createdAt: string;
}

export interface DiceRollResult {
  expression: string; // ej. "d20"
  sides: number;
  result: number;
  visibility: 'all' | 'master_only' | 'player_only';
  rolledBy: string;
}

export interface ChatMessage {
  id: string;
  channel: 'GLOBAL' | 'GROUP' | 'COMBAT' | 'MASTER_PRIVATE';
  text: string;
  authorId: string | null;
  characterId: string | null;
  createdAt: string;
}
