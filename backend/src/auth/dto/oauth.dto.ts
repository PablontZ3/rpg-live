import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class StartOauthDto {
  /** Pantalla a la que volver después */
  @IsOptional()
  @IsString()
  returnTo?: string;

  /** Añadirla a la cuenta con la que ya se ha entrado, en vez de entrar */
  @IsOptional()
  @IsBoolean()
  link?: boolean;
}

export class CreateOauthAccountDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 40, { message: 'El nombre debe tener entre 1 y 40 caracteres.' })
  displayName: string;
}
