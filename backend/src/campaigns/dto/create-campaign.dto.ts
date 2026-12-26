import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { IsName, MAX_TEXT } from '../../common/validators/text';
import { CampaignVisibility } from '@prisma/client';
import { IsValidContentId } from '../../common/validators/is-valid-content-id.validator';

export class CreateCampaignDto {
  @IsName(3)
  name: string;

  @IsOptional() @IsString() @MaxLength(MAX_TEXT)
  description?: string;

  @IsOptional() @IsString()
  imageUrl?: string;

  @IsOptional() @IsString() @MinLength(4)
  password?: string; // se hashea antes de guardar; ausente = sin contraseña

  @IsOptional() @IsInt() @Min(1) @Max(20)
  maxPlayers?: number;

  @IsOptional() @IsEnum(CampaignVisibility)
  visibility?: CampaignVisibility;
}

export class UpdateCampaignDto {
  @IsOptional() @IsName(3) name?: string;
  @IsOptional() @IsString() @MaxLength(MAX_TEXT) description?: string;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() @MinLength(4) password?: string;
  @IsOptional() @IsInt() @Min(1) @Max(20) maxPlayers?: number;
  @IsOptional() @IsEnum(CampaignVisibility) visibility?: CampaignVisibility;
  @IsOptional() @IsBoolean() isOpen?: boolean;
  @IsOptional() @IsString() @MaxLength(MAX_TEXT) location?: string;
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
