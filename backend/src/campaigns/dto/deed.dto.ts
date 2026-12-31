import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { IsName } from '../../common/validators/text';
import { SUBJECT_KINDS, SubjectKind } from '../../world/chronicle.rules';

const MAX_DEED = 400; // se lee de una vez en la narración

/** Lo que el máster apunta en la crónica. A quién le pasa es alguien conocido (`subjectId`) o uno que se inventa (`subjectName` y `subjectKind`) */
export class RecordDeedDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(10, { message: 'Cuenta qué pasó con un poco más de detalle.' })
  @MaxLength(MAX_DEED, { message: `Cuéntalo en ${MAX_DEED} letras como mucho.` })
  text: string;

  @IsOptional() @IsString()
  subjectId?: string;

  @IsOptional() @IsName(3, 'El nombre de a quién o a qué le pasó')
  subjectName?: string;

  @IsOptional() @IsIn(SUBJECT_KINDS, { message: 'Elige si es una persona, un grupo, un lugar o una cosa.' })
  subjectKind?: SubjectKind;

  @IsString()
  outcomeId: string;

  /** Lugar del mapa donde pasó. Sin él, en el lugar al que le pasa o donde está el grupo */
  @IsOptional() @IsString()
  placeId?: string;

  @IsArray() @ArrayMaxSize(20) @IsString({ each: true })
  characterIds: string[];

  @IsOptional() @IsString()
  questId?: string;
}
