/** Cuántos mensajes o textos se piden de una vez. Réplica en frontend/src/lib/api.ts:HISTORY_PAGE */
export const HISTORY_PAGE = 100;

/** Los más nuevos o, con `before` (el id del más antiguo que ya se tiene), los que van justo antes */
export const olderThan = (before?: string) => ({
  orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
  take: HISTORY_PAGE,
  ...(before ? { cursor: { id: before }, skip: 1 } : {}),
});
