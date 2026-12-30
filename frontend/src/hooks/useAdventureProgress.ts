'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { takeSavedInBrowser } from '@/lib/adventures';
import { api } from '@/lib/api';
import { AdventureProgress } from '@/lib/types';

/**
 * Por dónde va el máster en su aventura. Se ve al momento y se guarda en la
 * campaña; `saved` es lo que dice el servidor, y solo manda si es más nuevo
 * (lo ha movido desde otro dispositivo).
 */
export function useAdventureProgress(campaignId: string, saved: AdventureProgress | null | undefined, token: string) {
  const [progress, setProgress] = useState<AdventureProgress | null>(saved ?? null);
  const [error, setError] = useState<string | null>(null);
  const current = useRef(progress); // lo último, también antes de pintar de nuevo
  const rev = useRef(progress?.rev ?? 0);
  const saving = useRef<Promise<unknown>>(Promise.resolve()); // de uno en uno, para que lo viejo no pise lo nuevo

  const show = useCallback((next: AdventureProgress | null) => {
    current.current = next;
    setProgress(next);
  }, []);

  const update = useCallback((change: (now: AdventureProgress | null) => AdventureProgress | null) => {
    const changed = change(current.current);
    if (changed === current.current) return;
    rev.current += 1;
    const next = changed && { ...changed, rev: rev.current };
    show(next);
    saving.current = saving.current
      .then(() => api.saveAdventure(campaignId, next, token))
      .then(() => setError(null), (err) => setError(`No se ha podido guardar por dónde vas: ${err.message}`));
  }, [campaignId, token, show]);

  useEffect(() => {
    if (!saved || saved.rev <= rev.current) return;
    rev.current = saved.rev;
    show(saved);
  }, [saved, show]);

  useEffect(() => {
    if (current.current) return;
    const old = takeSavedInBrowser(campaignId);
    if (old) update(() => old);
  }, [campaignId, update]);

  return { progress, update, error };
}
