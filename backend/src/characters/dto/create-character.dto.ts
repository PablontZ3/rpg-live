import { PickType } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsName, MAX_TEXT } from '../../common/validators/text';
import { MAX_TRAITS } from '../customization.rules';
import { IsValidContentId } from '../../common/validators/is-valid-content-id.validator';

/** Origen, fe, aspecto y personalidad. Solo los rasgos cambian algo: las tiradas. Qué ids valen lo comprueba `CharactersService`; `null` quita lo elegido */
export class CharacterStyleDto {
  @IsOptional() @IsString() @MaxLength(MAX_TEXT) appearance?: string;
  @IsOptional() @IsString() @MaxLength(MAX_TEXT) backstory?: string;
  @IsOptional() @IsString() portraitId?: string | null;
  @IsOptional() @IsString() colorId?: string | null;
  @IsOptional() @IsString() titleId?: string | null;
  @IsOptional() @IsString() originId?: string | null; // content/origins.json
  @IsOptional() @IsString() faithId?: string | null; // content/faiths.json

  @IsOptional()
  @IsArray()
  @ArrayUnique({ message: 'No se puede repetir un rasgo.' })
  @ArrayMaxSize(MAX_TRAITS, { message: `Como mucho ${MAX_TRAITS} rasgos.` })
  @IsString({ each: true })
  traitIds?: string[];
}

// Ya NO pide campaignId: un personaje se crea desde el lobby, independiente
// de cualquier campaña, y se vincula a una campaña concreta al unirse a ella
// (ver CampaignsService.join / CampaignMember).
export class CreateCharacterDto extends CharacterStyleDto {
  @IsName(2)
  name: string;

  @IsString()
  @IsValidContentId('races')
  raceId: string; // content/races.json

  @IsString()
  @IsValidContentId('classes')
  classId: string; // content/classes.json

  @IsString()
  @IsValidContentId('backgrounds')
  backgroundId: string; // content/backgrounds.json
}

// Lo que decide con qué empieza un personaje
export class CharacterPreviewDto extends PickType(CreateCharacterDto, ['raceId', 'classId', 'backgroundId'] as const) {}

// Lo que el dueño puede cambiar por su cuenta. El oro, la experiencia y las
// estadísticas los da el máster (ver CharactersController).
export class UpdateCharacterDto extends CharacterStyleDto {
  @IsOptional() @IsName(2) name?: string;
  // Solo para los personajes anteriores a los trasfondos, y una vez
  @IsOptional() @IsString() @IsValidContentId('backgrounds') backgroundId?: string;
}
