import { IsBoolean, IsInt, IsObject, IsOptional, IsString, Min, ValidateIf } from 'class-validator';
import { ItemDefinition } from '../../common/interfaces/item-definition.interface';

/**
 * El máster da un objeto a un personaje. O bien `itemId` (referencia al
 * catálogo de content/items.json), o bien `definition` — un objeto
 * improvisado con la MISMA forma que el catálogo (descripción, mejora de
 * estadísticas, si es usable y su efecto, si es equipable y sus datos de
 * armadura/arma) — uno de los dos es obligatorio.
 */
export class GrantItemDto {
  @ValidateIf((o) => !o.definition)
  @IsString()
  itemId?: string;

  @ValidateIf((o) => !o.itemId)
  @IsObject()
  definition?: ItemDefinition;

  @IsOptional() @IsInt() @Min(1)
  quantity?: number;
}

export class AdjustHpDto {
  @IsInt()
  delta: number; // negativo daña, positivo cura
}

export class EquipItemDto {
  @IsBoolean()
  equipped: boolean;
}

export class AdjustResourceDto {
  @IsInt()
  delta: number; // negativo resta, positivo suma
}
