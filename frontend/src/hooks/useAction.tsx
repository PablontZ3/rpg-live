'use client';

import { useRef, useState } from 'react';
import { afterDoubleClick } from '@/lib/doubleClick';

/**
 * Acción contra el servidor con su resultado a la vista: el `message` que
 * devuelve si va bien, o el motivo si falla. Mientras está en marcha, `busy`
 * evita que un doble toque la repita.
 */
export function useAction(onChanged: () => void) {
  const [result, setResult] = useState<{ text: string; isError: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false); // `busy` no se ve hasta pintar de nuevo, y un doble toque llega antes

  async function run(action: () => Promise<any>) {
    if (running.current) return;
    const startedAt = Date.now();
    running.current = true;
    setBusy(true);
    setResult(null);
    try {
      const response = await action();
      if (response?.message) setResult({ text: response.message, isError: false });
      onChanged();
    } catch (err: any) {
      setResult({ text: err.message || 'No se pudo hacer. Inténtalo de nuevo.', isError: true });
    } finally {
      afterDoubleClick(startedAt, () => {
        running.current = false;
        setBusy(false);
      });
    }
  }

  // Pegado arriba: en una lista larga, el resultado se ve sin tener que subir
  const notice = result && (
    <p role="status" onClick={() => setResult(null)} className={`sticky top-2 z-20 text-sm rounded-sm px-3 py-2 border cursor-pointer bg-stone-900 shadow-lg ${result.isError ? 'text-ember-400 border-ember-600' : 'text-arcane-400 border-arcane-500'}`}>
      {result.text}
    </p>
  );
  return { run, busy, notice, dismiss: () => setResult(null) };
}
