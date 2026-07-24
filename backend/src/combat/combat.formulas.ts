/**
 * combat.formulas.ts
 * ---------------------------------------------------------------------------
 * Núcleo puro del sistema de combate. Ninguna función aquí toca la base de
 * datos, NestJS ni WebSockets: son funciones deterministas (salvo el propio
 * lanzamiento de dados, que recibe una función `rng` inyectable para poder
 * testearse con semillas fijas). Esto es intencional: es la pieza que debe
 * poder evolucionar (nuevas fórmulas, nuevos multiplicadores) sin arrastrar
 * el resto del sistema, y la que se debe poder testear de forma aislada.
 */

export interface CoreStats {
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
  spd: number;
}

export type MainStatKey = keyof CoreStats;

// ---------------------------------------------------------------------------
// Estadísticas derivadas
// ---------------------------------------------------------------------------

/** Vida Máxima = 100 + (CON × 10) */
export function maxHp(stats: CoreStats): number {
  return 100 + stats.con * 10;
}

/** Maná = 50 + (INT × 10) */
export function maxMana(stats: CoreStats): number {
  return 50 + stats.int * 10;
}

/** Defensa Física = DEX + ARMADURA */
export function physicalDefense(stats: CoreStats, armor: number): number {
  return stats.dex + armor;
}

/** Defensa Mágica = WIS + EQUIPO */
export function magicalDefense(stats: CoreStats, equipment: number): number {
  return stats.wis + equipment;
}

/** Probabilidad de crítico = 5% + (DEX × 0.5%) */
export function critChance(stats: CoreStats): number {
  return 5 + stats.dex * 0.5;
}

/** Daño crítico = 150% (constante de diseño, aislada por si se quiere modular por clase/objeto) */
export const CRIT_DAMAGE_MULTIPLIER = 1.5;

/** Esquiva = DEX × 0.3% */
export function dodgeChance(stats: CoreStats): number {
  return stats.dex * 0.3;
}

/** Precisión = 90% + bonus de clase - esquiva del enemigo */
export function accuracy(classBonus: number, targetDodge: number): number {
  return 90 + classBonus - targetDodge;
}

export type DefenseType = 'physical' | 'magical';

export interface DamageInput {
  damageRoll: number; // valor obtenido al tirar el dado de daño de la habilidad (dX)
  mainStat: number; // valor de la estadística principal del atacante
  skillMultiplier: number; // modificador de habilidad
  targetDefense: number; // física o mágica según la habilidad usada
  isCritical?: boolean;
}

/**
 * Daño final = (tirada_del_dado_de_daño + estadística_principal) × modificador_habilidad
 *              - defensa_objetivo, mínimo 1.
 * Si es crítico, se aplica el multiplicador de crítico ANTES de restar defensa,
 * de forma que la defensa siga teniendo peso relativo también en golpes críticos.
 */
export function computeDamage(input: DamageInput): number {
  const base = (input.damageRoll + input.mainStat) * input.skillMultiplier;
  const withCrit = input.isCritical ? base * CRIT_DAMAGE_MULTIPLIER : base;
  const final = withCrit - input.targetDefense;
  return Math.max(1, Math.round(final));
}

// ---------------------------------------------------------------------------
// Dados e iniciativa
// ---------------------------------------------------------------------------

export type Rng = () => number; // debe devolver un float en [0, 1)

export function rollDie(sides: number, rng: Rng = Math.random): number {
  return Math.floor(rng() * sides) + 1;
}

/** Iniciativa = Velocidad + d20 */
export function rollInitiative(speed: number, rng: Rng = Math.random): number {
  return speed + rollDie(20, rng);
}

/** Ordena una lista de combatientes por iniciativa descendente (empates: orden estable) */
export function sortByInitiative<T extends { initiative: number }>(participants: T[]): T[] {
  return [...participants].sort((a, b) => b.initiative - a.initiative);
}

export interface AttackRollResult {
  roll: number; // resultado del d20
  neededRoll: number; // lo que hacía falta sacar para impactar
  hit: boolean;
  isNatural20: boolean; // pega siempre, y además es crítico automático
  isNatural1: boolean; // falla siempre
}

/**
 * Tirada de ataque VISIBLE: se lanza un d20 de verdad (no un porcentaje
 * oculto) y se compara contra el umbral que exige la Precisión calculada
 * (accuracy()). Un 20 natural impacta siempre (y es crítico automático); un
 * 1 natural falla siempre, aunque la Precisión fuese altísima — así el dado
 * en pantalla es el que decide, no un número invisible.
 */
export function rollAttack(accuracyPercent: number, rng: Rng = Math.random): AttackRollResult {
  const clamped = Math.max(5, Math.min(95, accuracyPercent));
  // accuracyPercent% de probabilidad de impactar ⇔ sacar >= neededRoll en un d20
  const neededRoll = Math.max(1, Math.min(20, Math.ceil((100 - clamped) / 5)));
  const roll = rollDie(20, rng);
  const isNatural20 = roll === 20;
  const isNatural1 = roll === 1;
  const hit = isNatural20 || (!isNatural1 && roll >= neededRoll);
  return { roll, neededRoll, hit, isNatural20, isNatural1 };
}

/** Determina si un ataque es crítico (además del crítico automático por 20 natural) */
export function resolveCritical(critChanceValue: number, rng: Rng = Math.random): boolean {
  return rng() * 100 < critChanceValue;
}

// ---------------------------------------------------------------------------
// Progresión de nivel
// ---------------------------------------------------------------------------

export const MAX_LEVEL = 50;

export interface LevelUpResult {
  attributePoints: number;
  bonusHp: number;
  bonusMana: number;
}

/** Cada nivel concede +2 puntos de atributos, +5 vida, +2 maná */
export function levelUpGains(levelsGained: number): LevelUpResult {
  return {
    attributePoints: levelsGained * 2,
    bonusHp: levelsGained * 5,
    bonusMana: levelsGained * 2,
  };
}
