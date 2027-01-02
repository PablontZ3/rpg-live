import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsName } from '../../common/validators/text';
import { DIFFICULTIES, Difficulty } from '../encounter.rules';

export const MAX_ENCOUNTER_ENEMIES = 30;

export class SaveEncounterDto {
  @IsName(1)
  name: string;

  @IsString()
  campaignId: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Marca al menos un enemigo para guardar el encuentro.' })
  @ArrayMaxSize(MAX_ENCOUNTER_ENEMIES, { message: `Un encuentro no puede tener más de ${MAX_ENCOUNTER_ENEMIES} enemigos.` })
  @IsString({ each: true })
  enemyInstanceIds: string[];
}

/** Un mapa de pelea para ese lugar. Con la misma semilla sale siempre el mismo */
export class GenerateMapDto {
  @IsString()
  zone: string;

  @IsString()
  place: string;

  @IsString()
  @MaxLength(100)
  seed: string;
}

export class LoadEncounterDto {
  @IsString()
  campaignId: string;
}

export class ProposeEncounterDto {
  @IsString()
  campaignId: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Marca al menos un jugador.' })
  @ArrayMaxSize(50)
  @IsString({ each: true })
  characterIds: string[];

  @IsIn(DIFFICULTIES, { message: 'Esa dificultad no existe.' })
  difficulty: Difficulty;

  @IsOptional()
  @IsString()
  category?: string;

  /** O de una de estas, si puede ser de las que hay ahí */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[];

  /** O solo de estos del catálogo, elegidos por nivel y categoría como los demás: lo que sale de debajo del mar */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ENCOUNTER_ENEMIES)
  @IsString({ each: true })
  among?: string[];

  /** Solo los que viven en esa zona y ese sitio. Van juntos */
  @IsOptional()
  @IsString()
  zone?: string;

  @IsOptional()
  @IsString()
  place?: string;

  /** Solo entre estos, aunque sean de categorías distintas (las aventuras) */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ENCOUNTER_ENEMIES)
  @IsString({ each: true })
  enemyIds?: string[];

  /** Quien manda: sale siempre, una vez */
  @IsOptional()
  @IsString()
  leaderId?: string;
}

export class PlaceEnemiesDto {
  @IsString()
  campaignId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ENCOUNTER_ENEMIES, { message: `Un encuentro no puede tener más de ${MAX_ENCOUNTER_ENEMIES} enemigos.` })
  @IsString({ each: true })
  enemyIds: string[];
}

export class RenameEnemyDto {
  @IsName(1)
  displayName: string;
}
