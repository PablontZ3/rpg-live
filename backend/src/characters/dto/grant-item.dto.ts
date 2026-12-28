import { applyDecorators } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { MAX_XP_AWARD } from '../../combat/combat.formulas';
import { IsValidContentId } from '../../common/validators/is-valid-content-id.validator';

/**
 * El máster da un objeto a un personaje: uno de content/items.json (`itemId`) o
 * uno que se inventa (`name`). El inventado puede servir para lo mismo que otro
 * del catálogo, también con `itemId`; sin él, es solo un recuerdo o una pista.
 */
export class GrantItemDto {
  @IsOptional() @IsString() @IsValidContentId('items')
  itemId?: string;

  @IsOptional() @IsString() @MaxLength(60, { message: 'El nombre admite como mucho 60 caracteres.' })
  name?: string;

  @IsOptional() @IsString() @MaxLength(300, { message: 'La descripción admite como mucho 300 caracteres.' })
  description?: string;

  /** Lo que dan por él en una tienda; 0 = nadie lo compra */
  @IsOptional() @IsInt({ message: 'El precio debe ser un número entero.' }) @Min(0, { message: 'El precio no puede ser negativo.' }) @Max(100_000, { message: 'El precio no puede pasar de 100000.' })
  sellPrice?: number;

  @IsOptional() @IsInt() @Min(1) @Max(999, { message: 'No se pueden dar más de 999 de una vez.' })
  quantity?: number;
}

/** Hasta un millón cada vez: con más, la base de datos no puede guardar el total */
const IsDelta = () => {
  const message = 'La cantidad debe ser un número entero de un millón como mucho.';
  return applyDecorators(IsInt({ message }), Min(-1_000_000, { message }), Max(1_000_000, { message }));
};

export class AdjustHpDto {
  @IsDelta()
  delta: number; // negativo daña, positivo cura
}

export class EquipItemDto {
  @IsOptional()
  @IsString()
  slot?: string | null;
}

export class AdjustResourceDto {
  @IsDelta()
  delta: number; // negativo resta, positivo suma
}

const XP_LIMIT = `De una vez se pueden dar o quitar ${MAX_XP_AWARD.toLocaleString('es-ES')} de experiencia como mucho.`;

export class AdjustXpDto {
  @IsInt({ message: 'La experiencia debe ser un número entero.' })
  @Min(-MAX_XP_AWARD, { message: XP_LIMIT })
  @Max(MAX_XP_AWARD, { message: XP_LIMIT })
  delta: number;
}
