import { IsIn, IsInt, IsOptional, IsString, IsUUID } from 'class-validator';

export class StartCombatDto {
  @IsUUID()
  campaignId: string;

  @IsUUID(undefined, { each: true })
  characterIds: string[];

  @IsUUID(undefined, { each: true })
  enemyInstanceIds: string[];

  @IsOptional()
  initiativeModifiers?: Record<string, number>; // characterId/enemyInstanceId -> bonus/penalización, ej. "ataque sorpresa"

  @IsOptional()
  initialPositions?: Record<string, { x: number; y: number }>; // characterId/enemyInstanceId -> posición inicial en el mapa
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
  toX: number;

  @IsInt()
  toY: number;
}

export class UseItemDto {
  @IsUUID()
  combatId: string;

  @IsUUID()
  actorParticipantId: string;

  @IsString()
  itemId: string;
}

export class EndTurnDto {
  @IsUUID()
  combatId: string;
}

export class BasicAttackDto {
  @IsUUID()
  combatId: string;

  @IsUUID()
  actorParticipantId: string;

  @IsUUID()
  targetParticipantId: string;
}
