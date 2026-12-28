import { localizeName } from './stats';

/** Lo que da una misión a cada uno: "50 XP, 20 de oro, 2 × Poción de Vida" */
export function questReward(quest: any, itemTemplates: any[]): string {
  return [
    ...(quest.xpReward ? [`${quest.xpReward} XP`] : []),
    ...(quest.goldReward ? [`${quest.goldReward} de oro`] : []),
    ...((quest.itemRewards ?? []) as { itemId: string; quantity: number }[]).map((r) => `${r.quantity > 1 ? `${r.quantity} × ` : ''}${localizeName(itemTemplates, r.itemId)}`),
  ].join(', ');
}
