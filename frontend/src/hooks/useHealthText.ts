import { createContext, useContext } from 'react';
import { healthText, isPartySide, participantEntity } from '@/lib/combat';
import { CombatParticipant } from '@/lib/types';
import { useCatalog } from './useCatalog';

/** El máster ha pedido que los jugadores no vean la vida exacta de los enemigos. Lo pone la pantalla del jugador */
export const HideEnemyHp = createContext(false);

/** Cómo se cuenta la vida de cada uno a quien mira: «35 HP» o, si es un enemigo y el máster la oculta, «malherido» */
export function useHealthText(): (p: CombatParticipant) => string {
  const hidden = useContext(HideEnemyHp);
  const templates = useCatalog('enemies');
  return (p) => {
    const hp = participantEntity(p)?.currentHp ?? 0;
    if (!hidden || isPartySide(p)) return `${hp} HP`;
    return healthText(hp, templates.find((t) => t.id === p.enemy?.enemyId)?.hp ?? hp);
  };
}
