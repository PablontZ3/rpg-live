import { IsArray, IsUUID, ValidateIf } from 'class-validator';
import { IsName } from '../../common/validators/text';

export class SplitPartyDto {
  /** Quiénes van a la otra escena; vacío = todos vuelven a estar juntos */
  @IsArray()
  @IsUUID(undefined, { each: true })
  userIds: string[];

  /** Cómo se llama la otra escena */
  @ValidateIf((dto) => dto.userIds?.length > 0)
  @IsName(1, 'El nombre de la escena')
  scene?: string;
}
