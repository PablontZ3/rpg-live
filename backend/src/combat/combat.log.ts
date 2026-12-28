/**
 * combat.log.ts — qué se manda y se guarda de cada acción de un combate.
 *
 * Las frases las redacta el cliente (`frontend/src/lib/combatLog.ts`); aquí solo
 * se recortan los datos: de cada combatiente basta quién es, no su ficha entera.
 */
interface Named {
  participantId: string;
  name: string;
}

const named = ({ participantId, name }: Named): Named => ({ participantId, name });

export function trimAction(result: { actor?: Named; target?: Named; skill?: { id: string; name: string }; [field: string]: unknown }): Record<string, unknown> {
  return {
    ...result,
    ...(result.actor ? { actor: named(result.actor) } : {}),
    ...(result.target ? { target: named(result.target) } : {}),
    ...(result.skill ? { skill: { id: result.skill.id, name: result.skill.name } } : {}),
  };
}

/** Lo que ha pasado de una vez: una acción, y los turnos y estados que se resolvieron tras ella */
export interface CombatLogEvent {
  lastAction?: unknown;
  /** Ronda de `lastAction`; cada turno y cada estado llevan la suya */
  round?: number;
  turnLog?: unknown[];
  statusLog?: unknown[];
}

export const hasSomethingToTell = (e: CombatLogEvent) => !!e.lastAction || !!e.turnLog?.length || !!e.statusLog?.length;

/** Reparto de la experiencia de una victoria, redactado para el aviso final */
export function rewardSummary(xp: number, rewarded: string[], absent: string[]): string {
  if (xp <= 0) return '';
  const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0]);
  const parts = rewarded.length > 0 ? [`${xp} de experiencia para ${list(rewarded)}${rewarded.length > 1 ? ' (cada uno)' : ''}.`] : [];
  if (absent.length > 0) parts.push(`${list(absent)} no ${absent.length > 1 ? 'reciben' : 'recibe'} experiencia por estar sin conexión.`);
  return parts.join(' ');
}
