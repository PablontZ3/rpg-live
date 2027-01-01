import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { IsName, MAX_TEXT } from '../../common/validators/text';
import { CampaignVisibility } from '@prisma/client';
import { IsValidContentId } from '../../common/validators/is-valid-content-id.validator';

const PLAYERS = 'El máximo de jugadores debe estar entre 1 y 20.';

export class CreateCampaignDto {
  @IsName(3)
  name: string;

  @IsOptional() @IsString() @MaxLength(MAX_TEXT)
  description?: string;

  @IsOptional() @IsString()
  imageUrl?: string;

  @IsOptional() @IsString() @MinLength(4, { message: 'La contraseña debe tener al menos 4 caracteres.' })
  password?: string; // se hashea antes de guardar; ausente = sin contraseña

  @IsOptional() @IsInt({ message: PLAYERS }) @Min(1, { message: PLAYERS }) @Max(20, { message: PLAYERS })
  maxPlayers?: number;

  @IsOptional() @IsEnum(CampaignVisibility)
  visibility?: CampaignVisibility;

  /** true = en el mundo público, con las demás partidas; si no, en uno solo suyo */
  @IsOptional() @IsBoolean()
  sharedWorld?: boolean;

  /** Rama del mundo público; sin ella, la principal */
  @IsOptional() @IsString()
  branchId?: string;
}

export class UpdateCampaignDto {
  @IsOptional() @IsName(3) name?: string;
  @IsOptional() @IsString() @MaxLength(MAX_TEXT) description?: string;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() @MinLength(4, { message: 'La contraseña debe tener al menos 4 caracteres.' }) password?: string;
  @IsOptional() @IsInt({ message: PLAYERS }) @Min(1, { message: PLAYERS }) @Max(20, { message: PLAYERS }) maxPlayers?: number;
  @IsOptional() @IsEnum(CampaignVisibility) visibility?: CampaignVisibility;
  @IsOptional() @IsBoolean() isOpen?: boolean;
  @IsOptional() @IsBoolean() sharedWorld?: boolean;
  @IsOptional() @IsString() branchId?: string;
  @IsOptional() @IsString() @MaxLength(MAX_TEXT) location?: string;
  @IsOptional() @IsBoolean() hideEnemyHp?: boolean;
}

export class JoinCampaignDto {
  @IsOptional() @IsString()
  password?: string;

  @IsString()
  characterId: string; // obligatorio: el personaje se elige ANTES de unirse y no cambia después
}

export class AddEnemyDto {
  @IsString()
  @IsValidContentId('enemies')
  enemyId: string; // referencia a content/enemies.json

  @IsOptional() @IsName(1)
  displayName?: string;

  @IsOptional() @IsInt()
  posX?: number;

  @IsOptional() @IsInt()
  posY?: number;
}
