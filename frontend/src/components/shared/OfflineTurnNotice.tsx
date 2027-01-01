import { isOffline, participantName } from '@/lib/combat';
import { CombatParticipant } from '@/lib/types';

/** Le toca a alguien que no está: sin decirlo, parece que el combate se ha quedado colgado */
export function OfflineTurnNotice({ current, presence, masterId }: { current?: CombatParticipant; presence: { id: string }[]; masterId?: string }) {
  if (!isOffline(current, presence, masterId)) return null;
  return (
    <p role="status" className="text-sm text-gold-500 bg-gold-500/10 border border-gold-500 rounded-sm px-3 py-2">
      {current?.npc
        ? `${participantName(current)} lo lleva el máster, que no tiene conexión. Si no vuelve en un minuto (menos, si se está cortando a menudo), actuará por su cuenta.`
        : `${participantName(current)} no tiene conexión. Si no vuelve en un minuto (menos, si se está cortando a menudo), su turno pasará solo.`}
    </p>
  );
}
