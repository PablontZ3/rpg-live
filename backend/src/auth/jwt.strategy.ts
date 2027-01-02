import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma.service';
import { JwtPayload } from './auth.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET,
    });
  }

  async validate(payload: JwtPayload) {
    // El token de espectador de la Pantalla General va sin usuario: solo sirve
    // para los sockets, nunca para la API.
    if (!payload.sub) throw new UnauthorizedException('Token sin usuario.');
    // Un token sigue siendo válido aunque su cuenta ya no exista (se borró la base): hay que volver a entrar
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, select: { role: true } });
    if (!user) throw new UnauthorizedException('Tu cuenta ya no existe. Entra otra vez.');
    // Lo que se devuelve aquí queda disponible como `req.user`
    // El papel es el de la base y no el del token: quien crea su primera campaña en un dispositivo sigue entrado como jugador en los demás
    return { ...payload, role: user.role };
  }
}
