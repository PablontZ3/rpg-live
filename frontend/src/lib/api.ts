import { ChatMessage, DiceRollResult, NpcInstance, Shop, StartingState } from './types';

// Cliente REST mínimo. Todo pasa por /api en el backend (ver main.ts:setGlobalPrefix).
import { API_URL } from './server';

// Helper para retry con backoff exponencial
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  delayMs = 1000,
  shouldRetry: (error: Error) => boolean = () => true
): Promise<T> {
  let lastError: Error;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;

      // No reintentar si no debemos (ej: errores 4xx)
      if (!shouldRetry(lastError)) {
        throw lastError;
      }

      // Si es el último intento, lanzar el error
      if (attempt === maxRetries) {
        throw lastError;
      }

      // Esperar con backoff exponencial antes del siguiente intento
      const delay = delayMs * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError!;
}

async function request<T>(path: string, options: RequestInit = {}, token?: string, useRetry = false): Promise<T> {
  const executeRequest = async () => {
    try {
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

        // Mensajes de error user-friendly según el código de estado
        let errorMessage = body.message;

        if (!errorMessage) {
          switch (res.status) {
            case 400:
              errorMessage = 'Los datos enviados no son válidos. Verifica e intenta de nuevo.';
              break;
            case 401:
              errorMessage = 'Tu sesión ha expirado. Por favor, inicia sesión nuevamente.';
              break;
            case 403:
              errorMessage = 'No tienes permiso para realizar esta acción.';
              break;
            case 404:
              errorMessage = 'No se encontró el recurso solicitado.';
              break;
            case 409:
              errorMessage = 'Ya existe un recurso con esos datos.';
              break;
            case 500:
              errorMessage = 'Error del servidor. Por favor, intenta más tarde.';
              break;
            default:
              errorMessage = `Error ${res.status}: No se pudo completar la operación.`;
          }
        }

        const error = new Error(errorMessage) as Error & { status: number };
        error.status = res.status;
        throw error;
      }

      return res.json();
    } catch (error) {
      // Errores de red (sin conexión, timeout, etc.)
      if (error instanceof TypeError && error.message === 'Failed to fetch') {
        throw new Error('No se pudo conectar al servidor. Verifica tu conexión a internet.');
      }
      throw error;
    }
  };

  // Solo reintentar operaciones GET y solo en errores 5xx o de red
  const isGetRequest = !options.method || options.method === 'GET';
  if (useRetry && isGetRequest) {
    return retryWithBackoff(executeRequest, 3, 1000, (error: any) => {
      // Reintentar solo en errores de red o 5xx
      return !error.status || error.status >= 500;
    });
  }

  return executeRequest();
}

