import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Chronicle } from '@/lib/types';

/** La crónica de una campaña. Se pide otra vez al cambiar `key`; sin campaña, no se pide */
export function useChronicle(campaignId: string | undefined, token: string | null, key: string | number) {
  const [chronicle, setChronicle] = useState<Chronicle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    if (!campaignId || !token) return;
    let current = true;
    api.getChronicle(campaignId, token).then(
      (found) => { if (current) { setChronicle(found); setError(null); } },
      (err) => current && setError(err.message),
    );
    return () => { current = false; };
  }, [campaignId, token, key, asked]);

  return { chronicle, error, reload: useCallback(() => setAsked((n) => n + 1), []) };
}
