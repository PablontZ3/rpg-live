import { useCallback, useRef } from 'react';

/** Mientras una acción está en marcha, repetirla no hace nada: un doble toque no crea dos veces lo mismo */
export function useOnce() {
  const running = useRef(false);
  return useCallback(async (action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    try {
      await action();
    } finally {
      running.current = false;
    }
  }, []);
}
