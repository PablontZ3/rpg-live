import { Injectable, Logger, OnModuleInit, NotFoundException } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { skillProblems } from '../combat/combat.skills';
import { backgroundProblems } from '../characters/background.rules';
import { originProblems } from '../characters/origin.rules';
import { iconProblems } from './icons.rules';
import { NPC_PORTRAIT, customizationProblems } from '../characters/customization.rules';
import { economyProblems } from '../economy/economy.rules';
import { lootProblems } from '../economy/loot.rules';
import { adventureProblems, companionProblems, withSequels } from './adventures.rules';
import { defeatProblems } from '../campaigns/defeat.rules';
import { habitatProblems } from '../campaigns/encounter.rules';
import { voiceProblems } from './voices.rules';
import { mapgenProblems } from '../combat/combat.mapgen';
import { chronicleProblems } from '../world/chronicle.rules';
import { calendarProblems } from '../world/calendar.rules';
import { siteProblems } from '../world/sites.rules';
import { travelProblems } from '../world/travel.rules';
import { worldProblems } from '../world/world.rules';
import { contentCheckProblem, edgeProblems } from '../dice/proficiency.rules';
import { mapProblems, terrainKindProblems } from '../combat/combat.terrain';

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

export type ContentType = 'races' | 'classes' | 'backgrounds' | 'enemies' | 'items' | 'skills' | 'status_effects' | 'shops' | 'recipes' | 'loot' | 'customization' | 'icons' | 'adventures' | 'companions' | 'voices' | 'terrain' | 'maps' | 'zones' | 'places' | 'floors' | 'world' | 'origins' | 'faiths' | 'figures' | 'outcomes' | 'calendar' | 'travel_events' | 'sites' | 'markets' | 'defeats' | 'proficiencies';

const FILES: Record<ContentType, string> = {
  races: 'races.json',
  classes: 'classes.json',
  backgrounds: 'backgrounds.json',
  enemies: 'enemies.json',
  items: 'items.json',
  skills: 'skills.json',
  status_effects: 'status_effects.json',
  shops: 'shops.json',
  recipes: 'recipes.json',
  loot: 'loot.json',
  customization: 'customization.json',
  icons: 'icons.json',
  adventures: 'adventures.json',
  companions: 'companions.json',
  voices: 'voices.json',
  terrain: 'terrain.json',
  maps: 'maps.json',
  zones: 'zones.json',
  places: 'places.json',
  floors: 'floors.json',
  world: 'world.json',
  origins: 'origins.json',
  faiths: 'faiths.json',
  figures: 'figures.json',
  outcomes: 'outcomes.json',
  calendar: 'calendar.json',
  travel_events: 'travel_events.json',
  sites: 'sites.json',
  markets: 'markets.json',
  defeats: 'defeats.json',
  proficiencies: 'proficiencies.json',
};

