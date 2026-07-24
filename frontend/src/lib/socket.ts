import { io, Socket } from 'socket.io-client';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:3001';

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
