import { IsOptional, IsString } from 'class-validator';

export class UseItemDto {
  @IsOptional()
  @IsString()
  targetId?: string; // id del compañero caído o del enemigo, si el objeto necesita objetivo
}
