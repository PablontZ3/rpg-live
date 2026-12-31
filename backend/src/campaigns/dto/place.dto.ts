import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsName } from '../../common/validators/text';
import { PLACE_KINDS, PlaceKind } from '../../world/world.rules';
import { PointDto } from './position.dto';

/** Capitales no: cada territorio ya tiene la suya */
export const OWN_KINDS = PLACE_KINDS.filter((kind) => kind !== 'capital');
const MAX_ABOUT = 200;

/** Un lugar que pone el máster en el mapa */
export class PlaceDto extends PointDto {
  @IsName(2, 'El nombre del lugar')
  name: string;

  @IsIn(OWN_KINDS, { message: 'Elige qué es: un pueblo, una posada…' })
  kind: PlaceKind;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(MAX_ABOUT, { message: `Descríbelo en ${MAX_ABOUT} letras como mucho.` })
  text?: string;

  /** Que lo vean también las demás partidas del mundo público */
  @IsBoolean()
  shared: boolean;
}
