import { Transform } from 'class-transformer';
import { MAX_XP_AWARD } from '../../combat/combat.formulas';
import { IsBoolean, IsString, IsOptional, IsInt, Min, Max, MinLength, MaxLength, IsArray } from 'class-validator';

export class CreateQuestDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3, { message: 'El título debe tener al menos 3 caracteres' })
  @MaxLength(100, { message: 'El título no puede exceder 100 caracteres' })
  title: string;

  @IsString()
  @MaxLength(500, { message: 'La descripción no puede exceder 500 caracteres' })
  description: string;

  @IsOptional()
  @IsInt({ message: 'La experiencia debe ser un número entero.' })
  @Min(0, { message: 'La experiencia no puede ser negativa.' })
  @Max(MAX_XP_AWARD, { message: `Una misión puede dar ${MAX_XP_AWARD.toLocaleString('es-ES')} de experiencia como mucho.` })
  xpReward?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  selectedPlayers?: string[];
}

export class CompleteQuestDto {
  @IsBoolean()
  completed: boolean;
}
