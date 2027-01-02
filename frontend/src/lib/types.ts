// Tipos compartidos entre las 3 interfaces del cliente.
// Reflejan (de forma simplificada) los modelos del backend/prisma/schema.prisma.

import type { SceneMap } from './terrain';

export type Role = 'PLAYER' | 'MASTER' | 'SCREEN';

export interface AuthPayload {
  accessToken: string;
  user: { sub: string; role: 'PLAYER' | 'MASTER'; displayName: string };
}

/** Plataforma con la que se puede entrar (Google, Discord...) */
export interface LoginProvider { id: string; name: string }

export interface Account {
  email: string | null; // las creadas con otra plataforma pueden no tener
  displayName: string;
  hasRecoveryCode: boolean;
  hasPassword: boolean;
  logins: LoginProvider[];
}

/** Cómo ha ido la entrada con otra plataforma */
export type OauthResult = { returnTo: string } & (
  | ({ step: 'enter' } & AuthPayload)
  | { step: 'new'; provider: string; displayName: string; email: string | null; existing: { hasPassword: boolean; logins: string[] } | null }
  | { step: 'linked'; provider: string }
  | { step: 'error'; message: string }
);

export interface CoreStats {
  str: number; dex: number; con: number;
  int: number; wis: number; cha: number; spd: number;
}

/** Origen y fe (content/origins.json y faiths.json), aspecto y personalidad (content/customization.json). Solo los rasgos cambian algo: las tiradas */
export interface CharacterStyle {
  portraitId: string | null;
  colorId: string | null;
  titleId: string | null;
  traitIds: string[];
  originId: string | null;
  faithId: string | null;
  appearance: string;
  backstory: string;
}

export interface Character extends CoreStats {
  id: string;
  name: string;
  raceId: string;
  classId: string;
  backgroundId: string | null; // null = creado antes de que hubiera trasfondos
  appearance: string | null;
  portraitId: string | null;
  colorId: string | null;
  titleId: string | null;
  traitIds: string[];
  originId: string | null; // null = sin decidir
  faithId: string | null;
  learnedProficiencies?: string[]; // pericias en las que ha ganado ventaja al subir de nivel, en orden
  backstory: string | null;
  level: number;
  experience: number;
  unspentStatPoints: number;
  skillPoints: number; // sin gastar
  gold: number;
  currentHp: number;
  currentMp: number;
  posX: number | null;
  posY: number | null;
  armor: number;
  equipment: number;
  isAlive: boolean;
  ownerId?: string;
  maxHp?: number; // solo en los miembros de una campaña
  maxMp?: number;
  modifiers?: CoreStats; // lo que suma cada atributo a una tirada, con el equipo
}

/** Con qué empezaría un personaje (GET /characters/preview) */
export interface StartingState {
  stats: CoreStats;
  hp: number;
  mp: number;
  gold: number;
  inventory: { itemId: string; quantity: number; equippedSlot: string | null }[];
}

/** Qué se eligió con los puntos de cada nivel (GET /characters/:id/points). Nivel 1 = puntos que no dio ningún nivel */
export interface PointHistoryData {
  guessed: boolean;
  levels: { level: number; attributes: string[]; skills: string[]; pendingAttributes: number; pendingSkills: number }[];
}

export interface CampaignMember {
  id: string;
  campaignId: string;
  userId: string;
  characterId: string | null;
  character?: Character | null;
  user?: { displayName: string };
  isReady: boolean;
  kicked: boolean;
  joinedAt: string;
  scene?: string | null; // con el grupo separado, la otra escena; null = la principal
}

export type CampaignVisibility = 'PUBLIC' | 'PRIVATE';

/** Un punto del mapa del mundo. `z`: 0 en la superficie, -1 bajo tierra, 1 en un piso alto */
export interface WorldPosition { x: number; y: number; z: number }

/** Lo que hay donde está el grupo. Lo calcula el servidor (backend/src/world/world.rules.ts) */
export interface Whereabouts extends WorldPosition {
  placeId: string | null;
  about: string | null; // qué tiene de particular ese lugar
  territory: string | null;
  text: string;
  zone: string; // de zones.json
  site: string; // de places.json
}

