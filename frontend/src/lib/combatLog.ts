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
  /** Lo que importa de un vistazo: «−6», «+8», «Falla» */
  badge?: string;
  /** Participantes, para saber a quién le ha pasado */
  actorId?: string;
  targetId?: string;
  /** Quién ha caído con esto */
  down?: string;
  round?: number;
  /** Lo que se ha enseñado a la vez en directo; 0 en lo recuperado al entrar */
  beat: number;
}

type NewEntry = Omit<CombatLogEntry, 'id' | 'beat'>;

/** Lo que ha pasado de una vez, tal como llega en directo o en el registro guardado */
export interface CombatEvent {
  lastAction?: any;
  turnLog?: any[];
  statusLog?: any[];
  /** Ronda de `lastAction`. No la llevan los combates guardados antes de apuntarla */
  round?: number;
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
function effectsText(a: any): string {
  // «Orco: Inspirado (2 turnos)» para siete a la vez se lee mejor como «Inspirado (2 turnos): Orco, Goblin…»
  const sentences = new Map<string, string[]>();
  for (const effect of addUpHealing(a.effects ?? [])) {
    const [, who, what] = effect.match(/^([^:]+): (.+)$/) ?? [];
    if (what) sentences.set(what, [...(sentences.get(what) ?? []), who]);
    else sentences.set(effect, []);
  }
  return [...sentences].map(([what, who]) => ` ${who.length > 1 ? `${what}: ${NAMES.format(who)}` : who.length === 1 ? `${who[0]}: ${what}` : what}.`).join('');
}

/** Un área que roba vida cura una vez por golpe: «recupera 5 de vida» y «recupera 7 de vida» se cuentan juntas, donde salió la primera */
function addUpHealing(effects: string[]): string[] {
  const healed = new Map<string, number>();
  const told = effects.map((effect) => {
    const [, who, amount] = effect.match(/^(.+) recupera (\d+) de vida$/) ?? [];
    if (!who) return effect;
    const first = !healed.has(who);
    healed.set(who, (healed.get(who) ?? 0) + Number(amount));
    return first ? { who } : null;
  });
  return told.flatMap((t) => (t === null ? [] : typeof t === 'string' ? [t] : [`${t.who} recupera ${healed.get(t.who)} de vida`]));
}
const NAMES = new Intl.ListFormat('es', { type: 'conjunction' });

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const decimal = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

function signed(n: number): string {
  return n < 0 ? `− ${Math.abs(n)}` : `+ ${n}`;
}

function attackBreakdown(a: any): string {
  const twice = a.disadvantage ? ` (desventaja por ${a.disadvantage.from.toLowerCase()}: salió también ${a.disadvantage.discarded})` : '';
  return `${a.attackRoll}${twice} ${signed(a.attackerModifier)} (${a.attackStatAbbr})` +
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
  const entry = action && writeAction(action);
  return entry && { ...entry, round: action.round, actorId: action.actor?.participantId, targetId: action.target?.participantId };
}

function writeAction(action: any): NewEntry | null {
  // Objetos, avisos y turnos sin ataque: el servidor manda la frase ya hecha
  const written = action.message ?? action.text;
  if (written) return { tone: 'info', text: written };
  if (action.type === 'move') {
    return action.moved > 0 && action.actorName ? { tone: 'info', text: `${action.actorName} se mueve${action.effects?.length ? '' : ` ${plural(action.moved, 'casilla', 'casillas')}`}.${effectsText(action)}` } : null;
  }
  if (!action.actor || !action.target) return null;
  const actor = action.actor.name ?? 'Alguien';
  const target = action.target.name ?? 'su objetivo';
  const withSkill = action.skill ? ` con ${action.skill.name}` : '';
  const walked = action.moved ? `se mueve ${plural(action.moved, 'casilla', 'casillas')}` : '';
  const first = walked && `${walked} y `;

  if (action.outOfRange) {
    const missing = action.distanceRemaining > 0 ? `: le ${action.distanceRemaining === 1 ? 'falta' : 'faltan'} ${plural(action.distanceRemaining, 'casilla', 'casillas')}` : '';
    return { tone: 'info', text: `${actor} no llega hasta ${target}${missing}.${walked && ` Se mueve${walked.slice(8)}.`} Conserva su acción y puede acercarse en el mapa.` };
  }
  if (action.isSupport) {
    const self = action.actor.participantId === action.target.participantId;
    // Una maldición también llega por aquí: solo es una cura si alguien recupera vida
    return { tone: action.healing > 0 ? 'heal' : 'info', badge: action.healing > 0 ? `+${action.healing}` : undefined, text: `${actor} ${first}usa ${action.skill?.name ?? 'una habilidad'}${self ? '' : ` sobre ${target}`}.${effectsText(action)}` };
  }
  if (action.attackRoll === undefined) return null;

  const verb = action.isOpportunityAttack ? 'aprovecha y ataca a' : 'ataca a';
  const detail = `d20: ${attackBreakdown(action)}`;
  if (!action.hit) return { tone: 'miss', badge: action.evaded ? 'Evitado' : 'Falla', text: `${actor} ${first}${verb} ${target}${withSkill}.${effectsText(action)}`, detail };

  const damage = damageBreakdown(action);
  const down = action.targetHpAfter <= 0 ? ` ${target} cae.` : '';
  return {
    tone: action.isCritical ? 'crit' : 'hit',
    badge: `−${action.damage}`,
    down: down ? target : undefined,
    text: `${actor} ${first}${verb} ${target}${withSkill}.${action.isCritical ? ' ¡Crítico!' : ''}${effectsText(action)}${down}`,
    detail: `${critText(action)}${detail} · ${damage.label}: ${damage.formula}`,
  };
}

function describeTick(t: any): NewEntry {
  return { ...writeTick(t), round: t.round };
}

function writeTick(t: any): NewEntry {
  if (t.text) return { tone: 'info', text: t.text };
  const who = t.targetName ?? 'Alguien';
  if (t.type === 'damage_per_turn') {
    if (t.hpAfter === t.hpBefore) return { tone: 'info', text: `${who} no pierde vida por ${t.effectName}: está protegido.` };
    return { tone: 'hit', badge: `−${t.hpBefore - t.hpAfter}`, down: t.hpAfter <= 0 ? who : undefined, text: `${who} pierde vida por ${t.effectName}.${t.hpAfter <= 0 ? ` ${who} cae.` : ''}` };
  }
  if (t.type === 'heal_per_turn') return { tone: 'heal', badge: `+${t.hpAfter - t.hpBefore}`, text: `${who} recupera vida por ${t.effectName}.` };
  if (t.type === 'cannot_use_main_action') return { tone: 'info', text: `${who} no puede atacar este turno (${t.effectName}).` };
  return { tone: 'info', text: `${who} pierde el turno (${t.effectName}).` };
}

/** Todo lo de un evento, en el orden en que pasó */
export function describeEvent(event: CombatEvent): NewEntry[] {
  const action = describeAction(event.lastAction && { ...flattenAction(event.lastAction), round: event.round });
  const following = [
    ...(event.statusLog ?? []).map((t) => ({ order: t.order ?? 0, entry: describeTick(t) as NewEntry | null })),
    ...(event.turnLog ?? []).map((t) => ({ order: t.order ?? 0, entry: describeAction(t) })),
  ].sort((a, b) => a.order - b.order);
  return [action, ...following.map((f) => f.entry)].filter((e): e is NewEntry => !!e);
}

/** Lo de cada turno por separado, y lo que queda después del último */
export function splitTurns(event: CombatEvent, steps: { upTo: number }[]): CombatEvent[] {
  let from = -Infinity;
  return [...steps.map((s) => s.upTo), Infinity].map((to) => {
    const during = (t: any) => (t.order ?? 0) >= from && (t.order ?? 0) < to;
    const part = { turnLog: event.turnLog?.filter(during), statusLog: event.statusLog?.filter(during) };
    from = to;
    return part;
  });
}

/** Lo que hay que dejar a la vista un turno para que dé tiempo a leerlo; acercarse sin más se lee antes */
export function readingTime(entries: Pick<CombatLogEntry, 'text' | 'badge'>[]): number {
  const letters = entries.reduce((sum, e) => sum + e.text.length, 0);
  return Math.min(4000, (entries.some((e) => e.badge) ? 1000 : 400) + letters * 16);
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