export const api = {
  // --- Auth ---------------------------------------------------------------
  register: (data: { email: string; password: string; displayName: string }) =>
    request('/auth/register', { method: 'POST', body: JSON.stringify(data) }),

  login: (data: { email: string; password: string }) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify(data) }),

  // --- Contenido ------------------------------------------------------------
  getContent: (type: string) => request(`/content/${type}`, {}, undefined, true),

  // --- Personajes (independientes de campaña) -------------------------------
  getMyCharacters: (token: string) => request('/characters/mine', {}, token),
  getGlobalStats: (token: string) => request('/characters/mine/stats', {}, token),
  previewCharacter: (choice: { raceId: string; classId: string; backgroundId: string }, token: string) =>
    request<StartingState>(`/characters/preview?${new URLSearchParams(choice)}`, {}, token),
  createCharacter: (data: { name: string; raceId: string; classId: string; backgroundId: string; appearance?: string }, token: string) =>
    request('/characters', { method: 'POST', body: JSON.stringify(data) }, token),
  updateCharacter: (id: string, data: { name?: string; appearance?: string }, token: string) =>
    request(`/characters/${id}`, { method: 'PATCH', body: JSON.stringify(data) }, token),
  deleteCharacter: (id: string, token: string) =>
    request(`/characters/${id}`, { method: 'DELETE' }, token),
  getCharacterHistory: (id: string, token: string) =>
    request(`/characters/${id}/history`, {}, token),
  getFullStats: (id: string, token: string) =>
    request(`/characters/${id}/full-stats`, {}, token),
  allocateStat: (id: string, stat: string, amount: number, token: string) =>
    request(`/characters/${id}/allocate-stat`, { method: 'POST', body: JSON.stringify({ stat, amount }) }, token),
  getSkillTree: (id: string, token: string) =>
    request(`/characters/${id}/skill-choices`, {}, token),
  chooseSkill: (id: string, data: { tier: number; skillId: string }, token: string) =>
    request(`/characters/${id}/choose-skill`, { method: 'POST', body: JSON.stringify(data) }, token),
  grantItem: (characterId: string, data: { itemId: string; quantity?: number }, token: string) =>
    request(`/characters/${characterId}/inventory`, { method: 'POST', body: JSON.stringify(data) }, token),
  equipItem: (characterId: string, inventoryItemId: string, slot: string | null, token: string) =>
    request(`/characters/${characterId}/inventory/${inventoryItemId}/equip`, { method: 'PATCH', body: JSON.stringify({ slot }) }, token),
  useItem: (characterId: string, inventoryItemId: string, token: string, targetId?: string) =>
    request(`/characters/${characterId}/inventory/${inventoryItemId}/use`, { method: 'POST', body: JSON.stringify({ targetId }) }, token),
  adjustMp: (characterId: string, delta: number, token: string) =>
    request(`/characters/${characterId}/mp`, { method: 'PATCH', body: JSON.stringify({ delta }) }, token),
  discardItem: (characterId: string, inventoryItemId: string, quantity: number, token: string) =>
    request(`/characters/${characterId}/inventory/${inventoryItemId}/discard`, { method: 'POST', body: JSON.stringify({ quantity }) }, token),

  // --- Tienda, intercambio y fabricación (con el personaje que se lleva en la campaña) ---
  getShops: () => request<Shop[]>('/shops', {}, undefined, true),
  setShop: (campaignId: string, shopId: string | null, token: string) =>
    request(`/campaigns/${campaignId}/shop`, { method: 'PUT', body: JSON.stringify({ shopId }) }, token),
  buyItem: (campaignId: string, data: { itemId: string; quantity: number }, token: string) =>
    request(`/campaigns/${campaignId}/shop/buy`, { method: 'POST', body: JSON.stringify(data) }, token),
  sellItem: (campaignId: string, data: { inventoryItemId: string; quantity: number }, token: string) =>
    request(`/campaigns/${campaignId}/shop/sell`, { method: 'POST', body: JSON.stringify(data) }, token),
  giveItem: (campaignId: string, data: { inventoryItemId: string; toCharacterId: string; quantity: number }, token: string) =>
    request(`/campaigns/${campaignId}/give`, { method: 'POST', body: JSON.stringify(data) }, token),
  craft: (campaignId: string, recipeId: string, token: string) =>
    request(`/campaigns/${campaignId}/craft`, { method: 'POST', body: JSON.stringify({ recipeId }) }, token),

  adjustGold: (characterId: string, delta: number, token: string) =>
    request(`/characters/${characterId}/gold`, { method: 'PATCH', body: JSON.stringify({ delta }) }, token),
  adjustXp: (characterId: string, delta: number, token: string) =>
    request(`/characters/${characterId}/xp`, { method: 'PATCH', body: JSON.stringify({ delta }) }, token),

  // --- Campañas: descubrimiento y unión (lobby de jugador) -------------------
  getPublicCampaigns: () => request('/campaigns', {}, undefined, true),
  joinCampaign: (code: string, data: { password?: string; characterId: string }, token: string) =>
    request(`/campaigns/${code}/join`, { method: 'POST', body: JSON.stringify(data) }, token),
  getPlayedCampaigns: (token: string) => request('/campaigns/playing', {}, token),
  leaveCampaign: (campaignId: string, token: string) =>
    request(`/campaigns/${campaignId}/leave`, { method: 'DELETE' }, token),
  setReady: (campaignId: string, isReady: boolean, token: string) =>
    request(`/campaigns/${campaignId}/ready`, { method: 'POST', body: JSON.stringify({ isReady }) }, token),
  reassignCharacter: (campaignId: string, userId: string, characterId: string, token: string) =>
    request(`/campaigns/${campaignId}/reassign-character`, { method: 'POST', body: JSON.stringify({ userId, characterId }) }, token),

  getScreenView: (code: string, token?: string) => request(`/campaigns/${code}/screen`, {}, token, true),
  getSpectatorToken: (code: string, token?: string) => request<{ token: string }>(`/campaigns/${code}/spectator-token`, {}, token, true),
  getCampaign: (code: string, token: string) => request(`/campaigns/${code}`, {}, token, true),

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
  readmitPlayer: (campaignId: string, userId: string, token: string) =>
    request(`/campaigns/${campaignId}/readmit/${userId}`, { method: 'POST' }, token),
  setCampaignStatus: (campaignId: string, status: 'EXPLORATION' | 'PAUSED' | 'FINISHED', token: string) =>
    request(`/campaigns/${campaignId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }, token),
  addEnemy: (campaignId: string, data: { enemyId: string; displayName?: string }, token: string) =>
    request(`/campaigns/${campaignId}/enemies`, { method: 'POST', body: JSON.stringify(data) }, token),
  removeEnemy: (campaignId: string, enemyInstanceId: string, token: string) =>
    request(`/campaigns/${campaignId}/enemies/${enemyInstanceId}`, { method: 'DELETE' }, token),
  createNpc: (campaignId: string, data: Omit<NpcInstance, 'id'>, token: string) =>
    request(`/campaigns/${campaignId}/npcs`, { method: 'POST', body: JSON.stringify(data) }, token),
  updateNpc: (campaignId: string, npcId: string, data: Partial<Omit<NpcInstance, 'id'>>, token: string) =>
    request(`/campaigns/${campaignId}/npcs/${npcId}`, { method: 'PATCH', body: JSON.stringify(data) }, token),
  removeNpc: (campaignId: string, npcId: string, token: string) =>
    request(`/campaigns/${campaignId}/npcs/${npcId}`, { method: 'DELETE' }, token),
  getChatHistory: (campaignId: string, token: string) =>
    request<ChatMessage[]>(`/chat/${campaignId}/messages`, {}, token),
  getDiceHistory: (campaignId: string, token: string) =>
    request<DiceRollResult[]>(`/dice/${campaignId}/rolls`, {}, token),
  createQuest: (campaignId: string, data: { title: string; description: string }, token: string) =>
    request(`/campaigns/${campaignId}/quests`, { method: 'POST', body: JSON.stringify(data) }, token),
  setQuestCompleted: (campaignId: string, questId: string, completed: boolean, token: string) =>
    request(`/campaigns/${campaignId}/quests/${questId}`, { method: 'PATCH', body: JSON.stringify({ completed }) }, token),
  removeQuest: (campaignId: string, questId: string, token: string) =>
    request(`/campaigns/${campaignId}/quests/${questId}`, { method: 'DELETE' }, token),
};