export interface Journey {
  days: number;
  text: string; // «3 días a pie y 11 días en barco»
  path: [number, number, number][]; // x, y y los días que se llevan al llegar ahí
}

/** Lo que puede pasar por el camino (backend/content/travel_events.json) */
export interface TravelEvent {
  id: string;
  name: string;
  text: string;
  hint?: string;
  check?: { label: string; stat: string; proficiency?: string; difficulty: number; success: string; failure: string };
  fight?: string; // dificultad del combate
  foes?: string[]; // de qué categorías, si se sabe
  enemies?: string[]; // o solo de estos
  site?: { place: string; zone?: string }; // dónde ocurre, si no es donde dice el mapa del mundo
}

/** El viaje que el grupo tiene a medias. Con `daysLeft` 0 ya han llegado, y falta lo que les ha salido al paso */
export interface OpenJourney {
  to: { x: number; y: number };
  name: string;
  daysLeft: number;
  onFoot: boolean;
  rests: boolean;
  encounters: boolean;
  eventId: string | null;
  since: string;
}

/** Una forma de seguir la historia tras perder un combate (backend/content/defeats.json) */
export interface Defeat {
  id: string;
  name: string;
  description: string;
  text: string;
  hint?: string;
  foes?: string[]; // tras qué enemigos encaja; sin decirlo, tras cualquiera
  zones?: string[]; // solo encaja si se luchó en una de estas zonas o de estos sitios
  places?: string[];
  check?: TravelEvent['check'];
  recovery: number; // de 0 a 1, igual que `goldLoss`
  days: number;
  goldLoss: number;
  refuge?: boolean; // despiertan en el pueblo más cercano del mapa
}

/** La última derrota, hasta que se resuelve o empieza otro combate */
export interface OpenDefeat {
  combatId: string;
  foes: string[];
  zone?: string | null; // dónde se luchó, si se sabe
  place?: string | null;
  defeatId: string | null; // null = el máster aún no ha elegido
  since: string;
}

export interface Campaign {
  id: string;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  maxPlayers: number | null;
  visibility: CampaignVisibility;
  isOpen: boolean;
  status: CampaignStatus;
  location: string | null;
  openShopId: string | null; // tienda que el máster tiene abierta
  shopAudience: 'main' | 'apart' | null; // con el grupo separado, en qué escena está; null = en las dos
  members: CampaignMember[];
  position: Whereabouts | null; // dónde está el grupo en el mapa del mundo
  date: string; // qué día es en la partida: «día 12 de primavera de 1150»
  journey?: OpenJourney | null; // el viaje a medias; solo le llega al máster
  sharedWorld: boolean; // en el mundo público, con las hazañas de los demás grupos
  placesKey: string; // al cambiar, hay que volver a pedir los lugares de los másteres
  chronicleSize: number; // hazañas propias y noticias contadas
  branchId: string; // rama del mundo público en la que juega
  marks?: CharacterMark[]; // lo que la historia le ha hecho a cada personaje
  hideEnemyHp: boolean; // los jugadores no ven la vida exacta de los enemigos
}

/** «Maldita», «vuelto niño»: lo pone el máster y no cambia ninguna regla */
export interface CharacterMark {
  id: string;
  characterId: string;
  text: string;
}

export type SubjectKind = 'person' | 'group' | 'place' | 'thing';

/** Una hazaña de la crónica: qué hizo un grupo, a quién le pasó y qué fue */
export interface Deed {
  id: string;
  text: string;
  subjectId: string;
  subjectName: string;
  subjectKind: SubjectKind;
  outcomeId: string; // de outcomes.json
  questId: string | null;
  createdAt: string;
  where: string | null;
  heroes: string[];
  date?: string; // qué día era en la partida; solo en las propias
}

