import { Injectable } from '@nestjs/common';
import { ContentService } from '../content/content.service';
import { Position, Whereabouts, World, battleSeed } from './world.rules';

/** Las columnas con la posición, iguales en `Campaign` y en `Combat` */
export interface StoredPosition { worldX: number | null; worldY: number | null; worldZ: number }
export const storedPosition = ({ x, y, z }: Position) => ({ worldX: x, worldY: y, worldZ: z });
export const readPosition = ({ worldX, worldY, worldZ }: StoredPosition): Position | null =>
  worldX === null || worldY === null ? null : { x: worldX, y: worldY, z: worldZ };

/** El mundo en el que se juega. Hoy hay uno: el primero de content/world.json */
@Injectable()
export class WorldService {
  private built?: World;

  constructor(private readonly content: ContentService) {}

  /** Desplegar las casillas cuesta: se hace una vez, la primera que alguien lo pide */
  get world(): World {
    const [data] = this.content.findAll('world');
    if (this.built?.data !== data) this.built = new World(data);
    return this.built!;
  }

  /** null = el máster no ha puesto al grupo en el mapa */
  whereabouts(row: StoredPosition): Whereabouts | null {
    const at = readPosition(row);
    return at && this.world.describe(at);
  }

  battleSeed(at: Position): string {
    return battleSeed(this.world.data.id, at);
  }
}
