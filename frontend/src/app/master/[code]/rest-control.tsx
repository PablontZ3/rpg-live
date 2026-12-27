'use client';

import { api } from '@/lib/api';
import { useAction } from '@/hooks/useAction';

interface RestControlProps {
  campaignId: string;
  disabled: boolean; // en combate o sin nadie que descanse
  token: string;
  onChanged: () => void;
}

/** Descanso de todo el grupo. Las cantidades las decide el servidor (backend/src/characters/rest.rules.ts) */
export function RestControl({ campaignId, disabled, token, onChanged }: RestControlProps) {
  const { run, busy, notice } = useAction(onChanged);
  return (
    <div className="mt-4 pt-3 border-t border-stone-700 space-y-2">
      <p className="text-sm text-parchment-500">Descanso del grupo</p>
      <div className="flex flex-wrap gap-2">
        <button disabled={disabled || busy} onClick={() => run(() => api.rest(campaignId, 'short', token))} className="btn-secondary text-sm disabled:opacity-40">Corto</button>
        <button disabled={disabled || busy} onClick={() => run(() => api.rest(campaignId, 'long', token))} className="btn-secondary text-sm disabled:opacity-40">Largo</button>
      </div>
      <p className="text-xs text-parchment-700">Corto: la mitad de la vida y del recurso, sin levantar a los caídos. Largo: todo, y los levanta.</p>
      {notice}
    </div>
  );
}
