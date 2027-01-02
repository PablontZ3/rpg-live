import { useCallback, useRef } from 'react';
import { afterDoubleClick } from '@/lib/doubleClick';

/** Mientras una acción está en marcha, repetirla no hace nada: un doble toque no crea dos veces lo mismo */
export function useOnce() {
  const running = useRef(false);
  return useCallback(async (action: () => Promise<void>) => {
    if (running.current) return;
    const startedAt = Date.now();
    running.current = true;
    try {
      await action();
    } finally {
      afterDoubleClick(startedAt, () => { running.current = false; });
    }
  }, []);
}
