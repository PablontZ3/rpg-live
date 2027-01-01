import { Ground } from './terrain';
import { CampaignMember, CombatObjective, CombatParticipant, CombatState, PvpRules, TurnStep } from './types';

/** Un participante es un personaje, un enemigo o un NPC: devuelve el que sea */
export function participantEntity(p?: CombatParticipant | null) {
  return p?.character ?? p?.enemy ?? p?.npc;
}

export function participantName(p?: CombatParticipant | null): string {
  return p?.character?.name ?? p?.enemy?.displayName ?? p?.npc?.name ?? '';
}

/**
 * El combate como estaba al acabar ese turno. Quien aún no había llegado (una
 * invocación) no sale; las que se borran al acabar el combate llegan en `gone`
 */
export function combatAt(state: CombatState, step: TurnStep): CombatState {
  const participants = [...state.participants, ...(state.gone ?? [])].filter((p) => step.board[p.id]).map((p) => {
    const { hp, x, y } = step.board[p.id];
    const kind = p.character ? 'character' : p.enemy ? 'enemy' : 'npc';
    return { ...p, posX: x, posY: y, [kind]: { ...participantEntity(p), currentHp: hp } } as CombatParticipant;
  });
  return { ...state, participants, round: step.round, turnIndex: participants.findIndex((p) => p.id === step.participantId) };
}

/** Cuánta vida ha ganado o perdido cada uno entre dos momentos del mismo combate */
export function hpChanges(before: CombatState | null, after: CombatState): Record<string, number> {
  if (before?.id !== after.id) return {};
  const old = new Map(before.participants.map((p) => [p.id, participantEntity(p)?.currentHp ?? 0]));
  return Object.fromEntries(after.participants.flatMap((p) => {
    const change = (participantEntity(p)?.currentHp ?? 0) - (old.get(p.id) ?? participantEntity(p)?.currentHp ?? 0);
    return change === 0 ? [] : [[p.id, change]];
  }));
}

const NAME_LETTERS = 5; // las que caben en una casilla

/**
 * Los nombres para el mapa, donde solo caben unas letras. A los que empiezan igual
 * se les quitan las palabras repetidas: de "Eco de Lúcia" y "Eco de Kesh" quedan
 * "Lúcia" y "Kesh". El número de "Goblin 2" va aparte.
 */
export function mapNames(names: string[]): string[] {
  const bases = names.map((name) => name.replace(/ \d+$/, ''));
  const start = (name: string) => name.slice(0, NAME_LETTERS).toLowerCase();
  return bases.map((name) => {
    const alike = bases.filter((other) => other !== name && start(other) === start(name));
    if (alike.length === 0) return name;
    const words = name.split(' ');
    const shared = Math.max(...alike.map((other) => {
      const theirs = other.split(' ');
      const i = words.findIndex((word, at) => word !== theirs[at]);
      return i < 0 ? words.length : i;
    }));
    if (shared === 0) return `${name.slice(0, 2)}…${name.slice(-2)}`; // Hechicero y Hechicera
    return words.slice(shared).join(' ') || name;
  });
}

export const isStanding = (p: CombatParticipant) => (participantEntity(p)?.currentHp ?? 0) > 0;

/** Del bando de los jugadores. Réplica de backend/src/combat/combat.sides.ts:isPartySide */
export const isPartySide = (p: CombatParticipant) => !p.enemy || !!p.isAlly;

/** Luchan juntos. Réplica de backend/src/combat/combat.sides.ts:sameSide: entre jugadores, solo los del mismo equipo */
export const sameSide = (a: CombatParticipant, b: CombatParticipant) => isPartySide(a) === isPartySide(b) && (a.team ?? null) === (b.team ?? null);

/** Las reglas de un combate entre jugadores, en una línea */
export function describePvp(rules: PvpRules): string {
  return [
    rules.mode === 'teams' ? 'por equipos' : 'todos contra todos',
    rules.firstBlood ? 'a primera sangre: pierde quien reciba la primera herida' : null,
    rules.lethal ? 'a muerte: al acabar nadie recupera la vida' : 'al acabar todos recuperan la vida y el recurso que tenían',
    rules.allowItems ? null : 'sin objetos',
    rules.xpPrize > 0 ? `${rules.xpPrize} de experiencia para quien gane` : null,
  ].filter(Boolean).join(' · ');
}

export function distanceBetween(a: CombatParticipant, b: CombatParticipant): number {
  if (a.posX === null || a.posY === null || b.posX === null || b.posY === null) return 0;
  return Math.abs(a.posX - b.posX) + Math.abs(a.posY - b.posY);
}

/**
 * A quién más golpea un área centrada en `target`. Réplica de resolveDamageSkill en
 * backend/src/combat/combat-attack.service.ts: solo enemigos en pie, y sin un muro en medio. Un
 * encantado golpearía a los suyos, pero un jugador encantado no puede atacar.
 */
