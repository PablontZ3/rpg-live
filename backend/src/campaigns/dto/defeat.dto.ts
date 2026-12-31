import { IsInt, IsNotEmpty, IsNumber, IsString, Max, MaxLength, Min } from 'class-validator';
import { MAX_DEFEAT_DAYS } from '../defeat.rules';

export class ResolveDefeatDto {
  @IsString()
  defeatId: string; // de content/defeats.json

  @IsString()
  @IsNotEmpty({ message: 'Escribe qué les cuentas a los jugadores.' })
  @MaxLength(2000)
  text: string;

  @IsInt()
  @Min(0)
  @Max(MAX_DEFEAT_DAYS, { message: `No puedes dejar pasar más de ${MAX_DEFEAT_DAYS} días de una vez.` })
  days: number;

  /** Qué parte de su oro pierde cada uno, de 0 a 1 */
  @IsNumber()
  @Min(0)
  @Max(1)
  goldLoss: number;
}
