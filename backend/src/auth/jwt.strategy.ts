import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtPayload } from './auth.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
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
    // Lo que se devuelve aquí queda disponible como `req.user`
    return payload;
  }
}
