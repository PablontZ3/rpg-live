import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

const TOO_SHORT = { message: 'La contraseña debe tener al menos 8 caracteres.' };

export class ChangePasswordDto {
  /** Falta si la cuenta todavía no tiene contraseña */
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @IsString()
  @MinLength(8, TOO_SHORT)
  newPassword: string;
}

export class NewRecoveryCodeDto {
  @IsString()
  password: string;
}

export class RecoverPasswordDto {
  @IsEmail({}, { message: 'Escribe un correo válido.' })
  email: string;

  @IsString()
  recoveryCode: string;

  @IsString()
  @MinLength(8, TOO_SHORT)
  newPassword: string;
}
