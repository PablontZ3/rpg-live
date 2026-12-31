import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { REST_TYPES, RestType } from '../../characters/rest.rules';

export const MAX_REST_DAYS = 90;

export class RestDto {
  @IsIn(REST_TYPES)
  type: RestType;

  /** Cuántos días se quedan, si el descanso es largo. Sin decirlo, uno */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_REST_DAYS, { message: `No puedes dejar pasar más de ${MAX_REST_DAYS} días de una vez.` })
  days?: number;
}
