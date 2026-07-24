import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import { RoomService } from './room.service';

/**
 * authenticateAndJoinRoom
 * ---------------------------------------------------------------------------
 * Cada namespace de Socket.IO (/, /combat, /chat, /dice, /narrative, /lobby)
 * mantiene sus propias "rooms" — unirse a una room en un namespace NO une al
 * socket a la room del mismo nombre en otro namespace, aunque sea la misma
 * conexión del mismo usuario. Por eso cada gateway namespaced debe unir su
 * propio socket a `campaign:<code>` (y a la room privada del máster si aplica)
 * en el momento de conectar, leyendo el token y el código de campaña que el
 * cliente manda en `socket.handshake.auth` (ver lib/socket.ts en el frontend).
 *
 * Sin esto, un evento como "set_ready" SÍ llega al servidor y SÍ actualiza la
 * base de datos, pero el broadcast de vuelta (`lobby_updated`) no lo recibe
 * nadie porque ningún socket está realmente en esa room en ese namespace —
 * la UI parece "no reaccionar" aunque el cambio sí se guardó.
 */
export function authenticateAndJoinRoom(jwt: JwtService, rooms: RoomService, client: Socket): void {
  const token = client.handshake.auth?.token as string | undefined;
  const campaignCode = client.handshake.auth?.campaignCode as string | undefined;

  if (!token || !campaignCode) {
    // Namespaces que no necesitan campaña (no debería ocurrir en este proyecto,
    // pero no rompemos la conexión por si acaso).
    return;
  }

  try {
    const payload = jwt.verify(token);
    client.data.user = payload;
    client.data.campaignCode = campaignCode;
    client.data.isSpectator = !!payload.spectator;

    client.join(rooms.campaignRoom(campaignCode));
    if (payload.role === 'MASTER') {
      client.join(rooms.masterPrivateRoom(campaignCode));
    }
  } catch {
    client.emit('error', { message: 'Token inválido o expirado, no se pudo unir a la sala.' });
    client.disconnect(true);
  }
}
