import { HttpException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import { AccessService, CampaignRole } from '../access/access.service';
import { badInputMessage } from '../common/bad-input';
import { RoomService } from './room.service';

/**
 * joinCampaignRooms
 * ---------------------------------------------------------------------------
 * Mete el socket en la sala SOLO si su usuario participa en esa campaña, y en
 * la sala privada del máster solo si es el máster de ESA campaña. El token de
 * espectador (Pantalla General) vale únicamente para la campaña para la que se
 * emitió.
 *
 * `client.data.campaignCode` queda definido solo si se le ha dejado entrar;
 * `requestedCode` guarda la campaña que pidió, por si se une más tarde (ver
 * RoomService.admitUser).
 */
export async function joinCampaignRooms(
  access: AccessService,
  rooms: RoomService,
  client: Socket,
  payload: any,
  campaignCode: string,
  options: { spectators: boolean } = { spectators: true },
): Promise<CampaignRole | 'SPECTATOR'> {
  client.data.user = payload;
  client.data.requestedCode = campaignCode;
  client.data.isSpectator = !!payload.spectator;

  let role: CampaignRole | 'SPECTATOR';
  if (payload.spectator) {
    role = options.spectators && payload.campaignCode === campaignCode ? 'SPECTATOR' : null;
  } else {
    role = await access.campaignRole(campaignCode, payload.sub);
  }
  if (!role) return null;

  client.data.campaignCode = campaignCode;
  await client.join(rooms.campaignRoom(campaignCode));
  if (role === 'MASTER') await client.join(rooms.masterPrivateRoom(campaignCode));
  return role;
}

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
export async function authenticateAndJoinRoom(
  jwt: JwtService,
  access: AccessService,
  rooms: RoomService,
  client: Socket,
  options?: { spectators: boolean },
): Promise<void> {
  const token = client.handshake.auth?.token as string | undefined;
  const campaignCode = client.handshake.auth?.campaignCode as string | undefined;

  if (!token || !campaignCode) {
    // El lobby general conecta sin campaña: solo escucha `campaign_list_updated`
    return;
  }

  let payload: any;
  try {
    payload = jwt.verify(token);
  } catch {
    client.emit('session_expired'); // la web vuelve al inicio de sesión
    client.disconnect(true);
    return;
  }

  try {
    await joinCampaignRooms(access, rooms, client, payload, campaignCode, options);
  } catch (error) {
    emitSocketError(client, error);
  }
}

function emitSocketError(client: Socket, error: unknown) {
  if (!(error instanceof HttpException)) console.error('[Socket] Error:', error);
  const message = error instanceof HttpException ? error.message : badInputMessage(error) ?? 'No se pudo realizar esa acción.';
  client.emit('exception', { message });
}

/** Ejecuta una acción de socket; si falla, avisa solo a quien la intentó con el motivo */
export async function runForClient<T>(client: Socket, action: () => Promise<T>): Promise<T | undefined> {
  try {
    return await action();
  } catch (error) {
    emitSocketError(client, error);
    return undefined;
  }
}
