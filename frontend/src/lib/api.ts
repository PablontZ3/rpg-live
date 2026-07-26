// Cliente REST mínimo. Todo pasa por /api en el backend (ver main.ts:setGlobalPrefix).
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Error ${res.status} llamando a ${path}`);
  }
  return res.json();
}

export const api = {
  // --- Auth ---------------------------------------------------------------
  register: (data: { email: string; password: string; displayName: string; role: 'PLAYER' | 'MASTER' }) =>
    request('/auth/register', { method: 'POST', body: JSON.stringify(data) }),

  login: (data: { email: string; password: string }) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify(data) }),

  // --- Contenido ------------------------------------------------------------
  getContent: (type: string) => request(`/content/${type}`),

  // --- Personajes (independientes de campaña) -------------------------------
  getMyCharacters: (token: string) => request('/characters/mine', {}, token),
  getGlobalStats: (token: string) => request('/characters/mine/stats', {}, token),
  createCharacter: (data: { name: string; raceId: string; classId: string; appearance?: string }, token: string) =>
    request('/characters', { method: 'POST', body: JSON.stringify(data) }, token),
  updateCharacter: (id: string, data: { name?: string; appearance?: string; gold?: number }, token: string) =>
    request(`/characters/${id}`, { method: 'PATCH', body: JSON.stringify(data) }, token),
  deleteCharacter: (id: string, token: string) =>
    request(`/characters/${id}`, { method: 'DELETE' }, token),
  getCharacterHistory: (id: string, token: string) =>
    request(`/characters/${id}/history`, {}, token),
  getFullStats: (id: string, token: string) =>
    request(`/characters/${id}/full-stats`, {}, token),
  allocateStat: (id: string, stat: string, amount: number, token: string) =>
    request(`/characters/${id}/allocate-stat`, { method: 'POST', body: JSON.stringify({ stat, amount }) }, token),
  getSkillChoices: (id: string, token: string) =>
    request(`/characters/${id}/skill-choices`, {}, token),
  chooseSkill: (id: string, tier: number, skillId: string, token: string) =>
    request(`/characters/${id}/choose-skill`, { method: 'POST', body: JSON.stringify({ tier, skillId }) }, token),
  grantItem: (characterId: string, data: { itemId?: string; definition?: any; quantity?: number }, token: string) =>
    request(`/characters/${characterId}/inventory`, { method: 'POST', body: JSON.stringify(data) }, token),
  equipItem: (characterId: string, inventoryItemId: string, equipped: boolean, token: string) =>
    request(`/characters/${characterId}/inventory/${inventoryItemId}/equip`, { method: 'PATCH', body: JSON.stringify({ equipped }) }, token),
  useItem: (characterId: string, inventoryItemId: string, token: string, combatId?: string) =>
    request(`/characters/${characterId}/inventory/${inventoryItemId}/use`, { method: 'POST', body: JSON.stringify({ combatId }) }, token),
  adjustGold: (characterId: string, delta: number, token: string) =>
    request(`/characters/${characterId}/gold`, { method: 'PATCH', body: JSON.stringify({ delta }) }, token),
  adjustXp: (characterId: string, delta: number, token: string) =>
    request(`/characters/${characterId}/xp`, { method: 'PATCH', body: JSON.stringify({ delta }) }, token),

  // --- Campañas: descubrimiento y unión (lobby de jugador) -------------------
  getPublicCampaigns: () => request('/campaigns'),
  joinCampaign: (code: string, data: { password?: string; characterId: string }, token: string) =>
    request(`/campaigns/${code}/join`, { method: 'POST', body: JSON.stringify(data) }, token),
  leaveCampaign: (campaignId: string, token: string) =>
    request(`/campaigns/${campaignId}/leave`, { method: 'DELETE' }, token),
  setReady: (campaignId: string, isReady: boolean, token: string) =>
    request(`/campaigns/${campaignId}/ready`, { method: 'POST', body: JSON.stringify({ isReady }) }, token),
  reassignCharacter: (campaignId: string, userId: string, characterId: string, token: string) =>
    request(`/campaigns/${campaignId}/reassign-character`, { method: 'POST', body: JSON.stringify({ userId, characterId }) }, token),

  getScreenView: (code: string) => request(`/campaigns/${code}/screen`),
  getSpectatorToken: (code: string) => request<{ token: string }>(`/campaigns/${code}/spectator-token`),
  getCampaign: (code: string, token: string) => request(`/campaigns/${code}`, {}, token),

  // --- Campañas: panel del Máster --------------------------------------------
  getMasteredCampaigns: (token: string) => request('/campaigns/mastered', {}, token),
  createCampaign: (
    data: { name: string; description?: string; imageUrl?: string; password?: string; maxPlayers?: number; visibility?: 'PUBLIC' | 'PRIVATE' },
    token: string,
  ) => request('/campaigns', { method: 'POST', body: JSON.stringify(data) }, token),
  updateCampaign: (id: string, data: Record<string, unknown>, token: string) =>
    request(`/campaigns/${id}`, { method: 'PATCH', body: JSON.stringify(data) }, token),
  deleteCampaign: (id: string, token: string) =>
    request(`/campaigns/${id}`, { method: 'DELETE' }, token),
  openCampaign: (id: string, token: string) => request(`/campaigns/${id}/open`, { method: 'POST' }, token),
  closeCampaign: (id: string, token: string) => request(`/campaigns/${id}/close`, { method: 'POST' }, token),
  startGame: (id: string, token: string) => request(`/campaigns/${id}/start`, { method: 'POST' }, token),
  kickPlayer: (campaignId: string, userId: string, token: string) =>
    request(`/campaigns/${campaignId}/kick/${userId}`, { method: 'POST' }, token),
  addEnemy: (campaignId: string, data: { enemyId: string; displayName?: string }, token: string) =>
    request(`/campaigns/${campaignId}/enemies`, { method: 'POST', body: JSON.stringify(data) }, token),
  removeEnemy: (campaignId: string, enemyInstanceId: string, token: string) =>
    request(`/campaigns/${campaignId}/enemies/${enemyInstanceId}`, { method: 'DELETE' }, token),
  createQuest: (campaignId: string, data: { title: string; description: string }, token: string) =>
    request(`/campaigns/${campaignId}/quests`, { method: 'POST', body: JSON.stringify(data) }, token),
  setQuestCompleted: (campaignId: string, questId: string, completed: boolean, token: string) =>
    request(`/campaigns/${campaignId}/quests/${questId}`, { method: 'PATCH', body: JSON.stringify({ completed }) }, token),
  removeQuest: (campaignId: string, questId: string, token: string) =>
    request(`/campaigns/${campaignId}/quests/${questId}`, { method: 'DELETE' }, token),

  // --- Combate: recuperación tras recarga --------------------------------
  getActiveCombat: (campaignId: string, token: string) =>
    request(`/combats/campaign/${campaignId}/active`, {}, token),
};
