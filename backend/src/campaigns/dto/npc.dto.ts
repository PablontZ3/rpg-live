import { PartialType } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { IsName } from '../../common/validators/text';

/** De 1 a 10 dados de 2 a 100 caras, con un extra fijo opcional: "1d8", "2d6+3" */
export const NPC_DAMAGE_PATTERN = /^(10|[1-9])d([2-9]|[1-9]\d|100)(\+\d{1,2})?$/;

export class CreateNpcDto {
  @IsName(1)
  name: string;

  @IsOptional() @IsString() @MaxLength(500, { message: 'La descripción no puede exceder 500 caracteres.' })
  description?: string;

  // true: el máster juega sus turnos de combate; false: los juega la IA
  @IsOptional() @IsBoolean()
  controlledByMaster?: boolean;

  // null = NPC que no combate
  @IsOptional()
  @IsInt({ message: 'La vida debe ser un número entero.' })
  @Min(0, { message: 'La vida no puede ser negativa.' })
  @Max(9999, { message: 'La vida no puede pasar de 9999.' })
  currentHp?: number | null;

  // Sin él, la mayor vida que haya tenido
  @IsOptional()
  @IsInt({ message: 'La vida máxima debe ser un número entero.' })
  @Min(1, { message: 'La vida máxima debe ser al menos 1.' })
  @Max(9999, { message: 'La vida máxima no puede pasar de 9999.' })
  maxHp?: number | null;

  // Retrato de content/customization.json, que comprueba CampaignsService; null = la silueta
  @IsOptional() @IsString()
  portraitId?: string | null;

  // Voz de content/voices.json, que comprueba CampaignsService; null = según el nombre
  @IsOptional() @IsString()
  voiceId?: string | null;

  // null = desarmado (1d4)
  @IsOptional()
  @Matches(NPC_DAMAGE_PATTERN, { message: 'El daño se escribe con dados, por ejemplo 1d8 o 2d6+3.' })
  weaponDamage?: string | null;

  @IsOptional()
  @IsInt({ message: 'La puntería debe ser un número entero.' })
  @Min(0, { message: 'La puntería no puede ser negativa.' })
  @Max(20, { message: 'La puntería no puede pasar de 20.' })
  accuracy?: number;
}

export class UpdateNpcDto extends PartialType(CreateNpcDto) {}
