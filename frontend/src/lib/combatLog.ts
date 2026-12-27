import { DiceRollResult } from './types';

/**
 * Traduce lo que manda el servidor de un combate (`lastAction`, `turnLog`,
 * `statusLog`) a frases y tiradas. Es el único sitio que conoce la forma de esos
 * datos: las pantallas solo pintan `CombatLogEntry`.
 */
export interface CombatLogEntry {
  id: number;
  tone: 'hit' | 'crit' | 'miss' | 'heal' | 'info';
  text: string;
  /** Desglose de dados */
  detail?: string;
}

type NewEntry = Omit<CombatLogEntry, 'id'>;

/** Lo que ha pasado de una vez, tal como llega en directo o en el registro guardado */
export interface CombatEvent {
  lastAction?: any;
  turnLog?: any[];
  statusLog?: any[];
  /** Hora del servidor */
  at?: string;
}

/** El servidor manda `{ type, result }`; las pantallas leen el resultado sin anidar */
export function flattenAction(action: any) {
  if (!action?.result) return action;
  const { result, ...rest } = action;
  return { ...rest, ...result };
}

/** Lo que ha provocado además del golpe (estados, curas, daño en área), ya redactado por el servidor */
const effectsText = (a: any) => (a.effects?.length > 0 ? ` ${a.effects.join('. ')}.` : '');

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const decimal = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

function signed(n: number): string {
  return n < 0 ? `− ${Math.abs(n)}` : `+ ${n}`;
}

function attackBreakdown(a: any): string {
  return `${a.attackRoll} ${signed(a.attackerModifier)} (${a.attackStatAbbr})` +
    `${a.attackTotal !== a.attackRoll + a.attackerModifier ? ` ${signed(a.attackTotal - a.attackRoll - a.attackerModifier)} (precisión)` : ''}` +
    ` = ${a.attackTotal} vs ${a.defenseType === 'magical' ? 'Defensa mágica' : 'Armadura'} ${a.targetArmor}`;
}

/** La cuenta entera, con lo que multiplica, para que el total no parezca salido de la nada */
function damageBreakdown(a: any): { label: string; formula: string } {
  const parts: string[] = [];
  let label: string;
  if (a.weaponRolls) {
    label = `Arma ${a.weaponNotation}`;
    parts.push(a.weaponRolls.join(' + '));
    if (a.weaponStatModifier) parts.push(`${signed(a.weaponStatModifier.value)} (${a.weaponStatModifier.abbr})`);
    if (a.weaponFlatModifier) parts.push(signed(a.weaponFlatModifier));
    if (a.bonusDamageRoll) parts.push(`+ ${a.bonusDamageRoll} (extra ${a.bonusDamageDie})`);
  } else {
    label = `Daño ${typeof a.damageDie === 'number' ? `d${a.damageDie}` : a.damageDie}`;
    parts.push(String(a.damageRoll));
    if (a.mainStatValue) parts.push(`${signed(a.mainStatValue)} (${a.mainStatAbbr})`);
  }
  const multipliers: { label: string; value: number }[] = a.multipliers ?? [];
  if (multipliers.length === 0 && !a.endured) return { label, formula: parts.join(' ') };
  const base = multipliers.length > 0 && (parts.length > 1 || a.weaponRolls?.length > 1) ? `(${parts.join(' ')})` : parts.join(' ');
  const endured = a.endured ? ` − ${a.endured} (aguante)` : '';
  return { label, formula: `${base}${multipliers.map((m) => ` × ${decimal(m.value)} (${m.label})`).join('')}${endured} = ${a.damage}` };
}

function critText(a: any): string {
  if (!a.isCritical) return '';
  return a.critReason === 'chance' ? `¡crítico por probabilidad (${decimal(a.critPercent)} %)! ` : '¡crítico por 20 natural! ';
}

