import { Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

export interface JwtPayload {
  sub: string; // userId
  role: 'PLAYER' | 'MASTER';
  displayName: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('Ese email ya está registrado.');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user
      .create({ data: { email: dto.email, passwordHash, displayName: dto.displayName, role: 'PLAYER' } })
      .catch((error) => {
        // Un doble toque llega aquí dos veces antes de que exista el primero
        if (error?.code === 'P2002') throw new ConflictException('Ese email ya está registrado.');
        throw error;
      });
    return this.buildToken(user.id, user.role as 'PLAYER' | 'MASTER', user.displayName);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) throw new UnauthorizedException('Credenciales inválidas.');

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Credenciales inválidas.');

    return this.buildToken(user.id, user.role as 'PLAYER' | 'MASTER', user.displayName);
  }

  /** Token de un solo uso, sin usuario asociado, para la Pantalla General (solo lectura) */
  issueSpectatorToken(campaignCode: string) {
    return this.jwt.sign(
      { spectator: true, campaignCode },
      { expiresIn: '12h' },
    );
  }

  /** Genera un nuevo token JWT con el payload especificado (para auto-upgrade de role) */
  generateToken(userId: string, role: 'PLAYER' | 'MASTER', displayName: string): string {
    const payload: JwtPayload = { sub: userId, role, displayName };
    return this.jwt.sign(payload);
  }

  private buildToken(userId: string, role: 'PLAYER' | 'MASTER', displayName: string) {
    const payload: JwtPayload = { sub: userId, role, displayName };
    return { accessToken: this.jwt.sign(payload), user: payload };
  }
}
