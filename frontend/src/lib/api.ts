import { Audience } from './scenes';
import { OwnPlace } from './world';
import { Account, AdventureProgress, CharacterStyle, AuthPayload, BranchStory, ChatMessage, Chronicle, DeedClash, DeedDraft, DiceRollResult, GameEvent, GroupNote, Journey, LoginProvider, NpcInstance, OauthResult, PointHistoryData, Shop, ShopsHere, StartingState, Whereabouts, WorldPosition, WorldTree } from './types';

// Cliente REST mínimo. Todo pasa por /api en el backend (ver main.ts:setGlobalPrefix).
import { API_URL } from './server';
import { startActivity } from './activity';
import { reportExpiredSession } from './session';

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

/** Lo que se envió y se quedó sin respuesta: petición → su clave. Si se repite, el servidor sabe que es la misma */
const unanswered = new Map<string, string>();
/** `crypto.randomUUID` no existe fuera de https o localhost, y a la partida se entra por la IP */
const newKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const NETWORK_ERROR = 'No se pudo conectar con el servidor.';

/**
 * Sin respuesta no se sabe si la acción llegó a hacerse. Se reintenta un par de
 * veces con la misma clave (`Idempotency-Key`), y el servidor contesta lo de la
 * primera vez sin repetirla (backend/src/common/idempotency.interceptor.ts).
 */
async function sendOnce<T>(path: string, options: RequestInit, token: string): Promise<T> {
  const id = `${options.method} ${path} ${options.body ?? ''}`;
  const pending = unanswered.get(id);
  const key = pending ?? newKey();
  const headers = { ...options.headers, 'Idempotency-Key': key };
  try {
    const { body, replayed } = await retryWithBackoff(() => call<T>(path, { ...options, headers }, token), 2, 1000, (error: any) => !error.status);
    unanswered.delete(id);
    const message = (body as any)?.message;
    // Lo ha pulsado otra vez, pero ya estaba hecho: que no crea que lo tiene doble
    return pending && replayed && message ? { ...body, message: `${message} Ya estaba hecho antes del corte: no se ha repetido.` } : body;
  } catch (error: any) {
    if (error.status) {
      unanswered.delete(id);
      throw error;
    }
    unanswered.set(id, key);
    throw new Error(`${NETWORK_ERROR} No sabemos si ha llegado a hacerse; puedes repetirlo, no se hará dos veces.`);
  }
}

async function call<T>(path: string, options: RequestInit, token?: string): Promise<{ body: T; replayed: boolean }> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
    text = await res.text(); // también se puede cortar a mitad de la respuesta
  } catch {
    // Cada navegador lo redacta a su manera ("Failed to fetch", "Load failed"...)
    throw new Error(`${NETWORK_ERROR} Verifica tu conexión a internet.`);
  }

  let body: any;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = {};
  }
  if (res.ok) return { body, replayed: res.headers.get('Idempotent-Replay') === 'true' };

  const expired = res.status === 401 && !!token;
  if (expired) reportExpiredSession(token!);
  const error = new Error(expired ? 'Tu sesión ha caducado. Entra otra vez.' : body?.message || defaultMessage(res.status)) as Error & { status: number };
  error.status = res.status;
  throw error;
}

function defaultMessage(status: number): string {
  switch (status) {
    case 400: return 'Los datos enviados no son válidos. Verifica e intenta de nuevo.';
    case 403: return 'No tienes permiso para realizar esta acción.';
    case 404: return 'No se encontró el recurso solicitado.';
    case 409: return 'Ya existe un recurso con esos datos.';
    case 500: return 'Error del servidor. Por favor, intenta más tarde.';
    default: return `Error ${status}: No se pudo completar la operación.`;
  }
}

async function request<T>(path: string, options: RequestInit = {}, token?: string, useRetry = false): Promise<T> {
  const isGetRequest = !options.method || options.method === 'GET';
  if (!isGetRequest) {
    const finish = startActivity('Un momento…');
    try {
      return await (token ? sendOnce<T>(path, options, token) : call<T>(path, options).then((r) => r.body));
    } finally {
      finish();
    }
  }
  const executeRequest = async () => (await call<T>(path, options, token)).body;

  // Solo reintentar operaciones GET y solo en errores 5xx o de red
  if (useRetry) {
    return retryWithBackoff(executeRequest, 3, 1000, (error: any) => {
      // Reintentar solo en errores de red o 5xx
      return !error.status || error.status >= 500;
    });
  }

  return executeRequest();
}

