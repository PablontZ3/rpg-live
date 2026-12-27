'use client';

import { useCallback, useEffect, useState } from 'react';
import { onExpiredSession } from '@/lib/session';

/**
 * El token de quien usa la página. Si el servidor lo rechaza, por REST o por
 * socket, se vuelve al inicio de sesión con `expired` a true para decir por qué.
 */
export function useSession() {
  const [token, saveToken] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const setToken = useCallback((next: string | null) => {
    saveToken(next);
    setExpired(false);
  }, []);

  useEffect(() => {
    setToken(localStorage.getItem('rpg_token'));
    return onExpiredSession((rejected) => {
      const saved = localStorage.getItem('rpg_token');
      if (saved && saved !== rejected) return setToken(saved); // ya ha entrado otra vez en otra pestaña
      localStorage.removeItem('rpg_token');
      setToken(null);
      setExpired(true);
    });
  }, [setToken]);

  return { token, setToken, expired };
}
