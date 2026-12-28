import { IsObject, IsOptional } from 'class-validator';

export class SaveAdventureDto {
  /** `null` = ninguna en marcha. Su forma se comprueba en `adventure.rules.ts` */
  @IsOptional()
  @IsObject({ message: 'El progreso de la aventura no es válido.' })
  progress: Record<string, unknown> | null;
}