/** La misma, como la ve el máster de cualquier partida de ese mundo */
export interface ChronicleEntry extends Deed {
  isOwn: boolean;
  isTold: boolean;
  isParallel: boolean; // otra partida lo hizo mientras esta jugaba, y no se ha contado: si choca con lo suyo, el mundo se divide
  daysLeft: number; // días de la partida que faltan para que la noticia llegue al grupo
  news: string | null; // como se oye donde están; null si lo hicieron ellos
  knownHere: string[]; // personajes que salen en ella y cuyo jugador está en esta partida
}

export interface Chronicle {
  own: Deed[];
  told: { id: string; text: string; createdAt: string }[];
  ruler: Ruler | null; // de donde está el grupo
  master: { world: ChronicleEntry[]; news: ChronicleEntry[]; meanwhile: { id: string; text: string; where: string | null }[]; rulers: Ruler[]; tree: (WorldTree & { branchId: string }) | null } | null; // solo para el máster. `tree`, si es público
}

/** Quién gobierna un territorio en la rama de la partida. `name` null = nadie, o no se sabe */
export interface Ruler { territory: string; name: string | null; isNew: boolean }

export interface Branch {
  id: string;
  parentId: string | null; // de cuál se separó; null = la línea principal
  name: string;
  /** En qué choca con la de la que salió */
  splits: { subjectName: string; here: string; there: string }[];
  campaigns: number;
}

/** Por dónde va una rama, para quien va a jugar en ella */
export interface BranchStory {
  /** Lo que en otras acabó distinto. `branches`: en cuáles pasó lo otro */
  decisions: { about: string; here: string; others: { text: string; branches: string[] }[] }[];
  story: { id: string; text: string; where: string | null; isOnlyHere: boolean }[]; // de lo más viejo a lo más nuevo
  older: number; // las que no caben, anteriores a esas
  rulers: { territory: string; name: string | null; before: string | null; isNew: boolean }[]; // `before`: el de siempre, si ya no es él
}

/** Las ramas abiertas del mundo público y las últimas que se han unido a otra */
export interface WorldTree {
  branches: Branch[];
  merged: { id: string; subjectName: string; intoId: string; mergedAt: string }[];
}

/** Lo que otra partida ha hecho a la vez y choca con lo que se quiere apuntar */
export interface DeedClash { deedId: string; text: string; said: string; canFollow: boolean }

export interface DeedDraft {
  text: string;
  subjectId?: string;
  subjectName?: string;
  subjectKind?: SubjectKind;
  outcomeId: string;
  placeId?: string;
  characterIds: string[];
  questId?: string;
  rulesId?: string; // territorio que pasa a gobernar
  clash?: 'after' | 'instead';
  clashWith?: string;
}

export interface EnemyInstance {
  id: string;
  enemyId: string;
  displayName: string | null;
  currentHp: number;
  posX: number | null;
  posY: number | null;
  isAlive: boolean;
}

export type CampaignStatus = 'LOBBY' | 'EXPLORATION' | 'COMBAT' | 'PAUSED' | 'FINISHED';

export interface ScreenPlayer {
  name: string;
  displayName: string;
  level: number;
  isAlive: boolean;
  posX: number | null;
  posY: number | null;
  currentHp: number;
  maxHp: number;
  isReady: boolean;
}

export interface ScreenView {
  name: string;
  status: CampaignStatus;
  location: string | null;
  currentTurn: number;
  mapWidth: number;
  mapHeight: number;
  mapShape: 'square' | 'hex';
  players: ScreenPlayer[];
  enemiesAlive: Pick<EnemyInstance, 'id' | 'displayName' | 'currentHp' | 'posX' | 'posY'>[];
  activeCombat: { round: number; turnIndex: number; turnOrder: (string | undefined)[] } | null;
  recentEvents: GameEvent[];
}

export interface GameEvent {
  id: string;
  type: 'NARRATION' | 'DECISION' | 'DICE_ROLL' | 'REWARD' | 'SYSTEM';
  text: string;
  options?: string[] | null;
  resolution?: string | null;
  cancelled?: boolean; // una decisión que el máster ha retirado
  automatic?: boolean; // lo ha escrito el juego: un descanso, un premio, un viaje…
  votes?: Record<string, string> | null; // userId → opción que prefiere
  recipientIds?: string[]; // a quién llegó, con el grupo separado; vacío = a todos
  createdAt: string;
}