/** Frase de una acción ya resuelta; null si no hay nada que contar (pasar turno...) */
export function describeAction(action: any): NewEntry | null {
  if (!action) return null;
  // Objetos, avisos y turnos sin ataque: el servidor manda la frase ya hecha
  const written = action.message ?? action.text;
  if (written) return { tone: 'info', text: written };
  if (action.type === 'move') {
    return action.moved > 0 && action.actorName ? { tone: 'info', text: `${action.actorName} se mueve ${plural(action.moved, 'casilla', 'casillas')}.` } : null;
  }
  if (!action.actor || !action.target) return null;
  const actor = action.actor.name ?? 'Alguien';
  const target = action.target.name ?? 'su objetivo';
  const withSkill = action.skill ? ` con ${action.skill.name}` : '';
  const step = action.moved ? ` Se mueve ${plural(action.moved, 'casilla', 'casillas')}.` : '';

  if (action.outOfRange) {
    const missing = action.distanceRemaining > 0 ? `: le ${action.distanceRemaining === 1 ? 'falta' : 'faltan'} ${plural(action.distanceRemaining, 'casilla', 'casillas')}` : '';
    return { tone: 'info', text: `${actor} no llega hasta ${target}${missing}.${step} Conserva su acción.` };
  }
  if (action.isSupport) {
    const self = action.actor.participantId === action.target.participantId;
    const effect = action.healing > 0 && !action.effects?.length ? `: recupera ${action.healing} de vida` : '';
    return { tone: 'heal', text: `${actor} usa ${action.skill?.name ?? 'una habilidad'}${self ? '' : ` sobre ${target}`}${effect}.${effectsText(action)}${step}` };
  }
  if (action.attackRoll === undefined) return null;

  const verb = action.isOpportunityAttack ? 'aprovecha y ataca a' : 'ataca a';
  const detail = `d20: ${attackBreakdown(action)}`;
  if (!action.hit) return { tone: 'miss', text: `${actor} ${verb} ${target}${withSkill}${action.evaded ? '.' : ' y falla.'}${effectsText(action)}${step}`, detail };

  const damage = damageBreakdown(action);
  const down = action.targetHpAfter <= 0 ? ` ${target} cae.` : '';
  return {
    tone: action.isCritical ? 'crit' : 'hit',
    text: `${actor} ${verb} ${target}${withSkill}: ${critText(action)}${action.damage} de daño.${effectsText(action)}${down}${step}`,
    detail: `${detail} · ${damage.label}: ${damage.formula}`,
  };
}

function describeTick(t: any): NewEntry {
  if (t.text) return { tone: 'info', text: t.text };
  const who = t.targetName ?? 'Alguien';
  if (t.type === 'damage_per_turn') {
    if (t.hpAfter === t.hpBefore) return { tone: 'info', text: `${who} no pierde vida por ${t.effectName}: está protegido.` };
    return { tone: 'hit', text: `${who} sufre ${t.hpBefore - t.hpAfter} de daño (${t.effectName}).${t.hpAfter <= 0 ? ` ${who} cae.` : ''}` };
  }
  if (t.type === 'heal_per_turn') return { tone: 'heal', text: `${who} recupera ${t.hpAfter - t.hpBefore} de vida (${t.effectName}).` };
  if (t.type === 'cannot_use_main_action') return { tone: 'info', text: `${who} no puede atacar este turno (${t.effectName}).` };
  return { tone: 'info', text: `${who} pierde el turno (${t.effectName}).` };
}

/** Todo lo de un evento, en el orden en que pasó */
export function describeEvent(event: CombatEvent): NewEntry[] {
  const action = describeAction(flattenAction(event.lastAction));
  const following = [
    ...(event.statusLog ?? []).map((t) => ({ order: t.order ?? 0, entry: describeTick(t) as NewEntry | null })),
    ...(event.turnLog ?? []).map((t) => ({ order: t.order ?? 0, entry: describeAction(t) })),
  ].sort((a, b) => a.order - b.order);
  return [action, ...following.map((f) => f.entry)].filter((e): e is NewEntry => !!e);
}

/** Las tiradas de una acción, en el formato del panel de dados */
export function actionToDiceRolls(rawAction: any, at: string = new Date().toISOString()): DiceRollResult[] {
  const action = flattenAction(rawAction);
  if (action?.attackRoll === undefined) return [];
  const rolls: DiceRollResult[] = [{
    expression: 'd20 (ataque)',
    sides: 20,
    result: attackBreakdown(action),
    visibility: 'all',
    rolledBy: `${action.actor?.name ?? 'Ataque'}: ${action.hit ? (action.isCritical ? '¡crítico!' : 'impacto') : 'fallo'}`,
    createdAt: at,
  }];
  if (action.hit) {
    const damage = damageBreakdown(action);
    rolls.push({ expression: damage.label, sides: 0, result: damage.formula, visibility: 'all', rolledBy: `→ ${action.damage} de daño total`, createdAt: at });
  }
  return rolls;
}
