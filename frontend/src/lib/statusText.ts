import { signed, STAT_NAMES } from './skills';

const percent = (ratio: number) => `${Math.round(ratio * 100)} %`;

function perTurn(verb: string, { value = 0, maxHpRatio, maxValue }: { value?: number; maxHpRatio?: number; maxValue?: number }): string {
  if (!maxHpRatio) return `${verb} ${value} de vida cada turno.`;
  return `${verb} el ${percent(maxHpRatio)} de la vida máxima cada turno: ${value} como mínimo${maxValue ? ` y ${maxValue} como máximo` : ''}.`;
}

/**
 * Lo que hace un estado de status_effects.json, en frases. Mismos campos que
 * backend/src/combat/combat.status.ts: si se añade uno, se cuenta aquí.
 */
export function describeStatus(status: any, all: any[]): string[] {
  const nameOf = (id: string) => all.find((s) => s.id === id)?.name ?? 'otro estado';
  const lines: string[] = [];
  const effect = status.numericEffect;
  if (effect?.type === 'damage_per_turn') lines.push(perTurn('Quita', effect));
  if (effect?.type === 'heal_per_turn') lines.push(perTurn('Cura', effect));
  if (effect?.type === 'skip_turn') lines.push('Pierde el turno entero.');
  if (effect?.type === 'cannot_use_main_action') lines.push('No puede usar su acción principal. Sí moverse y usar un objeto.');

  const m = status.modifiers ?? {};
  for (const [stat, value] of Object.entries(m.stats ?? {})) lines.push(`${signed(value as number)} de ${STAT_NAMES[stat] ?? stat}.`);
  if (m.armor) lines.push(`${signed(m.armor)} de Armadura.`);
  if (m.magicArmor) lines.push(`${signed(m.magicArmor)} de defensa mágica.`);
  if (m.accuracy) lines.push(`${signed(m.accuracy)} a las tiradas para acertar.`);
  if (m.crit) lines.push(`${signed(m.crit)} % de probabilidad de crítico.`);
  if (m.movement) lines.push(m.movement <= -20 ? 'No puede moverse.' : `${signed(m.movement)} casillas de movimiento.`);
  if (m.damageMultiplier) lines.push(`Hace un ${percent(Math.abs(m.damageMultiplier - 1))} ${m.damageMultiplier > 1 ? 'más' : 'menos'} de daño.`);
  if (m.damageTakenMultiplier === 0) lines.push('No recibe daño.');
  else if (m.damageTakenMultiplier) lines.push(`Recibe un ${percent(Math.abs(m.damageTakenMultiplier - 1))} ${m.damageTakenMultiplier > 1 ? 'más' : 'menos'} de daño.`);
  if (m.weaponDamage) lines.push(`Sus golpes hacen ${m.weaponDamage}, en vez de lo que haga su arma.`);

  if (status.absorb) lines.push(`Absorbe ${status.absorb} de daño antes de que pierda vida.`);
  if (status.reflectDamage) lines.push(`Devuelve al atacante el ${percent(status.reflectDamage)} del daño que recibe.`);
  if (status.evadeNextAttack) lines.push('Esquiva el próximo ataque, y con eso se gasta.');
  if (status.repeatNextSpell) lines.push('Su próximo hechizo de daño se lanza dos veces, y con eso se gasta.');
  if (status.blocksMagic) lines.push('No puede usar habilidades mágicas.');
  if (status.turnsAgainstAllies) lines.push('Un enemigo que lo lleva ataca a los suyos.');
  if (status.onWeaponHit) lines.push(`Sus golpes con el arma dejan ${nameOf(status.onWeaponHit.statusId)}.`);
  if (status.defendAction) lines.push('Es lo que te da «Defenderse».');
  if (status.cheerAction) lines.push('Es lo que da a un compañero quien lo anima desde el suelo.');

  const blocked = all.filter((s) => s.thenImmune?.statusId === status.id).map((s) => s.name);
  if (blocked.length > 0) lines.push(`Mientras dura, no le afectan: ${blocked.join(', ')}.`);
  if (status.thenImmune) lines.push(`No se puede encadenar: después queda ${nameOf(status.thenImmune.statusId)} un tiempo.`);
  return lines;
}

/** Si le conviene a quien lo lleva */
export function isHelpful(status: any): boolean {
  const m = status.modifiers ?? {};
  const harms =
    ['damage_per_turn', 'skip_turn', 'cannot_use_main_action'].includes(status.numericEffect?.type) ||
    status.blocksMagic || status.turnsAgainstAllies ||
    [m.armor, m.magicArmor, m.accuracy, m.crit, m.movement].some((n) => n < 0) ||
    m.damageMultiplier < 1 || m.damageTakenMultiplier > 1;
  return !harms;
}
