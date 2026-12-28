import { IsEmail, IsString, Matches, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterDto {
  @ApiProperty({
    description: 'Email del usuario',
    example: 'jugador@example.com'
  })
  @IsEmail({}, { message: 'Escribe un correo válido.' })
  email: string;

  @ApiProperty({
    description: 'Contraseña (mínimo 8 caracteres)',
    example: 'password123',
    minLength: 8
  })
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  password: string;

  @ApiProperty({
    description: 'Nombre de visualización del usuario',
    example: 'Aragorn el Aventurero'
  })
  @IsString()
  @Matches(/\S/, { message: 'Escribe tu nombre.' })
  displayName: string;
}
