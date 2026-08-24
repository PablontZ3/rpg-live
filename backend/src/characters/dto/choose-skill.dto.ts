import { IsString, IsInt, Min } from 'class-validator';
import { IsValidContentId } from '../../common/validators/is-valid-content-id.validator';

export class ChooseSkillDto {
  @IsInt()
  @Min(5, { message: 'El tier mínimo es 5' })
  tier: number;

  @IsString()
  @IsValidContentId('skills')
  skillId: string;
}
