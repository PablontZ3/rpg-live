import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateNpcDto {
  @IsString()
  @IsNotEmpty({ message: 'El NPC necesita un nombre.' })
  @MaxLength(60, { message: 'El nombre no puede exceder 60 caracteres.' })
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
}

export class UpdateNpcDto {
  @IsOptional() @IsString()
  @IsNotEmpty({ message: 'El NPC necesita un nombre.' })
  @MaxLength(60, { message: 'El nombre no puede exceder 60 caracteres.' })
  name?: string;

  @IsOptional() @IsString() @MaxLength(500, { message: 'La descripción no puede exceder 500 caracteres.' })
  description?: string;

  @IsOptional() @IsBoolean()
  controlledByMaster?: boolean;

  @IsOptional()
  @IsInt({ message: 'La vida debe ser un número entero.' })
  @Min(0, { message: 'La vida no puede ser negativa.' })
  @Max(9999, { message: 'La vida no puede pasar de 9999.' })
  currentHp?: number | null;
}
