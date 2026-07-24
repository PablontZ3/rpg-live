import { IsInt, IsOptional } from 'class-validator';

/** Usado por el DM para editar estadísticas de cualquier personaje */
export class UpdateStatsDto {
  @IsOptional() @IsInt() str?: number;
  @IsOptional() @IsInt() dex?: number;
  @IsOptional() @IsInt() con?: number;
  @IsOptional() @IsInt() int?: number;
  @IsOptional() @IsInt() wis?: number;
  @IsOptional() @IsInt() cha?: number;
  @IsOptional() @IsInt() spd?: number;
  @IsOptional() @IsInt() currentHp?: number;
  @IsOptional() @IsInt() currentMp?: number;
}
