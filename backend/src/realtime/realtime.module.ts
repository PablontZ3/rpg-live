import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { WsJwtGuard } from './ws-jwt.guard';
import { RoomService } from './room.service';
import { PresenceGateway } from './presence.gateway';
import { PrismaService } from '../prisma.service';
import { AccessService } from '../access/access.service';
import { GameLockService } from './game-lock.service';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({ secret: process.env.JWT_SECRET, signOptions: { expiresIn: '7d' } }),
    }),
  ],
  providers: [WsJwtGuard, RoomService, PresenceGateway, AccessService, GameLockService, PrismaService],
  // JwtModule debe exportarse también: WsJwtGuard depende de JwtService, y al
  // usarse @UseGuards(WsJwtGuard) en otros módulos (DiceModule, ChatModule...)
  // Nest resuelve las dependencias del guard en el contexto de ESE módulo, no
  // solo el guard en sí. Como RealtimeModule es @Global(), reexportar
  // JwtModule hace que JwtService también quede disponible en todas partes.
  exports: [WsJwtGuard, RoomService, AccessService, GameLockService, JwtModule],
})
export class RealtimeModule {}
