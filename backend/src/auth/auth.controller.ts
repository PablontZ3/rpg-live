import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto, NewRecoveryCodeDto, RecoverPasswordDto } from './dto/password.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Registrar nuevo usuario' })
  @ApiResponse({ status: 201, description: 'Usuario creado exitosamente. Devuelve el token JWT.' })
  @ApiResponse({ status: 400, description: 'Datos inválidos o email ya registrado.' })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  @ApiOperation({ summary: 'Iniciar sesión' })
  @ApiResponse({ status: 200, description: 'Login exitoso. Devuelve el token JWT.' })
  @ApiResponse({ status: 401, description: 'Credenciales inválidas.' })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post('recover')
  @ApiOperation({ summary: 'Poner una contraseña nueva con el código de recuperación' })
  recover(@Body() dto: RecoverPasswordDto) {
    return this.auth.recover(dto);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('account')
  account(@Req() req) {
    return this.auth.account(req.user.sub);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('change-password')
  changePassword(@Req() req, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(req.user.sub, dto);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('recovery-code')
  createRecoveryCode(@Req() req, @Body() dto: NewRecoveryCodeDto) {
    return this.auth.createRecoveryCode(req.user.sub, dto.password);
  }
}
