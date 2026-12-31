import { Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import { KeyLock } from './key-lock';

/**
 * GameLockService
 * ---------------------------------------------------------------------------
 * Con varios jugadores, dos acciones pueden llegar en el mismo instante. Casi
 * todas leen el estado, deciden y escriben: si se mezclan, se ataca dos veces en
 * un turno, se salta el de otro o se pierde vida y XP. Aquí se ponen en fila.
 *
 * Se pide en la entrada (gateway, controlador o método público de
 * CampaignsService), nunca en los servicios de dentro: no es reentrante.
 */
@Injectable()
export class GameLockService {
  private readonly lock = new KeyLock();

  constructor(private readonly access: AccessService) {}

  /** Todo lo que cambia una campaña o su combate */
  campaign<T>(campaignId: string, action: () => Promise<T>): Promise<T> {
    return this.lock.run([`campaign:${campaignId}`], action);
  }

  /** Lo que una campaña apunta en la crónica: en el mundo público otra puede estar apuntando a la vez lo contrario */
  chronicle<T>(campaignId: string, action: () => Promise<T>): Promise<T> {
    return this.lock.run([`campaign:${campaignId}`, 'chronicle'], action);
  }

  /** Elegir rama: que no se una a otra mientras tanto */
  branches<T>(action: () => Promise<T>): Promise<T> {
    return this.lock.run(['chronicle'], action);
  }

  /**
   * Lo que cambia a unos personajes. Como pueden jugar en varias campañas, se
   * espera también a lo que esté pasando en cualquiera de ellas.
   */
  async characters<T>(characterIds: string[], action: () => Promise<T>, campaignId?: string): Promise<T> {
    const campaigns = (await Promise.all(characterIds.map((id) => this.access.campaignsOfCharacter(id)))).flat().map((c) => c.id);
    if (campaignId) campaigns.push(campaignId);
    return this.lock.run([...characterIds.map((id) => `character:${id}`), ...campaigns.map((id) => `campaign:${id}`)], action);
  }
}
