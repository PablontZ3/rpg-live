import { IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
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

export class UpdateCharacterDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() appearance?: string;
  @IsOptional() @IsInt() @Min(0) gold?: number;
}
