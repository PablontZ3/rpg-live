'use client';

import { useState } from 'react';

/** Trae lo anterior a lo que se ve, hasta llegar al principio */
export function OlderButton({ label, onLoad }: { label: string; onLoad: () => Promise<void> }) {
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const load = () => {
    setState('loading');
    onLoad().then(() => setState('idle'), () => setState('failed'));
  };
  return (
    <button onClick={load} disabled={state === 'loading'} className="block text-xs text-arcane-400 hover:underline disabled:opacity-60">
      {state === 'loading' ? 'Cargando…' : state === 'failed' ? 'No se ha podido cargar. Reintentar' : label}
    </button>
  );
}
