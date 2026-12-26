import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';

/**
 * WsJwtGuard
 * ---------------------------------------------------------------------------
 * Equivalente a AuthGuard('jwt') pero para gateways de Socket.IO. El cliente
 * manda el token en `socket.handshake.auth.token` al conectar (no en headers,
 * que no siempre son configurables en el cliente de socket.io-client).
 * Deja el payload decodificado en `client.data.user` para que el resto de
 * handlers del gateway lo usen sin volver a verificar el token.
 */
@Injectable()
export class WsJwtGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const client: Socket = context.switchToWs().getClient();
    const token = client.handshake.auth?.token as string | undefined;
    if (!token) throw new UnauthorizedException('Falta token de autenticación.');

    let payload: any;
    try {
      payload = this.jwt.verify(token);
    } catch {
      throw new UnauthorizedException('Token inválido o expirado.');
    }
    // El token de espectador (Pantalla General) es de solo lectura
    if (!payload.sub) throw new UnauthorizedException('Este token no permite realizar acciones.');
    client.data.user = payload;
    return true;
  }
}
