/**
 * combat.pvp.ts — reglas puras de los combates entre jugadores (sin NestJS ni
 * Prisma): qué puede elegir el máster, quién va con quién y quién gana.
 */
import { MAX_XP_AWARD } from './combat.formulas';
import { rewardSummary } from './combat.log';

export interface PvpRules {
  /** `ffa`: todos contra todos; cada uno es su propio equipo */
  mode: 'ffa' | 'teams';
  /** Al acabar nadie recupera nada y los caídos se quedan a 0. Nunca borra a un personaje */
  lethal: boolean;
  /** Experiencia para cada ganador */
  xpPrize: number;
  /** Si se pueden gastar consumibles */
  allowItems: boolean;
}

export interface PvpSetup extends PvpRules {
  /** Con `teams`: id del personaje → número de equipo, desde 1 */
  teams?: Record<string, number>;
}

const isTeamNumber = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 100;

/** Por qué no se puede empezar con lo que ha elegido el máster, o null si está bien */
export function pvpProblem(setup: PvpSetup, characterIds: string[]): string | null {
  if (setup.mode !== 'ffa' && setup.mode !== 'teams') return 'Elige si es todos contra todos o por equipos.';
  if (typeof setup.lethal !== 'boolean' || typeof setup.allowItems !== 'boolean') return 'Faltan reglas por elegir.';
  if (!Number.isSafeInteger(setup.xpPrize) || setup.xpPrize < 0 || setup.xpPrize > MAX_XP_AWARD) {
    return `El premio de experiencia debe ser un número entero entre 0 y ${MAX_XP_AWARD}.`;
  }
  if (characterIds.length < 2) return 'Hacen falta al menos dos jugadores.';
  if (setup.mode === 'teams') {
    if (!characterIds.every((id) => isTeamNumber(setup.teams?.[id]))) return 'Falta asignar el equipo de algún jugador.';
    if (new Set(characterIds.map((id) => setup.teams![id])).size < 2) return 'Tiene que haber al menos dos equipos.';
  }
  return null;
}

export function pvpRules({ mode, lethal, xpPrize, allowItems }: PvpSetup): PvpRules {
  return { mode, lethal, xpPrize, allowItems };
}

/** Equipo de cada personaje */
export function assignTeams(setup: PvpSetup, characterIds: string[]): Record<string, number> {
  return Object.fromEntries(characterIds.map((id, i) => [id, setup.mode === 'teams' ? setup.teams![id] : i + 1]));
}

/** Cómo acabó, redactado para el aviso final. `winner` es null si no queda nadie en pie */
export function pvpSummary(rules: PvpRules, winner: { team: number; names: string[] } | null, rewarded: string[], absent: string[]): string {
  const names = new Intl.ListFormat('es', { type: 'conjunction' });
  const result = !winner
    ? 'Nadie queda en pie: empate.'
    : rules.mode === 'teams' ? `Gana el equipo ${winner.team}: ${names.format(winner.names)}.` : `Gana ${winner.names[0]}.`;
  return [result, winner ? rewardSummary(rules.xpPrize, rewarded, absent) : '', recoverySummary(rules)].filter(Boolean).join(' ');
}

export function recoverySummary(rules: PvpRules): string {
  return rules.lethal ? 'Era a muerte: nadie recupera la vida perdida.' : 'Todos recuperan la vida y el recurso que tenían al empezar.';
}
