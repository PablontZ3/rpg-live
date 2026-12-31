import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { LEVELS } from '../../world/world.rules';

/** Un punto del mapa del mundo. Que caiga dentro lo comprueba el servicio */
export class PointDto {
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  x: number;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  y: number;
}

export class PositionDto extends PointDto {
  @IsIn(LEVELS, { message: 'Esa altura no existe.' })
  z: number;
}

export class LookDto extends PointDto {
  /** Llega en la dirección: todo es texto */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  onFoot?: boolean;
}

export class TravelDto extends PointDto {
  @IsBoolean()
  onFoot: boolean;

  /** Para quedarse a medio camino, cuántos días se viaja. Sin él, hasta el final */
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0.1)
  days?: number;

  /** Duermen por el camino: con un día de viaje o más, lo recuperan todo */
  @IsOptional()
  @IsBoolean()
  rests?: boolean;

  /** Les puede salir algo al paso, y entonces el viaje se para ahí */
  @IsOptional()
  @IsBoolean()
  encounters?: boolean;
}

/** Sin decirlos, los que tocan por la posición del grupo */
export class BattlefieldDto {
  @IsOptional()
  @IsString()
  zone?: string;

  @IsOptional()
  @IsString()
  place?: string;
}
