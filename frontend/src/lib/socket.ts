import { io, Socket } from 'socket.io-client';
import { SOCKET_URL } from './server';

// Un socket por namespace. Todos comparten el mismo token de auth y el mismo
// código de campaña en el handshake — cada namespace gateway usa ese código
// para unir el socket a su room en cuanto conecta (ver
// backend/src/realtime/socket-auth.util.ts).
export function createNamespaceSocket(
  namespace: '' | '/combat' | '/chat' | '/dice' | '/narrative' | '/lobby',
  token: string,
  campaignCode: string,
): Socket {
  return io(`${SOCKET_URL}${namespace}`, {
    auth: { token, campaignCode },
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
  });
}
