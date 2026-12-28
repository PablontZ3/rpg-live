'use client';

import { useCallback, useEffect, useRef } from 'react';
import { api } from '@/lib/api';

/** Lo que tarda en salir la petición, para que los avisos de un mismo cambio, que llegan varios juntos, la compartan */
const GATHER_MS = 50;
/** Si una petición lleva más de esto sin contestar (un corte), la siguiente ya no la espera */
const PATIENCE_MS = 3000;

/**
 * Pide la campaña cuando algo ha cambiado, de una en una: si llega otro cambio
 * mientras tanto, esa respuesta ya es vieja, se descarta y se pide otra vez.
 */
export function useCampaignRefresh(code: string, onLoaded: (campaign: any) => void, onFailed: (error: any) => void) {
  const wanted = useRef<{ code: string; token: string } | null>(null);
  const busyUntil = useRef(0);
  const latest = useRef(0);
  const handlers = useRef({ onLoaded, onFailed });
  useEffect(() => { handlers.current = { onLoaded, onFailed }; });

  return useCallback((token: string) => {
    wanted.current = { code, token };
    if (Date.now() < busyUntil.current) return;
    const mine = ++latest.current;
    const next = async () => {
      if (mine !== latest.current) return;
      const asked = wanted.current!;
      wanted.current = null;
      busyUntil.current = Date.now() + PATIENCE_MS;
      let show: () => void;
      try {
        const campaign = await api.getCampaign(asked.code, asked.token);
        show = () => handlers.current.onLoaded(campaign);
      } catch (error) {
        show = () => handlers.current.onFailed(error);
      }
      if (mine !== latest.current) return;
      if (wanted.current) return void next();
      busyUntil.current = 0;
      show();
    };
    busyUntil.current = Date.now() + PATIENCE_MS;
    setTimeout(next, GATHER_MS);
  }, [code]);
}
