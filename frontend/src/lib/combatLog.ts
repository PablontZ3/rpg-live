import { DiceRollResult } from './types';

/**
 * Traduce las acciones de combate que manda el servidor (`lastAction`,
 * `turnLog`, `statusLog`) a frases y tiradas. Es el único sitio que conoce la
 * forma de esos datos: las pantallas solo pintan `CombatLogEntry`.
 */
export interface CombatLogEntry {
  id: number;
  tone: 'hit' | 'crit' | 'miss' | 'heal' | 'info';
  text: string;
  /** Desglose de dados; los turnos de enemigos no lo traen */
  detail?: string;
}

type NewEntry = Omit<CombatLogEntry, 'id'>;

/** El servidor manda `{ type, result }`; las pantallas leen el resultado sin anidar */
export function flattenAction(action: any) {
  if (!action?.result) return action;
  const { result, ...rest } = action;
  return { ...rest, ...result };
}

function nameOf(participants: any[], snapshot: any, fallback: string): string {
  const p = participants?.find((x) => x.id === snapshot?.participantId);
  return p?.character?.name ?? p?.enemy?.displayName ?? p?.npc?.name ?? fallback;
}

/** Lo que ha provocado además del golpe (estados, curas, daño en área), ya redactado por el servidor */
const effectsText = (a: any) => (a.effects?.length > 0 ? ` ${a.effects.join('. ')}.` : '');

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function signed(n: number): string {
  return n < 0 ? `− ${Math.abs(n)}` : `+ ${n}`;
}

function attackBreakdown(a: any): string {
  return `${a.attackRoll} ${signed(a.attackerModifier)} (${a.attackStatAbbr})` +
    `${a.attackTotal !== a.attackRoll + a.attackerModifier ? ` ${signed(a.attackTotal - a.attackRoll - a.attackerModifier)} (precisión)` : ''}` +
    ` = ${a.attackTotal} vs Armadura ${a.targetArmor}`;
}

function damageBreakdown(a: any): { label: string; formula: string } {
  if (a.weaponRolls) {
    const parts = [a.weaponRolls.join(' + ')];
    if (a.weaponStatModifier) parts.push(`${signed(a.weaponStatModifier.value)} (${a.weaponStatModifier.abbr})`);
    if (a.weaponFlatModifier) parts.push(signed(a.weaponFlatModifier));
    if (a.bonusDamageRoll) parts.push(`+ ${a.bonusDamageRoll} (extra ${a.bonusDamageDie})`);
    return { label: `Arma ${a.weaponNotation}`, formula: parts.join(' ') };
  }
  const die = typeof a.damageDie === 'number' ? `d${a.damageDie}` : a.damageDie;
  return {
    label: `Daño ${die}`,
    formula: `${a.damageRoll}${a.mainStatValue ? ` ${signed(a.mainStatValue)} (${a.mainStatAbbr})` : ''}`,
  };
}

/** Frase para un ataque o habilidad ya resuelto; null si la acción no es ninguna de las dos (mover, pasar turno...) */
export function describeAction(action: any, participants: any[]): NewEntry | null {
  // Usar un objeto: el servidor manda la frase ya hecha
  if (action?.type === 'item') return action.message ? { tone: 'info', text: action.message } : null;
  if (!action?.actor || !action?.target) return null;
  const actor = action.actorName ?? action.enemyName ?? nameOf(participants, action.actor, 'Alguien');
  const target = action.targetName ?? nameOf(participants, action.target, 'su objetivo');
  const withSkill = action.skill ? ` con ${action.skill.name}` : '';
  const step = action.moved ? ` Se mueve ${plural(action.moved, 'casilla', 'casillas')}.` : '';

  if (action.outOfRange) {
    return { tone: 'info', text: `${actor} no llega hasta ${target}.${step} Conserva su acción.` };
  }
  if (action.isSupport) {
    const self = action.actor.participantId === action.target.participantId;
    const effect = action.healing > 0 && !action.effects?.length ? `: recupera ${action.healing} de vida` : '';
    return { tone: 'heal', text: `${actor} usa ${action.skill?.name ?? 'una habilidad'}${self ? '' : ` sobre ${target}`}${effect}.${effectsText(action)}${step}` };
  }
  if (action.attackRoll === undefined) return null;

  const verb = action.isOpportunityAttack ? 'aprovecha y ataca a' : 'ataca a';
  const detail = `d20: ${attackBreakdown(action)}`;
  if (!action.hit) return { tone: 'miss', text: `${actor} ${verb} ${target}${withSkill} y falla.${effectsText(action)}${step}`, detail };

  const damage = damageBreakdown(action);
  const down = action.targetHpAfter <= 0 ? ` ${target} cae.` : '';
  return {
    tone: action.isCritical ? 'crit' : 'hit',
    text: `${actor} ${verb} ${target}${withSkill}: ${action.isCritical ? '¡crítico! ' : ''}${action.damage} de daño.${effectsText(action)}${down}${step}`,
    detail: `${detail} · ${damage.label}: ${damage.formula}`,
  };
}

/** Turnos de enemigos y estados alterados que se resolvieron al avanzar el turno */
export function describeTurnLogs(state: any): NewEntry[] {
  const ticks = (state?.statusLog ?? []).map((t: any): NewEntry => {
    const who = t.targetName ?? 'Alguien';
    if (t.type === 'damage_per_turn') {
      return { tone: 'hit', text: `${who} sufre ${t.hpBefore - t.hpAfter} de daño (${t.effectName}).${t.hpAfter <= 0 ? ` ${who} cae.` : ''}` };
    }
    if (t.type === 'heal_per_turn') return { tone: 'heal', text: `${who} recupera ${t.hpAfter - t.hpBefore} de vida (${t.effectName}).` };
    return { tone: 'info', text: `${who} no puede actuar este turno (${t.effectName}).` };
  });
  const turns = (state?.turnLog ?? []).map((t: any): NewEntry => {
    if (t.isSupport) return { tone: 'info', text: `${t.actorName} usa ${t.skillName ?? 'una habilidad'}.${effectsText(t)}` };
    const base = `${t.actorName} ataca a ${t.targetName}${t.skillName ? ` con ${t.skillName}` : ''}`;
    if (!t.hit) return { tone: 'miss', text: `${base} y falla.${effectsText(t)}` };
    return { tone: t.isCritical ? 'crit' : 'hit', text: `${base}: ${t.isCritical ? '¡crítico! ' : ''}${t.damage} de daño.${effectsText(t)}` };
  });
  return [...ticks, ...turns];
}

/** Las mismas tiradas, en el formato del panel de dados */
export function actionToDiceRolls(action: any, participants: any[]): DiceRollResult[] {
  if (action?.attackRoll === undefined) return [];
  const actor = action.actorName ?? action.enemyName ?? nameOf(participants, action.actor, 'Ataque');
  const rolls: DiceRollResult[] = [{
    expression: 'd20 (ataque)',
    sides: 20,
    result: attackBreakdown(action),
    visibility: 'all',
    rolledBy: `${actor}: ${action.hit ? (action.isCritical ? '¡crítico!' : 'impacto') : 'fallo'}`,
  }];
  if (action.hit) {
    const damage = damageBreakdown(action);
    rolls.push({ expression: damage.label, sides: 0, result: damage.formula, visibility: 'all', rolledBy: `→ ${action.damage} de daño total` });
  }
  return rolls;
}