export interface DiceRollResult {
  expression: string; // ej. "d20"
  sides: number;
  result: number | string; // texto con el desglose en las tiradas de combate
  visibility: 'all' | 'master_only' | 'player_only';
  rolledBy: string;
  createdAt: string;
  id?: string; // las de combate no lo tienen: salen del registro
  targetName?: string | null; // a qué jugador se la enseñó el máster
}

/** Tirada de atributo que pide el máster */
export interface AbilityCheck {
  id: string;
  label: string;
  stat: string;
  proficiencyId?: string | null; // null = solo el atributo
  edges?: Record<string, 'advantage' | 'disadvantage'> | null; // lo que ha dado el máster a cada personaje
  difficulty: number | null; // null = el máster no la enseña, o es enfrentada y falta alguien por tirar
  opponent?: CheckOpponent | null; // enfrentada: quién tira en contra
  hidden: boolean;
  characterIds: string[];
  recipientIds?: string[]; // qué jugadores la ven; vacío = todos
  isOpen: boolean;
  rolls: { id: string; characterId: string; characterName: string; die: number; otherDie?: number | null; edge?: 'advantage' | 'disadvantage' | null; reason?: string | null; modifier: number; success: boolean }[];
  createdAt: string;
}

/** Sus dados no llegan a los jugadores hasta que han tirado todos */
export interface CheckOpponent {
  name: string;
  proficiencyId: string | null;
  die?: number;
  otherDie?: number | null;
  edge?: 'advantage' | 'disadvantage' | null;
  modifier?: number;
}

/** Un apunte del cuaderno del grupo */
export interface GroupNote {
  id: string;
  userId: string | null;
  author: string;
  text: string;
  createdAt: string;
}

export interface CheckRequest {
  label: string;
  stat: string;
  proficiencyId?: string | null;
  edges?: Record<string, 'advantage' | 'disadvantage'>;
  difficulty?: number;
  opponent?: { name: string; proficiencyId: string | null; bonus: number; edge: 'advantage' | 'disadvantage' | null }; // en vez de `difficulty`
  hidden: boolean;
  secret?: boolean; // solo la ven quienes tiran y el máster
  characterIds: string[];
}

export interface ChatMessage {
  id: string;
  channel: 'GLOBAL' | 'GROUP' | 'COMBAT' | 'MASTER_PRIVATE';
  text: string;
  authorId: string | null;
  characterId: string | null;
  author?: { displayName: string } | null;
  speaker?: string | null; // el máster habla como este personaje
  voiceId?: string | null; // con qué voz se lee; solo viene en los que llegan en directo
  recipientIds?: string[]; // quiénes estaban en esa escena, con el grupo separado; vacío = todos
  recipient?: { displayName: string } | null; // a quién contesta el máster en privado
  character?: { name: string; classId: string; portraitId: string | null; colorId: string | null } | null;
  createdAt: string;
}

export interface NpcInstance {
  id: string;
  name: string;
  description: string | null;
  controlledByMaster: boolean; // en combate: true = sus turnos los juega el máster; false = la IA
  currentHp: number | null; // null = no combate
  maxHp: number | null; // a lo que vuelve con un descanso largo
  portraitId: string | null; // null = la silueta
  voiceId: string | null; // cómo suena, de content/voices.json; null = según el nombre
  weaponDamage: string | null; // dados de su ataque; null = desarmado (1d4)
  accuracy: number;
}

// Tipos para combate
export type CombatStatus = 'PENDING' | 'ACTIVE' | 'FINISHED';

