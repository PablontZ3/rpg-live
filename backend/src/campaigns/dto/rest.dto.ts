import { IsIn } from 'class-validator';
import { REST_TYPES, RestType } from '../../characters/rest.rules';

export class RestDto {
  @IsIn(REST_TYPES)
  type: RestType;
}
