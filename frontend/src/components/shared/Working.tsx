'use client';

import { useEffect, useState } from 'react';
import { useActivities } from '@/lib/activity';

/** Lo que contesta antes que esto no llega a enseñar el aviso: solo parpadearía */
const SHOW_AFTER_MS = 300;
/** A partir de aquí hay que decir que no se ha quedado parado */
const SLOW_AFTER_MS = 5000;

export function Spinner({ className = 'w-4 h-4' }: { className?: string }) {
  return <span aria-hidden="true" className={`inline-block shrink-0 rounded-full border-2 border-stone-600 border-t-gold-500 animate-spin ${className}`} />;
}

/** `true` cuando han pasado `ms` desde que se empezó a dibujar */
function useElapsed(ms: number): boolean {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setElapsed(true), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return elapsed;
}

/** Aviso de que algo sigue en marcha. No tapa los toques: se puede seguir usando la pantalla */
export function WorkingNotice() {
  const activities = useActivities();
  const last = activities[activities.length - 1];
  return last ? <WorkingPill key={activities[0].id} label={last.label} /> : null;
}

function WorkingPill({ label }: { label: string }) {
  const visible = useElapsed(SHOW_AFTER_MS);
  const slow = useElapsed(SLOW_AFTER_MS);
  if (!visible) return null;
  return (
    <div role="status" className="fixed bottom-12 inset-x-0 z-[60] flex justify-center px-4 pointer-events-none">
      <p className="flex items-center gap-2 rounded-full border border-gold-600 bg-stone-900 px-4 py-2 text-sm text-parchment-100 shadow-lg">
        <Spinner />
        <span>{label}{slow && ' Está tardando más de lo normal, pero sigue en marcha.'}</span>
      </p>
    </div>
  );
}

/** Mientras llega el contenido de una pantalla o de una parte */
export function LoadingText({ text, className = '' }: { text: string; className?: string }) {
  const slow = useElapsed(SLOW_AFTER_MS);
  return (
    <div role="status" className={`text-center text-parchment-500 ${className}`}>
      <p className="inline-flex items-center gap-2"><Spinner />{text}</p>
      {slow && <p className="text-xs mt-1">El servidor está tardando en contestar. No hace falta recargar.</p>}
    </div>
  );
}
