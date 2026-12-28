/** Por dónde va el máster en la aventura de cada campaña. Se guarda en su navegador: los jugadores no lo ven */
export interface AdventureProgress {
  adventureId: string;
  scene: number;
  done: string[]; // "escena:paso"
}

const key = (campaignId: string) => `rpg_adventure_${campaignId}`;

export function readAdventureProgress(campaignId: string): AdventureProgress | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key(campaignId)) ?? 'null');
    return saved && typeof saved.adventureId === 'string' && saved.scene >= 0 && Array.isArray(saved.done) ? saved : null;
  } catch {
    return null;
  }
}

export function saveAdventureProgress(campaignId: string, progress: AdventureProgress | null) {
  if (progress) localStorage.setItem(key(campaignId), JSON.stringify(progress));
  else localStorage.removeItem(key(campaignId));
}