/** El código de recuperación solo llega al crear la cuenta o al usar el anterior */
type AuthResult = AuthPayload & { recoveryCode?: string };

/** Con la cookie que recuerda la entrada con otra plataforma (backend/src/auth/oauth.controller.ts) */
const oauth = <T>(path: string, data: object = {}, token?: string) =>
  request<T>(`/auth/oauth/${path}`, { method: 'POST', body: JSON.stringify(data), credentials: 'include' }, token);

/** Lo que devuelven como mucho `getChatHistory` y `getEventHistory`: con menos, no queda nada anterior. Réplica de backend/src/common/history.ts */
export const HISTORY_PAGE = 100;

export const api = {
  // --- Auth ---------------------------------------------------------------
  register: (data: { email: string; password: string; displayName: string }) =>
    request<AuthResult>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),

  login: (data: { email: string; password: string }) =>
    request<AuthResult>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),

  recoverPassword: (data: { email: string; recoveryCode: string; newPassword: string }) =>
    request<AuthResult>('/auth/recover', { method: 'POST', body: JSON.stringify(data) }),

  getLoginProviders: () => request<LoginProvider[]>('/auth/oauth', {}, undefined, true),
  startOauth: (provider: string, data: { returnTo: string; link?: boolean }, token?: string) => oauth<{ url: string }>(`${provider}/start`, data, token),
  finishOauth: () => oauth<OauthResult>('finish'),
  createOauthAccount: (displayName: string) => oauth<AuthPayload>('create', { displayName }),
  connectOauthAccount: (data: { email: string; password: string }) => oauth<AuthPayload>('connect', data),
  unlinkLogin: (provider: string, token: string) => request<{ message: string }>(`/auth/oauth/${provider}`, { method: 'DELETE' }, token),

  getAccount: (token: string) => request<Account>('/auth/account', {}, token),
  changePassword: (data: { currentPassword?: string; newPassword: string }, token: string) =>
    request<{ message: string }>('/auth/change-password', { method: 'POST', body: JSON.stringify(data) }, token),
  createRecoveryCode: (password: string, token: string) =>
    request<{ recoveryCode: string }>('/auth/recovery-code', { method: 'POST', body: JSON.stringify({ password }) }, token),

  // --- Contenido ------------------------------------------------------------
  getContent: (type: string) => request(`/content/${type}`, {}, undefined, true),

  // --- Personajes (independientes de campaña) -------------------------------
  getMyCharacters: (token: string) => request('/characters/mine', {}, token),
  getGlobalStats: (token: string) => request('/characters/mine/stats', {}, token),
  previewCharacter: (choice: { raceId: string; classId: string; backgroundId: string }, token: string) =>
    request<StartingState>(`/characters/preview?${new URLSearchParams(choice)}`, {}, token),
  createCharacter: (data: { name: string; raceId: string; classId: string; backgroundId: string } & CharacterStyle, token: string) =>
    request('/characters', { method: 'POST', body: JSON.stringify(data) }, token),
  updateCharacter: (id: string, data: { name?: string } & Partial<CharacterStyle>, token: string) =>
    request(`/characters/${id}`, { method: 'PATCH', body: JSON.stringify(data) }, token),
  deleteCharacter: (id: string, token: string) =>
    request(`/characters/${id}`, { method: 'DELETE' }, token),
  getCharacterHistory: (id: string, token: string) =>
    request(`/characters/${id}/history`, {}, token),
  getFullStats: (id: string, token: string) =>
    request(`/characters/${id}/full-stats`, {}, token),
  allocateStat: (id: string, stat: string, amount: number, token: string) =>
    request(`/characters/${id}/allocate-stat`, { method: 'POST', body: JSON.stringify({ stat, amount }) }, token),
  resetPoints: (id: string, token: string) =>
    request<{ message: string }>(`/characters/${id}/reset-points`, { method: 'POST' }, token),
  getPointHistory: (id: string, token: string) =>
    request<PointHistoryData>(`/characters/${id}/points`, {}, token),
  getSkillTree: (id: string, token: string) =>
    request(`/characters/${id}/skill-choices`, {}, token),
  learnProficiency: (id: string, proficiencyId: string, token: string) =>
    request<{ message: string }>(`/characters/${id}/proficiencies`, { method: 'POST', body: JSON.stringify({ proficiencyId }) }, token),
  chooseSkill: (id: string, data: { tier: number; skillId: string; fromRank: number }, token: string) =>
    request(`/characters/${id}/choose-skill`, { method: 'POST', body: JSON.stringify(data) }, token),
  /** Uno del catálogo o, con `name`, uno inventado que puede funcionar como otro (`itemId`) */
  grantItem: (characterId: string, data: { itemId?: string; quantity?: number; name?: string; description?: string; sellPrice?: number }, token: string) =>
    request(`/characters/${characterId}/inventory`, { method: 'POST', body: JSON.stringify(data) }, token),
  equipItem: (characterId: string, inventoryItemId: string, slot: string | null, token: string) =>
    request(`/characters/${characterId}/inventory/${inventoryItemId}/equip`, { method: 'PATCH', body: JSON.stringify({ slot }) }, token),
  useItem: (characterId: string, inventoryItemId: string, token: string, targetId?: string) =>
    request(`/characters/${characterId}/inventory/${inventoryItemId}/use`, { method: 'POST', body: JSON.stringify({ targetId }) }, token),
  /** Curar o reanimar con una habilidad, fuera de combate */
  useSkillOutside: (characterId: string, skillId: string, campaignId: string, targetId: string | undefined, token: string) =>
    request<{ message: string }>(`/characters/${characterId}/skills/${skillId}/use`, { method: 'POST', body: JSON.stringify({ campaignId, targetId }) }, token),
  adjustMp: (characterId: string, delta: number, token: string) =>
    request(`/characters/${characterId}/mp`, { method: 'PATCH', body: JSON.stringify({ delta }) }, token),
  discardItem: (characterId: string, inventoryItemId: string, quantity: number, token: string) =>
    request(`/characters/${characterId}/inventory/${inventoryItemId}/discard`, { method: 'POST', body: JSON.stringify({ quantity }) }, token),

  // --- Tienda, intercambio y fabricación (con el personaje que se lleva en la campaña) ---
  getShops: (campaignId: string, token: string) => request<ShopsHere>(`/campaigns/${campaignId}/shops`, {}, token),
  getOpenShop: (campaignId: string, token: string) => request<{ shop: Shop | null }>(`/campaigns/${campaignId}/shop`, {}, token),
  setShop: (campaignId: string, shopId: string | null, token: string, audience?: Audience) =>
    request(`/campaigns/${campaignId}/shop`, { method: 'PUT', body: JSON.stringify({ shopId, audience }) }, token),
  buyItem: (campaignId: string, data: { itemId: string; quantity: number }, token: string) =>
    request(`/campaigns/${campaignId}/shop/buy`, { method: 'POST', body: JSON.stringify(data) }, token),
  sellItem: (campaignId: string, data: { inventoryItemId: string; quantity: number }, token: string) =>
    request(`/campaigns/${campaignId}/shop/sell`, { method: 'POST', body: JSON.stringify(data) }, token),
  giveItem: (campaignId: string, data: { inventoryItemId: string; toCharacterId: string; quantity: number }, token: string) =>
    request(`/campaigns/${campaignId}/give`, { method: 'POST', body: JSON.stringify(data) }, token),
  giveGold: (campaignId: string, data: { toCharacterId: string; amount: number }, token: string) =>
    request(`/campaigns/${campaignId}/give-gold`, { method: 'POST', body: JSON.stringify(data) }, token),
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
  getMemberCharacters: (campaignId: string, userId: string, token: string) =>
    request<{ id: string; name: string; level: number; classId: string }[]>(`/campaigns/${campaignId}/members/${userId}/characters`, {}, token),
  reassignCharacter: (campaignId: string, userId: string, characterId: string, token: string) =>
    request(`/campaigns/${campaignId}/reassign-character`, { method: 'POST', body: JSON.stringify({ userId, characterId }) }, token),

  getScreenView: (code: string, token?: string) => request(`/campaigns/${code}/screen`, {}, token, true),
  getSpectatorToken: (code: string, token?: string) => request<{ token: string }>(`/campaigns/${code}/spectator-token`, {}, token, true),
  getCampaign: (code: string, token: string) => request(`/campaigns/${code}`, {}, token, true),

  // --- Campañas: panel del Máster --------------------------------------------
  getMasteredCampaigns: (token: string) => request('/campaigns/mastered', {}, token),
  createCampaign: (
    data: { name: string; description?: string; imageUrl?: string; password?: string; maxPlayers?: number; visibility?: 'PUBLIC' | 'PRIVATE'; sharedWorld: boolean; branchId?: string },
    token: string,
  ) => request('/campaigns', { method: 'POST', body: JSON.stringify(data) }, token),
  updateCampaign: (id: string, data: Record<string, unknown>, token: string) =>
    request(`/campaigns/${id}`, { method: 'PATCH', body: JSON.stringify(data) }, token),
  deleteCampaign: (id: string, token: string) =>
    request(`/campaigns/${id}`, { method: 'DELETE' }, token),
  getNotes: (campaignId: string, token: string) => request<{ text: string }>(`/campaigns/${campaignId}/notes`, {}, token),
  /** `before`: lo que había al empezar a escribir. Si ya no es eso, contesta 409 */
  saveNotes: (campaignId: string, text: string, before: string, token: string) =>
    request<{ text: string }>(`/campaigns/${campaignId}/notes`, { method: 'PUT', body: JSON.stringify({ text, before }) }, token),
  getGroupNotes: (campaignId: string, token: string) => request<GroupNote[]>(`/campaigns/${campaignId}/group-notes`, {}, token),
  addMark: (campaignId: string, characterId: string, text: string, token: string) =>
    request(`/campaigns/${campaignId}/marks`, { method: 'POST', body: JSON.stringify({ characterId, text }) }, token),
  removeMark: (campaignId: string, markId: string, token: string) =>
    request(`/campaigns/${campaignId}/marks/${markId}`, { method: 'DELETE' }, token),
  addGroupNote: (campaignId: string, text: string, token: string) =>
    request<GroupNote>(`/campaigns/${campaignId}/group-notes`, { method: 'POST', body: JSON.stringify({ text }) }, token),
  editGroupNote: (campaignId: string, noteId: string, text: string, token: string) =>
    request<GroupNote>(`/campaigns/${campaignId}/group-notes/${noteId}`, { method: 'PUT', body: JSON.stringify({ text }) }, token),
  removeGroupNote: (campaignId: string, noteId: string, token: string) =>
    request(`/campaigns/${campaignId}/group-notes/${noteId}`, { method: 'DELETE' }, token),
  openCampaign: (id: string, token: string) => request(`/campaigns/${id}/open`, { method: 'POST' }, token),
  closeCampaign: (id: string, token: string) => request(`/campaigns/${id}/close`, { method: 'POST' }, token),
  startGame: (id: string, token: string) => request(`/campaigns/${id}/start`, { method: 'POST' }, token),
  kickPlayer: (campaignId: string, userId: string, token: string) =>
    request(`/campaigns/${campaignId}/kick/${userId}`, { method: 'POST' }, token),
  readmitPlayer: (campaignId: string, userId: string, token: string) =>
    request(`/campaigns/${campaignId}/readmit/${userId}`, { method: 'POST' }, token),
  setCampaignStatus: (campaignId: string, status: 'EXPLORATION' | 'PAUSED' | 'FINISHED', token: string) =>
    request(`/campaigns/${campaignId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }, token),
  /** Qué hay en un punto del mapa del mundo y cómo se llega desde donde está el grupo. No mueve a nadie */
  lookAt: (campaignId: string, { x, y }: { x: number; y: number }, onFoot: boolean, token: string): Promise<{ target: Whereabouts; journey: Journey | null }> =>
    request(`/campaigns/${campaignId}/look?${new URLSearchParams({ x: String(x), y: String(y), onFoot: String(onFoot) })}`, {}, token),
  setPosition: (campaignId: string, { x, y, z }: WorldPosition, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/position`, { method: 'PUT', body: JSON.stringify({ x, y, z }) }, token),
  removePosition: (campaignId: string, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/position`, { method: 'DELETE' }, token),
  /** `days`: para quedarse a medio camino. `rests`: duermen por el camino. `encounters`: puede salirles algo al paso */
  travel: (campaignId: string, journey: { x: number; y: number; onFoot: boolean; days?: number; rests?: boolean; encounters?: boolean }, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/travel`, { method: 'POST', body: JSON.stringify(journey) }, token),
  /** Dejan el viaje a medias, o lo que les había salido al paso */
  endJourney: (campaignId: string, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/journey`, { method: 'DELETE' }, token),
  /** Cómo sigue la historia tras una derrota: lo cuenta y lo aplica */
  resolveDefeat: (campaignId: string, choice: { defeatId: string; text: string; days: number; goldLoss: number }, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/defeat`, { method: 'POST', body: JSON.stringify(choice) }, token),
  dismissDefeat: (campaignId: string, token: string) => request<{}>(`/campaigns/${campaignId}/defeat`, { method: 'DELETE' }, token),
  /** Los puntos en los que ya han luchado */
  getBattles: (campaignId: string, token: string): Promise<WorldPosition[]> => request(`/campaigns/${campaignId}/battles`, {}, token),
  /** El mapa de pelea de donde está el grupo, siempre el mismo. Sin zona ni sitio, los que tocan ahí */
  getBattlefield: (campaignId: string, token: string, site?: { zone: string; place: string }): Promise<{ zone: string; place: string; rows: string[]; floor: string | null; isKnown: boolean; event: string | null }> =>
    request(`/campaigns/${campaignId}/battlefield${site ? `?${new URLSearchParams(site)}` : ''}`, {}, token),
  /** Los lugares que han puesto los másteres y ve esta campaña */
  getPlaces: (campaignId: string, token: string): Promise<OwnPlace[]> => request(`/campaigns/${campaignId}/places`, {}, token),
  /** Con `id`, cambia uno que ya está; de sitio no se mueve */
  savePlace: (campaignId: string, { id, ...place }: { id?: string; name: string; kind: string; text: string; x: number; y: number; shared: boolean }, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/places${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(place) }, token),
  removePlace: (campaignId: string, placeId: string, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/places/${placeId}`, { method: 'DELETE' }, token),
  getChronicle: (campaignId: string, token: string): Promise<Chronicle> => request(`/campaigns/${campaignId}/chronicle`, {}, token),
  getBranches: (token: string): Promise<WorldTree> => request('/chronicle/branches', {}, token),
  getBranchStory: (id: string, token: string): Promise<BranchStory> => request(`/chronicle/branches/${id}`, {}, token),
  /** Con `clash` no se ha apuntado nada: hay que contestar antes */
  recordDeed: (campaignId: string, deed: DeedDraft, token: string) =>
    request<{ message: string; clash?: DeedClash }>(`/campaigns/${campaignId}/deeds`, { method: 'POST', body: JSON.stringify(deed) }, token),
  withdrawDeed: (campaignId: string, deedId: string, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/deeds/${deedId}`, { method: 'DELETE' }, token),
  /** En esta partida no pasó: sigue en una rama sin eso */
  denyDeed: (campaignId: string, deedId: string, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/deeds/${deedId}/deny`, { method: 'POST' }, token),
  /** Cuenta a los jugadores la noticia de lo que hizo otro grupo */
  tellDeed: (campaignId: string, deedId: string, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/deeds/${deedId}/tell`, { method: 'POST' }, token),
  /** `days`: los que pasan con un descanso largo; si falta, uno */
  rest: (campaignId: string, type: 'short' | 'long', token: string, days?: number) =>
    request<{ message: string }>(`/campaigns/${campaignId}/rest`, { method: 'POST', body: JSON.stringify({ type, days }) }, token),
  /** Lo recibe cada jugador conectado */
  awardParty: (campaignId: string, award: { xp?: number; gold?: number; items?: { itemId: string; quantity: number }[] }, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/award`, { method: 'POST', body: JSON.stringify(award) }, token),
  /** Por qué escena va el máster en la aventura preparada; `null` si ya no dirige ninguna */
  saveAdventure: (campaignId: string, progress: AdventureProgress | null, token: string) =>
    request(`/campaigns/${campaignId}/adventure`, { method: 'PUT', body: JSON.stringify({ progress }) }, token),
  /** Separa al grupo: esos jugadores van a la otra escena. Sin nadie, vuelven a estar juntos */
  splitParty: (campaignId: string, userIds: string[], scene: string | undefined, token: string) =>
    request<{ message: string }>(`/campaigns/${campaignId}/scenes`, { method: 'POST', body: JSON.stringify({ userIds, scene }) }, token),
  addEnemy: (campaignId: string, data: { enemyId: string; displayName?: string }, token: string) =>
    request(`/campaigns/${campaignId}/enemies`, { method: 'POST', body: JSON.stringify(data) }, token),
  getLoot: (campaignId: string, token: string) => request(`/campaigns/${campaignId}/loot`, {}, token),
  distributeLoot: (campaignId: string, combatId: string, shares: { characterId: string; gold: number; items: { itemId: string; quantity: number }[] }[], token: string) =>
    request(`/campaigns/${campaignId}/loot/${combatId}`, { method: 'POST', body: JSON.stringify({ shares }) }, token),
  renameEnemy: (campaignId: string, enemyInstanceId: string, displayName: string, token: string) =>
    request(`/campaigns/${campaignId}/enemies/${enemyInstanceId}`, { method: 'PATCH', body: JSON.stringify({ displayName }) }, token),
  removeAllEnemies: (campaignId: string, token: string) =>
    request(`/campaigns/${campaignId}/enemies`, { method: 'DELETE' }, token),
  getEncounters: (token: string) => request('/encounters', {}, token),
  saveEncounter: (data: { name: string; campaignId: string; enemyInstanceIds: string[] }, token: string) =>
    request('/encounters', { method: 'POST', body: JSON.stringify(data) }, token),
  deleteEncounter: (id: string, token: string) => request(`/encounters/${id}`, { method: 'DELETE' }, token),
  proposeEncounter: (data: { campaignId: string; characterIds: string[]; difficulty: string; category?: string; enemyIds?: string[]; leaderId?: string; zone?: string; place?: string; categories?: string[]; among?: string[] }, token: string) =>
    request('/encounters/propose', { method: 'POST', body: JSON.stringify(data) }, token),
  /** Con la misma semilla sale siempre el mismo mapa */
  generateMap: (zone: string, place: string, seed: string, token: string): Promise<{ rows: string[]; floor: string | null }> =>
    request(`/encounters/map?${new URLSearchParams({ zone, place, seed })}`, {}, token),
  placeEnemies: (campaignId: string, enemyIds: string[], token: string) =>
    request('/encounters/place', { method: 'POST', body: JSON.stringify({ campaignId, enemyIds }) }, token),
  loadEncounter: (id: string, campaignId: string, token: string) =>
    request(`/encounters/${id}/load`, { method: 'POST', body: JSON.stringify({ campaignId }) }, token),
  removeEnemy: (campaignId: string, enemyInstanceId: string, token: string) =>
    request(`/campaigns/${campaignId}/enemies/${enemyInstanceId}`, { method: 'DELETE' }, token),
  createNpc: (campaignId: string, data: Omit<NpcInstance, 'id'>, token: string) =>
    request(`/campaigns/${campaignId}/npcs`, { method: 'POST', body: JSON.stringify(data) }, token),
  updateNpc: (campaignId: string, npcId: string, data: Partial<Omit<NpcInstance, 'id'>>, token: string) =>
    request(`/campaigns/${campaignId}/npcs/${npcId}`, { method: 'PATCH', body: JSON.stringify(data) }, token),
  removeNpc: (campaignId: string, npcId: string, token: string) =>
    request(`/campaigns/${campaignId}/npcs/${npcId}`, { method: 'DELETE' }, token),
  /** Lo último hablado o narrado o, con `before`, lo que va justo antes de ese id */
  getChatHistory: (campaignId: string, token: string, before?: string) =>
    request<ChatMessage[]>(`/chat/${campaignId}/messages${before ? `?before=${before}` : ''}`, {}, token),
  getEventHistory: (campaignId: string, token: string, before?: string) =>
    request<GameEvent[]>(`/narrative/${campaignId}/events${before ? `?before=${before}` : ''}`, {}, token),
  getDiceHistory: (campaignId: string, token: string) =>
    request<DiceRollResult[]>(`/dice/${campaignId}/rolls`, {}, token),
  createQuest: (campaignId: string, data: { title: string; description: string }, token: string) =>
    request<{ id: string }>(`/campaigns/${campaignId}/quests`, { method: 'POST', body: JSON.stringify(data) }, token),
  setQuestCompleted: (campaignId: string, questId: string, completed: boolean, token: string) =>
    request(`/campaigns/${campaignId}/quests/${questId}`, { method: 'PATCH', body: JSON.stringify({ completed }) }, token),
  removeQuest: (campaignId: string, questId: string, token: string) =>
    request(`/campaigns/${campaignId}/quests/${questId}`, { method: 'DELETE' }, token),
};
