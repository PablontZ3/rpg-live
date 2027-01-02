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

/** Hasta esta puntuación, cada 2 puntos de atributo suman +1; por encima, cada 4 */
const FULL_ABILITY = 20;

/**
 * Modificador de atributo, estilo D&D: una puntuación de 10-11 es neutra
 * (+0); cada 2 puntos por encima suman +1, cada 2 por debajo restan -1. Por
 * encima de 20 hacen falta 4 para cada +1: los atributos no tienen tope y, si
 * no, a nivel 20 el principal acertaría siempre contra cualquier Armadura.
 * Esto es lo que de verdad se suma en combate (a un ataque, a un daño de
 * arma) — no la puntuación en bruto.
 */
export function abilityModifier(score: number): number {
  if (score <= FULL_ABILITY) return Math.floor((score - 10) / 2);
  return (FULL_ABILITY - 10) / 2 + Math.floor((score - FULL_ABILITY) / 4);
}

/**
 * Recurso de clase (Maná/Furia/etc.) — por clase: cada una define su recurso
 * inicial (baseAtLevel1) y su crecimiento por nivel (perLevel). El modificador
 * de la característica asociada (INT para magos, STR para guerreros, etc.) se
 * suma una sola vez, no en cada nivel como en la vida: si no, a nivel alto
 * sobraría recurso para gastar siempre lo más caro.
 */
export function maxResource(base: number, perLevel: number, level: number, statModifier: number): number {
  const extraLevels = Math.max(0, level - 1);
  return base + statModifier + extraLevels * perLevel;
}

/** @deprecated Use maxResource con los valores de la clase */
export function maxMana(stats: CoreStats): number {
  return 50 + stats.int * 10;
}

/** Puntos de protección que cuentan enteros; de los siguientes, uno de cada `EXTRA_PROTECTION_STEP` */
const FULL_PROTECTION = 5;
const EXTRA_PROTECTION_STEP = 4;

/**
 * Lo que atributo y equipo suman de verdad a la Armadura. Se tira 1d20: si
 * sumaran enteros, con placas y escudo solo acertaría un 20 natural y el
 * combate no acabaría nunca. Más protección nunca es peor, pero cada vez rinde menos.
 */
export function effectiveProtection(points: number): number {
  if (points <= FULL_PROTECTION) return points;
  return FULL_PROTECTION + Math.floor((points - FULL_PROTECTION) / EXTRA_PROTECTION_STEP);
}

/**
 * Armadura (Clase de Armadura física) = 10 + protección (modificador de DES +
 * armadura equipada, ver `effectiveProtection`) + lo que sumen los estados.
 * Es el número que la tirada de ataque física debe igualar o superar.
 */
export function physicalDefense(stats: CoreStats, armor: number, statusBonus = 0): number {
  return 10 + effectiveProtection(abilityModifier(stats.dex) + armor) + statusBonus;
}

/**
 * Armadura Mágica = 10 + protección (modificador de SAB + equipo mágico) + estados.
 * Es el número que la tirada de ataque mágica debe igualar o superar.
 */
export function magicalDefense(stats: CoreStats, equipment: number, statusBonus = 0): number {
  return 10 + effectiveProtection(abilityModifier(stats.wis) + equipment) + statusBonus;
}

/**
 * Calcula la probabilidad de golpe crítico del personaje.
 * Fórmula: 5% base + (DEX × 0.5%)
 * Ejemplo: Con 20 DEX → 5% + 10% = 15% de crítico
 *
 * @param stats - Estadísticas del personaje
 * @returns Probabilidad de crítico como porcentaje (0-100)
 */
export function critChance(stats: CoreStats): number {
  return 5 + stats.dex * 0.5;
}

/**
 * Multiplicador de daño para golpes críticos.
 * Constante de diseño: 1.5x = 150% del daño normal.
 * Aislada por si se quiere modular por clase/objeto en el futuro.
 */
export const CRIT_DAMAGE_MULTIPLIER = 1.5;

/** Parte de la vida máxima que se pierde entera entre un turno y el siguiente; de ahí en adelante, se aguanta */
const ENDURE_AFTER = 0.5;
const ENDURED_DAMAGE = 0.5;

