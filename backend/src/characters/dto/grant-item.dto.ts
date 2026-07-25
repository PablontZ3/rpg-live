import { IsInt, IsOptional, IsString, Min, MinLength, ValidateIf } from 'class-validator';

/**
 * El máster da un objeto a un personaje. O bien `itemId` (referencia al
 * catálogo de content/items.json), o bien `customName` (objeto improvisado
 * que no existe en el catálogo, ej. algo único de la narrativa) — uno de los
 * dos es obligatorio.
 */
export class GrantItemDto {
  @ValidateIf((o) => !o.customName)
  @IsString()
  itemId?: string;

  @ValidateIf((o) => !o.itemId)
  @IsString()
  @MinLength(2)
  customName?: string;

  @IsOptional() @IsString()
  customDescription?: string;

  @IsOptional() @IsInt() @Min(1)
  quantity?: number;
}

export class AdjustHpDto {
  @IsInt()
  delta: number; // negativo daña, positivo cura
}
