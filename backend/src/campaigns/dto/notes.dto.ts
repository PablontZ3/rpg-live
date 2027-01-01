import { IsString, MaxLength } from 'class-validator';

/** Réplica en frontend/src/components/shared/NotesPanel.tsx */
export const MAX_NOTES = 20000;

export class SaveNotesDto {
  @IsString()
  @MaxLength(MAX_NOTES, { message: `El cuaderno no puede pasar de ${MAX_NOTES} letras.` })
  text: string;
}
