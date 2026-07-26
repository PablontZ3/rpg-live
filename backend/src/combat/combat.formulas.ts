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

/**
 * Vida Máxima — por clase, no una fórmula genérica: cada clase define su
 * vida inicial (`baseHp`, a nivel 1) y su crecimiento estático por nivel
 * (`hpPerLevel`, ver content/classes.json). El modificador de Constitución
 * se suma una vez al empezar y de nuevo en cada nivel adicional (así un
 * personaje resistente escala mejor con el tiempo, no solo al inicio).
 */
export function maxHp(baseHp: number, hpPerLevel: number, level: number, conModifier: number): number {
  const extraLevels = Math.max(0, level - 1);
  return baseHp + conModifier + extraLevels * (hpPerLevel + conModifier);
}

/**
 * Modificador de atributo, estilo D&D: una puntuación de 10-11 es neutra
 * (+0); cada 2 puntos por encima suman +1, cada 2 por debajo restan -1.
 * Esto es lo que de verdad se suma en combate (a un ataque, a un daño de
 * arma) — no la puntuación en bruto.
 */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** Maná = 50 + (INT × 10) */
export function maxMana(stats: CoreStats): number {
  return 50 + stats.int * 10;
}

/** Defensa Física = modificador de DES + ARMADURA (no la puntuación en bruto — ver abilityModifier) */
export function physicalDefense(stats: CoreStats, armor: number): number {
  return abilityModifier(stats.dex) + armor;
}

/** Defensa Mágica = modificador de SAB + EQUIPO */
export function magicalDefense(stats: CoreStats, equipment: number): number {
  return abilityModifier(stats.wis) + equipment;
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

/**
 * Precisión = 90% + bonus de clase - defensa del objetivo.
 * La defensa (modificador de DES/SAB + armadura/equipo, ver physicalDefense
 * / magicalDefense) SOLO decide si el golpe conecta — como una clase de
 * armadura. Una vez que impacta, la defensa ya no resta nada del daño: el
 * daño es siempre el total de la tirada (dados + modificador), sin recortes.
 */
export function accuracy(classBonus: number, targetDefense: number): number {
  return 90 + classBonus - targetDefense;
}

export type DefenseType = 'physical' | 'magical';

export interface DamageInput {
  damageRoll: number; // valor obtenido al tirar el dado de daño de la habilidad (dX)
  mainStat: number; // valor de la estadística principal del atacante
  skillMultiplier: number; // modificador de habilidad
  isCritical?: boolean;
}

/**
 * Daño final = (tirada_del_dado_de_daño + estadística_principal) × modificador_habilidad,
 * mínimo 1. La defensa del objetivo NO entra aquí — ya se aplicó al decidir
 * si el ataque impactaba (ver accuracy/rollAttack). Si es crítico, se aplica
 * el multiplicador de crítico sobre el total.
 */
export function computeDamage(input: DamageInput): number {
  const base = (input.damageRoll + input.mainStat) * input.skillMultiplier;
  const final = input.isCritical ? base * CRIT_DAMAGE_MULTIPLIER : base;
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
// Notación de daño de arma: "1d6", "1d8+2", "2d6+FUE"...
// ---------------------------------------------------------------------------
// Independiente del sistema de dados narrativos simplificado (dice.service.ts,
// que solo admite un dado suelto tipo "/d20"): las armas SÍ necesitan poder
// combinar cantidad, tipo de dado y un modificador plano o de característica,
// porque es la forma estándar de describir el daño de un arma.

const WEAPON_STAT_ABBR: Record<string, MainStatKey> = {
  FUE: 'str', DES: 'dex', CON: 'con', INT: 'int', SAB: 'wis', CAR: 'cha', VEL: 'spd',
};

/** Inverso de WEAPON_STAT_ABBR — para mostrar "FUE"/"DES"/etc en los resultados de combate */
export function statAbbr(key: MainStatKey): string {
  return Object.entries(WEAPON_STAT_ABBR).find(([, v]) => v === key)?.[0] ?? key.toUpperCase();
}

const WEAPON_DICE_PATTERN = /^\s*(\d*)d(\d+)\s*(?:\+\s*(\d+|FUE|DES|CON|INT|SAB|CAR|VEL))?\s*$/i;

export interface WeaponRollResult {
  notation: string;
  rolls: number[];
  flatModifier: number;
  statModifier: { key: MainStatKey; value: number } | null;
  total: number;
}

/**
 * Tira el daño de un arma a partir de su notación (ej. "2d6+FUE"). Si la
 * notación es inválida o no se pasa ninguna, se usa un puñetazo desarmado
 * clásico (1d4 + modificador de Fuerza) — golpear sin arma siempre hace
 * algo de daño y también se beneficia de ser fuerte, nunca falla por no
 * tener equipo.
 */
export function rollWeaponDamage(notation: string | undefined, stats: CoreStats, rng: Rng = Math.random): WeaponRollResult {
  const source = notation && WEAPON_DICE_PATTERN.test(notation) ? notation : '1d4+FUE';
  const match = WEAPON_DICE_PATTERN.exec(source)!;

  const count = match[1] ? parseInt(match[1], 10) : 1;
  const sides = parseInt(match[2], 10);
  const modifierToken = match[3];

  const rolls = Array.from({ length: Math.max(1, Math.min(10, count)) }, () => rollDie(sides, rng));
  const diceTotal = rolls.reduce((sum, r) => sum + r, 0);

  let flatModifier = 0;
  let statModifier: WeaponRollResult['statModifier'] = null;
  if (modifierToken) {
    const asStat = WEAPON_STAT_ABBR[modifierToken.toUpperCase()];
    if (asStat) {
      // El modificador de atributo (no la puntuación en bruto) es lo que se suma.
      statModifier = { key: asStat, value: abilityModifier(stats[asStat]) };
    } else {
      flatModifier = parseInt(modifierToken, 10);
    }
  }

  const total = diceTotal + flatModifier + (statModifier?.value ?? 0);
  return { notation: source, rolls, flatModifier, statModifier, total };
}

// ---------------------------------------------------------------------------
// Progresión de nivel
// ---------------------------------------------------------------------------

export const MAX_LEVEL = 20;
export const ATTRIBUTE_POINTS_PER_LEVEL = 2;
/** Cada 5 niveles se elige una habilidad nueva de entre 2 opciones, hasta el máximo */
export const SKILL_CHOICE_TIERS = [5, 10, 15, 20] as const;

/**
 * XP acumulada necesaria para ALCANZAR un nivel dado (no para el siguiente).
 * Curva triangular simple: subir del nivel N al N+1 exige N×100 de XP más
 * que el nivel anterior — cada nivel es un poco más largo que el anterior.
 * Nivel 2 → 100 acumulado; nivel 3 → 300; nivel 4 → 600; nivel 5 → 1000...
 */
export function cumulativeXpForLevel(level: number): number {
  if (level <= 1) return 0;
  const n = level - 1;
  return 100 * (n * (n + 1)) / 2;
}

/**
 * Dada la XP total acumulada, calcula el nivel que le corresponde (acotado
 * a MAX_LEVEL). Útil para "cuántos niveles ha subido" tras un reparto grande
 * de experiencia de una sola vez (ej. victoria en combate compartida).
 */
export function levelForXp(totalXp: number): number {
  let level = 1;
  while (level < MAX_LEVEL && totalXp >= cumulativeXpForLevel(level + 1)) {
    level++;
  }
  return level;
}
