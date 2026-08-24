import { IsBoolean, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { IsValidContentId } from '../../common/validators/is-valid-content-id.validator';

/**
 * El máster da un objeto a un personaje. Siempre por `itemId`, referencia al
 * catálogo de content/items.json — ya no se admiten objetos improvisados
 * desde la interfaz. Si hace falta un objeto nuevo, se añade al JSON.
 */
export class GrantItemDto {
  @IsString()
  @IsValidContentId('items')
  itemId: string;

  @IsOptional() @IsInt() @Min(1)
  quantity?: number;
}

export class AdjustHpDto {
  @IsInt()
  delta: number; // negativo daña, positivo cura
}

export class EquipItemDto {
  @IsOptional()
  @IsString()
  slot?: string | null;
}

export class AdjustResourceDto {
  @IsInt()
  delta: number; // negativo resta, positivo suma
}
