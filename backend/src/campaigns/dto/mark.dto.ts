import { IsString, MaxLength } from 'class-validator';

/** Réplica en frontend/src/app/master/[code]/character-marks.tsx */
export const MAX_MARK = 60;

export class AddMarkDto {
  @IsString()
  characterId: string;

  @IsString()
  @MaxLength(MAX_MARK, { message: `Una marca no puede pasar de ${MAX_MARK} letras.` })
  text: string;
}
