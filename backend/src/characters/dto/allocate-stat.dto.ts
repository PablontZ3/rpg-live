import { IsString, IsInt, Min, Max, IsIn } from 'class-validator';

export class AllocateStatDto {
  @IsString()
  @IsIn(['str', 'dex', 'con', 'int', 'wis', 'cha', 'spd'], {
    message: 'El stat debe ser uno de: str, dex, con, int, wis, cha, spd',
  })
  stat: 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha' | 'spd';

  @IsInt()
  @Min(1, { message: 'Debes asignar al menos 1 punto' })
  @Max(10, { message: 'No puedes asignar más de 10 puntos a la vez' })
  amount: number;
}
