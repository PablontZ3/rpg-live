import { Injectable } from '@nestjs/common';
import { Server, Socket } from 'socket.io';

/** Nombres de room consistentes para toda la app: una fuente de verdad. */
@Injectable()
export class RoomService {
  private server?: Server;

  /** El gateway raíz entrega aquí el servidor, para poder alcanzar todos los namespaces */
  attach(server: Server) {
    this.server = server;
  }

  campaignRoom(code: string) {
    return `campaign:${code}`;
  }
  combatRoom(combatId: string) {
    return `combat:${combatId}`;
  }
  masterPrivateRoom(code: string) {
    return `campaign:${code}:master`;
  }

  /**
   * Un jugador abre los sockets ANTES de unirse (la página ya muestra el
   * formulario). Al unirse de verdad, sus sockets entran en la sala sin que
   * tenga que recargar.
   */
  admitUser(code: string, userId: string) {
    for (const socket of this.socketsOf(code, userId)) {
      if (socket.data.campaignCode === code) continue;
      socket.join(this.campaignRoom(code));
      socket.data.campaignCode = code;
      if (socket.nsp.name === '/') {
        socket.nsp.to(this.campaignRoom(code)).emit('presence_update', {
          event: 'joined',
          displayName: socket.data.user.displayName,
          role: 'PLAYER',
        });
      }
    }
  }

  /** Expulsado o se ha ido: deja de recibir lo que pasa en la partida */
  evictUser(code: string, userId: string) {
    for (const socket of this.socketsOf(code, userId)) {
      socket.leave(this.campaignRoom(code));
      socket.leave(this.masterPrivateRoom(code));
      socket.data.campaignCode = undefined;
    }
  }

  private socketsOf(code: string, userId: string): Socket[] {
    if (!this.server) return [];
    return [...this.server._nsps.values()]
      .flatMap((nsp) => [...nsp.sockets.values()])
      .filter((s) => s.data.requestedCode === code && s.data.user?.sub === userId);
  }
}
