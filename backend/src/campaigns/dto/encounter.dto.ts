import { ArrayMaxSize, ArrayMinSize, IsArray, IsString } from 'class-validator';
import { IsName } from '../../common/validators/text';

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

export class LoadEncounterDto {
  @IsString()
  campaignId: string;
}

export class RenameEnemyDto {
  @IsName(1)
  displayName: string;
}
