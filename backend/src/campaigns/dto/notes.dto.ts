import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Réplica en frontend/src/components/shared/NotesPanel.tsx */
export const MAX_NOTES = 20000;

export class SaveNotesDto {
  @IsString()
  @MaxLength(MAX_NOTES, { message: `El cuaderno no puede pasar de ${MAX_NOTES} letras.` })
  text: string;

  /** Lo que había al empezar a escribir. Si ya no es eso, se ha escrito desde otro dispositivo y no se guarda encima */
  @IsOptional() @IsString() @MaxLength(MAX_NOTES)
  before?: string;
}

/** Réplica en frontend/src/components/shared/GroupNotes.tsx */
export const MAX_GROUP_NOTE = 1000;

export class GroupNoteDto {
  @IsString()
  @MaxLength(MAX_GROUP_NOTE, { message: `Un apunte no puede pasar de ${MAX_GROUP_NOTE} letras.` })
  text: string;
}
