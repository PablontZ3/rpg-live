import { CampaignMember } from './types';

/** A quién habla el máster con el grupo separado. Réplica de backend/src/campaigns/scenes.ts */
export type Audience = 'all' | 'main' | 'apart';

/** Cómo se llama la otra escena, o null si el grupo está junto */
export const otherScene = (members: CampaignMember[]): string | null => members.find((m) => m.scene)?.scene ?? null;

/** Entre quiénes se queda algo que no era para todos: "Ana y Leo" */
export function recipientNames(recipientIds: string[] | undefined, members: CampaignMember[]): string | null {
  if (!recipientIds?.length) return null;
  const names = members.filter((m) => recipientIds.includes(m.userId)).map((m) => m.character?.name ?? m.user?.displayName ?? 'Jugador');
  return names.length > 0 ? new Intl.ListFormat('es', { type: 'conjunction' }).format(names) : null;
}