@Injectable()
export class ContentService implements OnModuleInit {
  private readonly logger = new Logger(ContentService.name);
  private indexes: Record<ContentType, Map<string, any>> = {
    races: new Map(),
    classes: new Map(),
    backgrounds: new Map(),
    enemies: new Map(),
    items: new Map(),
    skills: new Map(),
    status_effects: new Map(),
    shops: new Map(),
    recipes: new Map(),
    loot: new Map(),
    customization: new Map(),
    icons: new Map(),
    adventures: new Map(),
    companions: new Map(),
    voices: new Map(),
    terrain: new Map(),
    maps: new Map(),
    zones: new Map(),
    places: new Map(),
    floors: new Map(),
    world: new Map(),
    origins: new Map(),
    faiths: new Map(),
    figures: new Map(),
    outcomes: new Map(),
    calendar: new Map(),
    travel_events: new Map(),
    sites: new Map(),
    markets: new Map(),
    defeats: new Map(),
    proficiencies: new Map(),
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
    for (const background of this.findAll('backgrounds')) {
      for (const problem of backgroundProblems(background, (id) => this.indexes.items.get(id))) {
        this.logger.warn(`backgrounds.json, "${background.id}": ${problem}`);
      }
    }
    const owners = new Set([NPC_PORTRAIT, ...this.indexes.classes.keys(), ...this.indexes.races.keys()]);
    for (const option of this.findAll('customization')) {
      for (const problem of customizationProblems(option, (id) => owners.has(id))) {
        this.logger.warn(`customization.json, "${option.id}": ${problem}`);
      }
    }
    for (const [file, sources] of [['backgrounds.json', this.findAll('backgrounds')], ['customization.json', this.findAll('customization')]] as const) {
      for (const source of sources) for (const problem of edgeProblems(source, (id) => this.indexes.proficiencies.has(id))) this.logger.warn(`${file}, "${source.id}": ${problem}`);
    }
    for (const { id, opposedBy } of this.findAll('proficiencies')) if (opposedBy && !this.indexes.proficiencies.has(opposedBy)) this.logger.warn(`proficiencies.json, "${id}": no existe la pericia "${opposedBy}" de \`opposedBy\``);
    for (const type of ['adventures', 'travel_events', 'defeats'] as const) {
      for (const { id, check, scenes } of this.findAll(type)) {
        for (const written of [check, ...(scenes ?? []).map((s: any) => s.check)].filter(Boolean)) {
          const problem = contentCheckProblem(written, this.findAll('proficiencies'));
          if (problem) this.logger.warn(`${FILES[type]}, "${id}": ${problem}`);
        }
      }
    }
    const known = { territories: this.findAll('world').flatMap((w) => w.territories.map((t: any) => t.id)), races: [...this.indexes.races.keys()] };
    for (const problem of originProblems(this.findAll('origins'), this.findAll('faiths'), known)) this.logger.warn(problem);
    for (const problem of iconProblems(this.findAll('icons'), this.findAll('enemies'))) this.logger.warn(problem);
    for (const problem of habitatProblems(this.findAll('enemies'), this.findAll('zones'), this.findAll('places'))) this.logger.warn(problem);
    const economy = { items: this.findAll('items'), shops: this.findAll('shops'), markets: this.findAll('markets'), recipes: this.findAll('recipes'), classes: this.findAll('classes') };
    for (const problem of economyProblems(economy)) this.logger.warn(problem);
    for (const problem of siteProblems({ sites: this.findAll('sites'), worlds: this.findAll('world'), shops: economy.shops, markets: economy.markets })) this.logger.warn(problem);
    for (const problem of lootProblems(this.findAll('loot'), this.findAll('enemies'), this.findAll('items'))) this.logger.warn(problem);
    for (const problem of adventureProblems(this.findAll('adventures'), { enemies: this.findAll('enemies'), customization: this.findAll('customization'), voices: this.findAll('voices'), terrain: this.findAll('terrain'), zones: this.findAll('zones'), places: this.findAll('places'), floors: this.findAll('floors'), ...economy })) this.logger.warn(problem);
    for (const problem of companionProblems(this.findAll('companions'), this.findAll('customization'), this.findAll('voices'))) this.logger.warn(problem);
    for (const problem of voiceProblems(this.findAll('voices'), this.findAll('enemies').map((e) => e.category))) this.logger.warn(problem);
    for (const problem of [...terrainKindProblems(this.findAll('terrain')), ...mapProblems(this.findAll('maps'), this.findAll('terrain')), ...mapgenProblems(this.findAll('zones'), this.findAll('places'), this.findAll('terrain')), ...worldProblems(this.findAll('world'), this.findAll('zones').map((z) => z.id))]) this.logger.warn(problem);
    for (const problem of chronicleProblems({ worlds: this.findAll('world'), figures: this.findAll('figures'), outcomes: this.findAll('outcomes') }, this.findAll('adventures'))) this.logger.warn(problem);
    for (const problem of [...calendarProblems(this.findAll('calendar')), ...travelProblems(this.findAll('travel_events'), this.findAll('zones').map((z) => z.id), this.findAll('enemies').map((e) => e.category), this.findAll('places').map((p) => p.id), this.findAll('enemies').map((e) => e.id))]) this.logger.warn(problem);
    for (const problem of defeatProblems(this.findAll('defeats'), this.findAll('enemies').map((e) => e.category), this.findAll('zones').map((z) => z.id), this.findAll('places').map((p) => p.id))) this.logger.warn(problem);
    for (const type of ['maps', 'zones', 'places'] as const) {
      for (const { id, floor } of this.findAll(type)) if (floor && !this.indexes.floors.has(floor)) this.logger.warn(`${FILES[type]}, "${id}": no existe el suelo "${floor}"`);
    }
    for (const enemy of this.findAll('enemies')) {
      for (const id of enemy.ignoresTerrain ?? []) if (!this.indexes.terrain.has(id)) this.logger.warn(`enemies.json, "${enemy.id}": no existe el terreno "${id}"`);
    }
  }

  private load(type: ContentType) {
    const path = join(process.cwd(), 'content', FILES[type]);
    const raw = readFileSync(path, 'utf-8');
    const items: any[] = type === 'adventures' ? withSequels(JSON.parse(raw)) : JSON.parse(raw);
    const map = new Map<string, any>();
    for (const item of items) {
      if (map.has(item.id)) this.logger.warn(`${FILES[type]}: el id "${item.id}" está repetido y solo vale el último`);
      map.set(item.id, item);
    }
    this.indexes[type] = map;
  }

  /** `type` puede venir de la dirección, así que hay que mirar que exista */
  private indexOf(type: ContentType): Map<string, any> {
    if (!Object.keys(FILES).includes(type)) throw new NotFoundException('No existe ese tipo de contenido.');
    return this.indexes[type];
  }

  findAll(type: ContentType): any[] {
    return Array.from(this.indexOf(type).values());
  }

  findById(type: ContentType, id: string): any {
    const item = this.indexOf(type).get(id);
    if (!item) throw new NotFoundException(`No existe contenido "${id}" de tipo "${type}"`);
    return item;
  }

  /** Recarga el contenido en caliente (útil si el DM edita JSON desde un panel en el futuro) */
  reload() {
    this.onModuleInit();
  }
}
