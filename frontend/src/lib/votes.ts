import { CampaignMember, GameEvent } from './types';

/** Las decisiones antiguas guardan solo el texto de cada opción */
export const optionLabel = (option: string | { label: string }) => (typeof option === 'string' ? option : option.label);

/** Los personajes que prefieren esa opción. Quien ya no está en la campaña no cuenta */
export const votersOf = (event: GameEvent, label: string, members: CampaignMember[]): string[] =>
  members.filter((m) => event.votes?.[m.userId] === label).map((m) => m.character?.name ?? m.user?.displayName ?? 'Jugador');
