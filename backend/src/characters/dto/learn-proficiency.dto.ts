import { IsString } from 'class-validator';
import { IsValidContentId } from '../../common/validators/is-valid-content-id.validator';

export class LearnProficiencyDto {
  @IsString()
  @IsValidContentId('proficiencies')
  proficiencyId: string;
}
