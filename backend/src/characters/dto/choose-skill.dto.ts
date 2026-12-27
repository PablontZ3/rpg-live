import { IsOptional, IsString, IsInt, Min } from 'class-validator';
import { IsValidContentId } from '../../common/validators/is-valid-content-id.validator';

export class ChooseSkillDto {
  @IsInt()
  @Min(1)
  tier: number;

  @IsString()
  @IsValidContentId('skills')
  skillId: string;

  // Rango que tenía al pulsar (0 = sin aprender), para no gastar dos puntos por repetir la petición
  @IsOptional()
  @IsInt()
  @Min(0)
  fromRank?: number;
}