/**
 * Aguante de un personaje: si desde su último turno ya ha perdido media vida,
 * lo que le quiten de más cuenta la mitad. Así un grupo de enemigos no lo tumba
 * sin que llegue a actuar. `lost` es lo perdido antes de este golpe.
 */
export function endure(damage: number, lost: number, maxHp: number): number {
  const full = Math.max(0, Math.ceil(maxHp * ENDURE_AFTER) - lost);
  return damage <= full ? damage : Math.max(1, full + Math.round((damage - full) * ENDURED_DAMAGE));
}

/**
 * Calcula la probabilidad de esquiva del personaje.
 * Fórmula: DEX × 0.3%
 * Reservado para mecánicas futuras de esquiva activa.
 *
 * @param stats - Estadísticas del personaje
 * @returns Probabilidad de esquiva como porcentaje (0-100)
 */
export function dodgeChance(stats: CoreStats): number {
  return stats.dex * 0.3;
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

/** Tira un dado dado por sus caras (8) o por notación ("2d6"), los dos formatos que usa content/skills.json */
export function rollDice(dice: number | string, rng: Rng = Math.random): number {
  const match = /^(\d*)d(\d+)$/i.exec(typeof dice === 'number' ? `1d${dice}` : dice.trim());
  if (!match) throw new Error(`Notación de dados inválida: "${dice}"`);
  const count = match[1] ? parseInt(match[1], 10) : 1;
  let total = 0;
  for (let i = 0; i < count; i++) total += rollDie(parseInt(match[2], 10), rng);
  return total;
}

/**
 * Notación de daño de un enemigo a partir de su `damage` del catálogo, que es
 * su golpe máximo: un enemigo con 12 tira 2d6. Con dos dados los golpes se
 * parecen más entre sí que con uno, y es raro que el primero derribe a alguien.
 * Si es impar, el golpe máximo se queda un punto por debajo.
 */
export function enemyWeaponDamage(damage: number): string {
  return damage < 4 ? `1d${Math.max(1, damage)}` : `2d${Math.floor(damage / 2)}`;
}

/** Quien lleva algo pesado (`equipable.heavy`) sin que su clase sepa llevarlo (`heavyArmor`) */
export const BURDEN = { accuracy: 1, movement: 1 };

/**
 * Casillas que se mueve por turno: la mitad de la Velocidad, hacia arriba. Con la
 * Velocidad entera se cruzaba casi cualquier mapa en la primera ronda y ponerse
 * delante de alguien no servía de nada. `extra`: lo que suma la clase o resta la armadura.
 */
export function movementFor(speed: number, extra = 0): number {
  if (speed <= 0) return 0;
  return Math.max(1, Math.ceil(speed / 2) + extra);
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
  roll: number; // resultado del d20 en bruto
  attackerModifier: number; // modificador del atributo asociado al ataque (FUE/DES/INT/SAB)
  classBonus: number; // bono fijo de clase/habilidad, aparte del atributo
  total: number; // roll + attackerModifier + classBonus — esto es lo que se compara contra la Armadura
  targetArmor: number; // Armadura o Armadura Mágica del objetivo (physicalDefense/magicalDefense)
  hit: boolean;
  isNatural20: boolean; // pega siempre, y además es crítico automático
  isNatural1: boolean; // falla siempre
  /** Con desventaja, la tirada que no ha valido */
  discarded?: number;
}

/**
 * Tirada de ataque clásica: d20 + modificador del atributo asociado al
 * ataque (Fuerza para golpes cuerpo a cuerpo, Destreza para armas de
 * finura/distancia, Inteligencia o Sabiduría para hechizos — lo decide
 * quien llama a esta función, ver combat.service.ts) + un bono fijo de
 * clase/habilidad, comparado contra la Armadura (física o mágica) del
 * objetivo. Un 20 natural impacta siempre y es crítico automático; un 1
 * natural falla siempre, sin importar cuánto sume el resto. Con desventaja se
 * tira dos veces y vale la peor.
 */
export function rollAttack(attackerModifier: number, classBonus: number, targetArmor: number, rng: Rng = Math.random, disadvantage = false): AttackRollResult {
  const first = rollDie(20, rng);
  const second = disadvantage ? rollDie(20, rng) : first;
  const roll = Math.min(first, second);
  const total = roll + attackerModifier + classBonus;
  const isNatural20 = roll === 20;
  const isNatural1 = roll === 1;
  const hit = isNatural20 || (!isNatural1 && total >= targetArmor);
  return { roll, attackerModifier, classBonus, total, targetArmor, hit, isNatural20, isNatural1, ...(disadvantage ? { discarded: Math.max(first, second) } : {}) };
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

/**
 * Extrae qué característica usa un arma (ej. "2d6+FUE" → 'str') sin tirar
 * dados — hace falta para saber qué modificador sumar a la TIRADA DE ATAQUE
 * (no solo al daño): un arma de Destreza ataca con Destreza, una de Fuerza
 * ataca con Fuerza. Sin arma (desarmado) o si el arma no lleva característica
 * asociada, se usa Fuerza por defecto (puñetazo).
 */
export function weaponAttackStat(notation: string | undefined): MainStatKey {
  const source = notation && WEAPON_DICE_PATTERN.test(notation) ? notation : '1d4+FUE';
  const match = WEAPON_DICE_PATTERN.exec(source)!;
  const modifierToken = match[3];
  if (modifierToken) {
    const asStat = WEAPON_STAT_ABBR[modifierToken.toUpperCase()];
    if (asStat) return asStat;
  }
  return 'str';
}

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
/** Lo más que se da o se quita de una vez, venga de la ficha, de una misión o de un combate entre jugadores: basta para ir del 1 al 20 */
export const MAX_XP_AWARD = 50_000;
export const ATTRIBUTE_POINTS_PER_LEVEL = 2;
/** Niveles que abren un tramo del árbol de habilidades (`skillTiers` en classes.json) */
export const SKILL_CHOICE_TIERS = [5, 10, 15, 20] as const;

/**
 * XP acumulada necesaria para ALCANZAR un nivel dado (no para el siguiente).
 * Nivel 2 → 100 acumulado. Nivel 3 → 400 acumulado (300 más que el nivel 2).
 * Nivel 4 → 900. Nivel 5 → 1600. Cada nivel exige más que el anterior.
 */
export function cumulativeXpForLevel(level: number): number {
  if (level <= 1) return 0;
  return 100 * (level - 1) * (level - 1);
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

/** Puntos de habilidad acumulados al llegar a un nivel: 1 cada 2 niveles */
export function skillPointsAtLevel(level: number): number {
  return Math.floor(level / 2);
}

export interface XpProgress {
  experience: number;
  level: number;
  levelsGained: number; // negativo si baja de nivel
  statPointsGained: number;
  skillPointsGained: number;
}

/**
 * Qué cambia en un personaje al sumar (o restar) XP. Al bajar de nivel se
 * retiran los mismos puntos que dio, para que quitar y devolver XP no los
 * duplique. Lo que se gastó con ellos se deshace en `CharactersService.grantXp`.
 */
export function xpProgress(current: { experience: number; level: number }, delta: number): XpProgress {
  const experience = Math.max(0, current.experience + delta);
  const level = levelForXp(experience);
  const levelsGained = level - current.level;
  return {
    experience,
    level,
    levelsGained,
    statPointsGained: levelsGained * ATTRIBUTE_POINTS_PER_LEVEL,
    skillPointsGained: skillPointsAtLevel(level) - skillPointsAtLevel(current.level),
  };
}

/** Dónde queda el turno al irse del combate quien está en el puesto `left` de un orden de `count` */
export function turnAfterLeaving({ turnIndex, round }: { turnIndex: number; round: number }, left: number, count: number): { turnIndex: number; round: number } {
  if (left < turnIndex) return { turnIndex: turnIndex - 1, round };
  // Era el suyo y el último de la ronda
  if (left === turnIndex && left === count - 1) return { turnIndex: 0, round: round + 1 };
  return { turnIndex, round };
}

/** ¿El turno que se quiere terminar ya pasó? Sin datos de qué turno era, se entiende que es el actual */
export function isStaleTurn(
  asked: { participantId?: string; round?: number },
  current: { participantId?: string; round: number },
): boolean {
  return (
    (asked.participantId !== undefined && asked.participantId !== current.participantId) ||
    (asked.round !== undefined && asked.round !== current.round)
  );
}
