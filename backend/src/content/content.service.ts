import { Injectable, Logger, OnModuleInit, NotFoundException } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { skillProblems } from '../combat/combat.skills';

/**
 * ContentService
 * ---------------------------------------------------------------------------
 * Punto único de acceso al contenido "de diseño" del juego (razas, clases,
 * enemigos, objetos, habilidades, estados alterados). Todo vive como JSON en
 * /content y se carga una vez al arrancar, indexado por `id`.
 *
 * Por qué así: el requisito pide poder añadir clases, razas, enemigos,
 * objetos y habilidades "sin modificar el núcleo del sistema". Si el motor
 * de combate consultara este servicio (en vez de tener ifs por nombre de
 * clase/raza esparcidos), añadir contenido nuevo es solo editar el JSON.
 */

export type ContentType = 'races' | 'classes' | 'enemies' | 'items' | 'skills' | 'status_effects';

const FILES: Record<ContentType, string> = {
  races: 'races.json',
  classes: 'classes.json',
  enemies: 'enemies.json',
  items: 'items.json',
  skills: 'skills.json',
  status_effects: 'status_effects.json',
};

@Injectable()
export class ContentService implements OnModuleInit {
  private readonly logger = new Logger(ContentService.name);
  private indexes: Record<ContentType, Map<string, any>> = {
    races: new Map(),
    classes: new Map(),
    enemies: new Map(),
    items: new Map(),
    skills: new Map(),
    status_effects: new Map(),
  };

  onModuleInit() {
    for (const type of Object.keys(FILES) as ContentType[]) {
      this.load(type);
    }
    this.warnAboutMistakes();
  }

  /** Avisa al arrancar de los errores típicos al editar los JSON a mano, sin impedir que arranque */
  private warnAboutMistakes() {
    for (const skill of this.findAll('skills')) {
      for (const problem of skillProblems(skill, (type, id) => this.indexes[type].has(id))) {
        this.logger.warn(`skills.json, "${skill.id}": ${problem}`);
      }
    }
    const checkSkills = (file: string, owner: string, ids: string[]) => {
      for (const id of ids) {
        if (!this.indexes.skills.has(id)) this.logger.warn(`${file}, "${owner}": no existe la habilidad "${id}"`);
      }
    };
    for (const enemy of this.findAll('enemies')) checkSkills('enemies.json', enemy.id, enemy.skills ?? []);
    for (const klass of this.findAll('classes')) {
      const tiers = Object.values(klass.skillTiers ?? {}).flat() as string[];
      checkSkills('classes.json', klass.id, [...(klass.startingSkills ?? []), ...tiers]);
    }
  }

  private load(type: ContentType) {
    const path = join(process.cwd(), 'content', FILES[type]);
    const raw = readFileSync(path, 'utf-8');
    const items: any[] = JSON.parse(raw);
    const map = new Map<string, any>();
    for (const item of items) map.set(item.id, item);
    this.indexes[type] = map;
  }

  findAll(type: ContentType): any[] {
    return Array.from(this.indexes[type].values());
  }

  findById(type: ContentType, id: string): any {
    const item = this.indexes[type].get(id);
    if (!item) throw new NotFoundException(`No existe contenido "${id}" de tipo "${type}"`);
    return item;
  }

  /** Recarga el contenido en caliente (útil si el DM edita JSON desde un panel en el futuro) */
  reload() {
    this.onModuleInit();
  }
}