export interface CombatParticipant {
  id: string;
  initiative: number;
  movementLeft: number;
  isAlly?: boolean; // criatura invocada por un jugador
  team?: number | null; // equipo en un combate entre jugadores
  usedMainAction: boolean;
  usedSecondaryAction: boolean;
  guardedById?: string | null; // quién lo protege
  deathSuccesses?: number; // tiradas de salvación mientras está a 0
  deathFailures?: number;
  startHp?: number | null; // vida con la que entró
  leftAs?: 'surrendered' | 'fled' | null; // un enemigo que ya no pelea
  cheeredRound?: number | null; // última ronda en que animó desde el suelo
  posX: number | null;
  posY: number | null;
  currentHp?: number;
  maxHp?: number;
  character?: Character;
  enemy?: EnemyInstance;
  npc?: NpcInstance;
  /** Estados activos con su nombre, listos para mostrar */
  statuses?: { id: string; name: string; remainingTurns: number }[];
}

/** Cómo queda el mapa tras el turno de alguien. Réplica de backend/src/combat/combat-turn.service.ts:TurnStep */
export interface TurnStep {
  participantId: string;
  round: number;
  upTo: number;
  board: Record<string, { hp: number; x: number | null; y: number | null }>;
}

/** Réplica de backend/src/combat/combat.pvp.ts:PvpRules */
export interface PvpRules {
  mode: 'ffa' | 'teams';
  lethal: boolean;
  firstBlood?: boolean; // acaba con la primera herida
  xpPrize: number;
  allowItems: boolean;
}

export type CombatOutcome = 'victory' | 'defeat' | 'pvp' | 'ended';

/** Réplica de backend/src/combat/combat.objectives.ts:Objective */
export interface CombatObjective {
  id: string;
  name: string;
  stat: string | null; // null = sale siempre
  proficiencyId?: string | null;
  difficulty: number | null;
  needed: number;
  done: number;
  posX: number | null; // casilla junto a la que hay que estar; null = cualquiera
  posY: number | null;
}

export interface CombatState {
  id: string;
  status: CombatStatus;
  round: number;
  turnIndex: number;
  participants: CombatParticipant[];
  pvp?: PvpRules | null; // null = contra enemigos
  objectives?: CombatObjective[] | null;
  /** Qué va a ocurrir y al empezar qué ronda */
  countdown?: { event: string; round: number } | null;
  /** Lo que hay en cada casilla (lib/terrain.ts); null = suelo llano */
  terrain?: string[] | null;
  /** Con qué suelo se pinta (id de floors.json) */
  floor?: string | null;
  // Lo último que ha pasado; lib/combatLog.ts lo convierte en frases
  lastAction?: any;
  turnLog?: any[];
  statusLog?: any[];
  /** Criaturas invocadas que se han borrado al acabar el combate: los turnos por enseñar aún las nombran */
  gone?: CombatParticipant[];
}

// Tipos para templates de contenido
export interface EnemyTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  stats: CoreStats;
  baseHp: number;
  aiType: string;
  skills: string[];
}

export interface ItemTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  price?: number;
  sellPrice?: number;
  equipable?: {
    slot: string;
    weaponDamage?: string;
    armorBonus?: number;
    equipmentBonus?: number;
    handedness?: 'one' | 'two';
    weaponCategory?: string;
    range?: number;
    lifeSteal?: number;
    regeneration?: number;
    onWeaponHit?: { statusId: string; duration: number }[];
  };
  usable?: {
    effect: string;
    value?: number;
    statusId?: string;
    duration?: number;
    hpPercent?: number;
    target?: 'ally' | 'fallen_ally' | 'enemy' | 'enemies_in_range';
    range?: number;
    targetCategories?: string[];
  };
  statModifiers?: Partial<CoreStats>;
}

/** Una tienda, suelta o de una ciudad, con lo que vende donde está el grupo ya resuelto por el servidor */
export interface Shop {
  id: string;
  name: string;
  description?: string;
  /** Qué tipo de tienda es, si tiene nombre propio */
  kind: string | null;
  /** Lo que vende y a cuánto, por id de objeto */
  prices: Record<string, number>;
  /** De eso, lo que se hace en la región: sale más barato */
  localIds: string[];
}

