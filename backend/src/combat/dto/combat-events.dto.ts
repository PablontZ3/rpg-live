import { MAX_MAP_SIZE } from '../combat.grid';
import { PvpSetup } from '../combat.pvp';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Min, Max, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class BattleSiteDto {
  @IsString()
  zone: string; // content/zones.json

  @IsString()
  place: string; // content/places.json
}

export class StartCombatDto {
  @IsUUID()
  campaignId: string;

  @IsUUID(undefined, { each: true })
  characterIds: string[];

  @IsUUID(undefined, { each: true })
  enemyInstanceIds: string[];

  @IsOptional()
  @IsUUID(undefined, { each: true })
  npcIds?: string[]; // NPC de la campaña que luchan junto al grupo

  @IsOptional()
  initiativeModifiers?: Record<string, number>; // characterId/enemyInstanceId -> bonus/penalización, ej. "ataque sorpresa"

  @IsOptional()
  initialPositions?: Record<string, { x: number; y: number }>; // characterId/enemyInstanceId -> posición inicial en el mapa

  @IsOptional()
  terrain?: string[]; // lo que hay en cada casilla; lo comprueba combat.terrain.ts:terrainProblem

  @IsOptional()
  @IsString()
  floor?: string; // con qué suelo se pinta el mapa: content/floors.json

  @IsOptional()
  @ValidateNested()
  @Type(() => BattleSiteDto)
  site?: BattleSiteDto; // con qué zona y sitio se preparó, para que al volver ahí salga el mismo

  @IsOptional()
  pvp?: PvpSetup; // combate entre jugadores, sin enemigos ni NPC; lo comprueba combat.pvp.ts:pvpProblem
}

export class UseSkillDto {
  @IsUUID()
  combatId: string;

  @IsUUID()
  actorParticipantId: string;

  @IsString()
  skillId: string; // referencia a content/skills.json

  @IsUUID()
  targetParticipantId: string;
}

export class MoveDto {
  @IsUUID()
  combatId: string;

  @IsUUID()
  participantId: string;

  @IsInt()
  @Min(0)
  @Max(MAX_MAP_SIZE - 1) // lo que mide este mapa lo comprueba el servicio
  toX: number;

  @IsInt()
  @Min(0)
  @Max(MAX_MAP_SIZE - 1) // lo que mide este mapa lo comprueba el servicio
  toY: number;
}

export class EndTurnDto {
  @IsUUID()
  combatId: string;

  // Qué turno se quiere terminar: si ya pasó (doble toque, o el máster y el
  // jugador a la vez), no se salta el siguiente
  @IsOptional()
  @IsUUID()
  participantId?: string;

  @IsOptional()
  @IsInt()
  round?: number;
}

export class BasicAttackDto {
  @IsUUID()
  combatId: string;

  @IsUUID()
  actorParticipantId: string;

  @IsUUID()
  targetParticipantId: string;
}

export class GuardDto {
  @IsUUID()
  combatId: string;

  @IsUUID()
  actorParticipantId: string;

  @IsOptional()
  @IsUUID()
  targetParticipantId?: string;
}
