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

  /** Territorio que pasa a gobernar, si el desenlace es subir al poder */
  @IsOptional() @IsString()
  rulesId?: string;

  /** Lugar del mapa donde pasó. Sin él, en el lugar al que le pasa o donde está el grupo */
  @IsOptional() @IsString()
  placeId?: string;

  @IsArray() @ArrayMaxSize(20) @IsString({ each: true })
  characterIds: string[];

  @IsOptional() @IsString()
  questId?: string;

  /** Si choca con lo que otra partida ha hecho a la vez: pasó después de eso, o en su lugar y el mundo se divide */
  @IsOptional() @IsIn(['after', 'instead'])
  clash?: 'after' | 'instead';

  /** La hazaña de la otra partida que vio el máster al contestar. Si ya hay otra más nueva, se le vuelve a preguntar */
  @IsOptional() @IsString()
  clashWith?: string;
}
