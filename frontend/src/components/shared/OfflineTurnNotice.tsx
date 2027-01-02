import { isOffline, isStanding, participantName } from '@/lib/combat';
import { CombatParticipant } from '@/lib/types';

/** Le toca a alguien que no está: sin decirlo, parece que el combate se ha quedado colgado */
export function OfflineTurnNotice({ current, participants, presence, masterId }: { current?: CombatParticipant; participants: CombatParticipant[]; presence: { id: string }[]; masterId?: string }) {
  if (!isOffline(current, presence, masterId)) return null;
  // Sin otro jugador en pie y conectado, el servidor no le quita el turno (combat-turn.service.ts:isSomeoneWaiting)
  const someoneWaits = participants.some((p) => p.id !== current?.id && p.character && isStanding(p) && !isOffline(p, presence));
  const name = participantName(current);
  return (
    <p role="status" className="text-sm text-gold-500 bg-gold-500/10 border border-gold-500 rounded-sm px-3 py-2">
      {!someoneWaits
        ? `${name} no puede jugar su turno: ${current?.npc ? 'lo lleva el máster, que no tiene conexión' : 'no tiene conexión'}. Como no hay nadie más en pie y conectado, se le espera${current?.npc ? '' : '; el máster puede forzar el turno'}.`
        : current?.npc
          ? `${name} lo lleva el máster, que no tiene conexión. Si no vuelve en un minuto (menos, si se está cortando a menudo), actuará por su cuenta.`
          : `${name} no tiene conexión. Si no vuelve en un minuto (menos, si se está cortando a menudo), su turno pasará solo.`}
    </p>
  );
}