export function alsoStruck(actor: CombatParticipant, target: CombatParticipant, area: number | 'all', participants: CombatParticipant[], ground: Ground): CombatParticipant[] {
  return participants.filter((p) =>
    p.id !== actor.id && p.id !== target.id && isStanding(p) && !sameSide(actor, p) &&
    (area === 'all' || (distanceBetween(target, p) <= area && canSee(ground, target, p))));
}

/** No hay ningún muro entre los dos */
export function canSee(ground: Ground, a: CombatParticipant, b: CombatParticipant): boolean {
  if (a.posX === null || a.posY === null || b.posX === null || b.posY === null) return true;
  return ground.sees({ x: a.posX, y: a.posY }, { x: b.posX, y: b.posY });
}

const LISTED_NAMES = 3;

/** «Goblin, Orco y 2 más» */
export function shortList(names: string[]): string {
  const shown = names.length > LISTED_NAMES ? [...names.slice(0, LISTED_NAMES - 1), `${names.length - LISTED_NAMES + 1} más`] : names;
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} y ${shown[shown.length - 1]}`;
}

/** El combate es de la otra escena: a este personaje no le afecta. Réplica de backend/src/access/access.service.ts:isFightElsewhere */
export function isFightElsewhere(participants: CombatParticipant[], members: CampaignMember[], characterId: string): boolean {
  const me = members.find((m) => m.character?.id === characterId);
  if (!me) return false;
  const fighting = new Set(participants.map((p) => p.character?.id));
  return members.every((m) => (m.scene ?? null) !== (me.scene ?? null) || !fighting.has(m.character?.id));
}

/** Está encima o al lado de su casilla, o no tiene ninguna. Réplica de combat.objectives.ts:isWithinReach */
export function isWithinReach(objective: CombatObjective, p: CombatParticipant): boolean {
  if (objective.posX === null || objective.posY === null || p.posX === null || p.posY === null) return true;
  return Math.abs(objective.posX - p.posX) + Math.abs(objective.posY - p.posY) <= 1;
}

/** Ya no pelea sin que lo hayan derribado */
export const wayOutText = (p: CombatParticipant) => (p.leftAs === 'surrendered' ? 'se ha rendido' : p.leftAs === 'fled' ? 'ha huido' : null);

/** Quien ha fallado las tres salvaciones: ya no tira, pero puede animar */
export const isOut = (p: CombatParticipant) => !!p.character && !isStanding(p) && p.team == null && (p.deathFailures ?? 0) >= 3;

/** Nadie más puede acabar en su casilla. Réplica de backend/src/combat/combat.sides.ts:holdsCell */
export const holdsCell = (p: CombatParticipant) => isStanding(p) || (!!p.character && p.team == null && !isOut(p));

/** A quién le va a llegar el turno, empezando por quien lo tiene. Los vencidos no salen; un personaje caído que aún tira para levantarse, sí */
export function upcoming({ participants, turnIndex }: CombatState): { participant: CombatParticipant; nextRound: boolean }[] {
  return participants
    .map((_, i) => (turnIndex + i) % participants.length)
    .map((at) => ({ participant: participants[at], nextRound: at < turnIndex }))
    .filter(({ participant }, i) => i === 0 || holdsCell(participant));
}

/** Cómo está alguien, sin decir su vida */
export function healthText(hp: number, maxHp: number): string {
  const left = hp / Math.max(maxHp, hp, 1);
  return left <= 0 ? 'fuera de combate' : left <= 0.25 ? 'a punto de caer' : left <= 0.5 ? 'con heridas graves' : left < 1 ? 'con heridas leves' : 'sin un rasguño';
}

/** Quién se lleva los golpes que le dirijan, si sigue en pie y a su lado */
export function guardianOf(p: CombatParticipant, participants: CombatParticipant[]): CombatParticipant | undefined {
  return participants.find((g) => g.id === p.guardedById && isStanding(g) && distanceBetween(g, p) <= 1);
}

/** Cómo va la tirada de salvación de un personaje caído. Las reglas están en backend/src/combat/combat.death.ts */
export function deathSaveText(p: CombatParticipant): string | null {
  if (!p.character || isStanding(p) || p.team != null) return null;
  const { deathSuccesses: won = 0, deathFailures: lost = 0 } = p;
  if (lost >= 3) return 'Tres fallos: solo puede levantarlo un compañero.';
  return `Salvación: ${won} de 3 éxitos, ${lost} de 3 fallos.`;
}

/** Quien lo lleva no está conectado: su jugador o, si es un NPC del máster, el máster */
export function isOffline(p: CombatParticipant | null | undefined, presence: { id: string }[], masterId?: string): boolean {
  if (presence.length === 0) return false; // aún no ha llegado la lista: quien la mira siempre está en ella
  const playedBy = p?.npc?.controlledByMaster ? masterId : p?.character?.ownerId;
  return !!playedBy && !presence.some((user) => user.id === playedBy);
}