/** Las tiendas que puede abrir el máster: las del lugar en el que están y las demás */
export interface ShopsHere {
  place: string | null;
  market: string | null;
  here: Shop[];
  others: Shop[];
}

export interface Recipe {
  id: string;
  itemId: string;
  quantity?: number;
  gold?: number;
  ingredients: { itemId: string; quantity?: number }[];
}

/** Lo que una decisión o una tirada cambia en esa escena o en una posterior */
export interface SceneChange {
  scene: number; // contando desde 1
  note: string; // para el máster
  text?: string; // se añade a lo que se cuenta
  difficulty?: string;
  initiative?: 'party' | 'enemies'; // quién sale con ventaja
  skipEncounter?: boolean;
  withoutLeader?: boolean;
}

export interface Reward {
  xpReward?: number;
  goldReward?: number;
  itemRewards?: { itemId: string; quantity: number }[];
}

/** Alguien de la historia, listo para crearlo como NPC */
export interface AdventureNpc {
  id: string;
  name: string;
  description: string;
  portraitId: string;
  voiceId?: string;
  hp?: number; // sin vida no combate
  weaponDamage?: string;
  accuracy?: number;
}

export interface AdventureScene {
  title: string;
  text: string;
  hint?: string; // solo para el máster
  cast?: string[];
  options?: { label: string; text?: string; changes?: SceneChange[] }[];
  check?: { label: string; stat: string; proficiency?: string; difficulty: number; everyone?: boolean; lifeLost?: number; success: string; failure: string; onSuccess?: SceneChange[]; onFailure?: SceneChange[] };
  quest?: { title: string; description: string; deed?: { text: string; subjectId: string; outcome: string } } & Reward; // `deed`: lo que propone apuntar en la crónica al completarla
  reward?: { text: string } & Reward; // para cada uno de los que están
  shopId?: string;
  encounter?: { difficulty: string; enemies: string[]; leader?: string; leaderName?: string };
  duel?: Pick<PvpRules, 'mode' | 'allowItems' | 'xpPrize'>;
  map?: SceneMap; // dónde se pelea; sin él, en llano
}

export interface Adventure {
  id: string;
  name: string;
  description: string;
  levels: [number, number];
  players?: [number, number]; // para cuántos es, si no vale para cualquiera
  at?: { x: number; y: number }; // dónde pasa, en el mapa del mundo
  after?: string; // continúa esa otra: es para un mundo donde ya ocurrió
  cast?: AdventureNpc[];
  scenes: AdventureScene[];
}

/** Qué pasó en una escena */
export interface SceneResult {
  choice?: string;
  check?: boolean;
  combat?: 'victory' | 'defeat';
  defeats?: number;
}

/** Por dónde va el máster. Se guarda en la campaña y solo lo recibe él */
export interface AdventureProgress {
  adventureId: string;
  rev: number; // sube con cada cambio
  scene: number;
  done: string[]; // "escena:paso"
  since: string; // lo narrado hasta entonces es de antes de empezarla
  questId?: string;
  placed?: { scene: number; enemyInstanceIds: string[]; combatId?: string }; // los enemigos del último combate preparado
  results: Record<string, SceneResult>;
}

export interface RaceTemplate {
  id: string;
  name: string;
  description: string;
  statModifiers: Partial<CoreStats>;
}

export interface ClassTemplate {
  id: string;
  name: string;
  description: string;
  baseHp: number;
  hpPerLevel: number;
  resourceName: string;
  baseResource: number;
  resourcePerLevel: number;
  mainStat: keyof CoreStats;
  statModifiers: Partial<CoreStats>;
  skillTiers: Record<string, string[]>;
}

export interface SkillTemplate {
  id: string;
  name: string;
  owner: string;
  type: string;
  description: string;
  cost: number;
  damageSource?: 'weapon' | 'stat';
  damageDie?: number;
  bonusDamageDie?: string;
  damageMultiplier?: number;
  range?: number;
  school?: string;
  mainStat?: string;
  upgradeable?: boolean;
  maxRank?: number;
  rankBonuses?: Record<string, any>;
}
