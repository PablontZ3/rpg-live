import { Injectable } from '@nestjs/common';

/** Nombres de room consistentes para toda la app: una fuente de verdad. */
@Injectable()
export class RoomService {
  campaignRoom(code: string) {
    return `campaign:${code}`;
  }
  combatRoom(combatId: string) {
    return `combat:${combatId}`;
  }
  masterPrivateRoom(code: string) {
    return `campaign:${code}:master`;
  }
}
