import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Usado por el DM para editar estadísticas de cualquier personaje */
export class UpdateStatsDto {
  @IsOptional() @IsInt() @Min(1) @Max(100) str?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) dex?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) con?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) int?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) wis?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) cha?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) spd?: number;
  @IsOptional() @IsInt() @Min(0) currentHp?: number;
  @IsOptional() @IsInt() @Min(0) currentMp?: number;
}
