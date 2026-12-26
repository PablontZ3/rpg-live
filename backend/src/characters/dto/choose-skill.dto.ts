import { IsString, IsInt, Min } from 'class-validator';
import { IsValidContentId } from '../../common/validators/is-valid-content-id.validator';

export class ChooseSkillDto {
  @IsInt()
  @Min(1)
  tier: number;

  @IsString()
  @IsValidContentId('skills')
  skillId: string;
}
