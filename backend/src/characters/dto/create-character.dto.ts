import { IsOptional, IsString, MinLength } from 'class-validator';
import { IsValidContentId } from '../../common/validators/is-valid-content-id.validator';

// Ya NO pide campaignId: un personaje se crea desde el lobby, independiente
// de cualquier campaña, y se vincula a una campaña concreta al unirse a ella
// (ver CampaignsService.join / CampaignMember).
export class CreateCharacterDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsString()
  @IsValidContentId('races')
  raceId: string; // content/races.json

  @IsString()
  @IsValidContentId('classes')
  classId: string; // content/classes.json

  @IsOptional()
  @IsString()
  appearance?: string;
}

// Lo que el dueño puede cambiar por su cuenta. El oro, la experiencia y las
// estadísticas los da el máster (ver CharactersController).
export class UpdateCharacterDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() appearance?: string;
}
