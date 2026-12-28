import { Fragment } from 'react';
import { participantName, sameSide } from '@/lib/combat';
import { CombatLogEntry } from '@/lib/combatLog';
import { teamStyle } from '@/lib/teams';
import { CombatParticipant } from '@/lib/types';
import { sideColor } from './ParticipantIcon';

/** El color de cada uno en las frases. Entre jugadores, en rojo los rivales de quien mira; si no lucha, el de cada equipo */
export function nameColor(p: CombatParticipant, me?: CombatParticipant): string {
  if (!p.team) return sideColor(p);
  if (!me) return teamStyle(p.team).text;
  return sameSide(p, me) ? 'text-arcane-400' : 'text-ember-400';
}

/** Una frase del combate con cada nombre del color de su bando */
export function CombatText({ text, participants, me }: { text: string; participants: CombatParticipant[]; me?: CombatParticipant }) {
  // De más largo a más corto: «Goblin Arquero 2» antes que «Goblin»
  const byName = new Map(participants.map((p) => [participantName(p), p]));
  const names = [...byName.keys()].filter(Boolean).sort((a, b) => b.length - a.length);
  if (names.length === 0) return <>{text}</>;
  const escaped = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = text.split(new RegExp(`(?<![\\p{L}\\d])(${escaped.join('|')})(?![\\p{L}\\d])`, 'u'));
  return <>{parts.map((part, i) => (i % 2 === 1 ? <strong key={i} className={`font-semibold ${nameColor(byName.get(part)!, me)}`}>{part}</strong> : <Fragment key={i}>{part}</Fragment>))}</>;
}

const BADGE: Record<CombatLogEntry['tone'], string> = {
  hit: 'border-ember-600 text-ember-400',
  crit: 'border-gold-500 bg-gold-500/15 text-gold-400',
  miss: 'border-stone-600 text-parchment-700',
  heal: 'border-arcane-500 text-arcane-400',
  info: 'border-stone-600 text-parchment-500',
};

/** El resultado de un vistazo: −6, +8, Falla */
export function CombatBadge({ entry, big = false }: { entry: CombatLogEntry; big?: boolean }) {
  if (!entry.badge) return null;
  return <span className={`shrink-0 rounded-sm border px-1.5 font-mono font-bold ${big ? 'text-xl py-0.5' : 'text-sm'} ${BADGE[entry.tone]}`}>{entry.badge}</span>;
}

/** Le ha pasado a este personaje, o lo ha hecho él. El área y los estados solo lo nombran en la frase */
export function concerns(entry: CombatLogEntry, me?: CombatParticipant): boolean {
  return !!me && (entry.targetId === me.id || entry.actorId === me.id || entry.text.includes(participantName(me)));
}
