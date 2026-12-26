import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { IsValidContentId } from '../common/validators/is-valid-content-id.validator';

class QuantityDto {
  @IsOptional()
  @IsInt({ message: 'La cantidad debe ser un número entero.' })
  @Min(1, { message: 'La cantidad debe ser al menos 1.' })
  @Max(99, { message: 'De una vez, como mucho 99 unidades.' })
  quantity?: number;
}

export class SetShopDto {
  // null = cerrar
  @IsOptional() @IsString() @IsValidContentId('shops')
  shopId?: string | null;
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

export class CraftDto {
  @IsString() @IsValidContentId('recipes')
  recipeId: string;
}

export class DiscardItemDto extends QuantityDto {}
