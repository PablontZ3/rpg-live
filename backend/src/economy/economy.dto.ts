import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';
import { Audience } from '../campaigns/scenes';
import { IsValidContentId } from '../common/validators/is-valid-content-id.validator';

class QuantityDto {
  @IsOptional()
  @IsInt({ message: 'La cantidad debe ser un número entero.' })
  @Min(1, { message: 'La cantidad debe ser al menos 1.' })
  @Max(99, { message: 'De una vez, como mucho 99 unidades.' })
  quantity?: number;
}

export class SetShopDto {
  // De shops.json o, si es un sitio de una ciudad, de sites.json. null = cerrar
  @IsOptional() @IsString()
  shopId?: string | null;

  // Con el grupo separado, en qué escena está; si no se dice, en la principal
  @IsOptional() @IsIn(['all', 'main', 'apart'], { message: 'Esa escena no existe.' })
  audience?: Audience;
}

export class BuyItemDto extends QuantityDto {
  @IsString() @IsValidContentId('items')
  itemId: string;
}

export class SellItemDto extends QuantityDto {
  @IsString()
  inventoryItemId: string;
}

export class GiveItemDto extends SellItemDto {
  @IsString()
  toCharacterId: string;
}

export class GiveGoldDto {
  @IsString()
  toCharacterId: string;

  @IsInt({ message: 'El oro debe ser un número entero.' })
  @Min(1, { message: 'Da al menos 1 de oro.' })
  @Max(1_000_000, { message: 'De una vez, como mucho un millón de oro.' })
  amount: number;
}

export class CraftDto {
  @IsString() @IsValidContentId('recipes')
  recipeId: string;
}

export class DiscardItemDto extends QuantityDto {}

/** Un objeto y cuántos, en un botín o en la recompensa de una misión */
export class ItemAmountDto {
  @IsString() @IsValidContentId('items')
  itemId: string;

  @IsInt({ message: 'La cantidad debe ser un número entero.' })
  @Min(1, { message: 'La cantidad debe ser al menos 1.' })
  @Max(99, { message: 'De una vez, como mucho 99 unidades.' })
  quantity: number;
}

class LootShareDto {
  @IsString()
  characterId: string;

  @IsInt({ message: 'El oro debe ser un número entero.' })
  @Min(0, { message: 'El oro no puede ser negativo.' })
  gold: number;

  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => ItemAmountDto)
  items: ItemAmountDto[];
}

export class DistributeLootDto {
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => LootShareDto)
  shares: LootShareDto[];
}
