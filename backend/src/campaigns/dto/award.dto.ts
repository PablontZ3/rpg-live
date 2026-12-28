import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_XP_AWARD } from '../../combat/combat.formulas';

/** Lo que recibe cada uno */
export class AwardDto {
  @IsOptional()
  @IsInt({ message: 'La experiencia debe ser un número entero.' })
  @Min(0, { message: 'La experiencia no puede ser negativa.' })
  @Max(MAX_XP_AWARD, { message: `De una vez se pueden dar ${MAX_XP_AWARD.toLocaleString('es-ES')} de experiencia como mucho.` })
  xp?: number;

  @IsOptional()
  @IsInt({ message: 'El oro debe ser un número entero.' })
  @Min(0, { message: 'El oro no puede ser negativo.' })
  @Max(10000, { message: 'De una vez se pueden dar 10.000 de oro como mucho.' })
  gold?: number;
}
