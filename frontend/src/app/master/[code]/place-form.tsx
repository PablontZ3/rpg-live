'use client';

import { OWN_KINDS, PLACE_KINDS, WorldPlace } from '@/lib/world';

export interface PlaceDraft {
  id?: string; // el que se está cambiando; sin él, es nuevo
  name: string;
  kind: WorldPlace['kind'];
  text: string;
}

interface PlaceFormProps {
  draft: PlaceDraft;
  onDraft: (draft: PlaceDraft) => void;
  /** En el mundo público se pregunta quién lo verá */
  isShared: boolean;
  busy: boolean;
  onSave: (shared: boolean) => void;
  onCancel: () => void;
}

const field = 'w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm text-parchment-100';
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Un lugar del máster en el mapa del mundo: cómo se llama, qué es y quién lo ve */
export function PlaceForm({ draft, onDraft, isShared, busy, onSave, onCancel }: PlaceFormProps) {
  const set = (change: Partial<PlaceDraft>) => onDraft({ ...draft, ...change });
  const isReady = draft.name.trim().length >= 2 && !busy;
  return (
    <div className="space-y-3 border-t border-stone-700 pt-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-parchment-500 space-y-1">
          <span>Cómo se llama</span>
          <input value={draft.name} maxLength={60} autoFocus onChange={(e) => set({ name: e.target.value })} className={field} />
        </label>
        <label className="block text-sm text-parchment-500 space-y-1">
          <span>Qué es</span>
          <select value={draft.kind} onChange={(e) => set({ kind: e.target.value as PlaceDraft['kind'] })} className={field}>
            {OWN_KINDS.map((kind) => <option key={kind} value={kind}>{kind === 'site' ? 'Otra cosa' : capital(PLACE_KINDS[kind])}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm text-parchment-500 space-y-1">
        <span>Qué tiene de particular (opcional). Los jugadores lo leen al tocarlo</span>
        <input value={draft.text} maxLength={200} onChange={(e) => set({ text: e.target.value })} placeholder="El molino gira aunque no haya viento." className={field} />
      </label>
      {isShared && <p className="text-sm text-parchment-500">¿Quién lo verá? Si lo compartes, saldrá también en el mapa de las demás partidas de vuestra rama del mundo público, sin decir de quién es.</p>}
      <div className="flex flex-wrap gap-2">
        {isShared && <button type="button" disabled={!isReady} onClick={() => onSave(true)} className="btn-secondary text-sm disabled:opacity-40">Compartirlo con todos</button>}
        <button type="button" disabled={!isReady} onClick={() => onSave(false)} className={`${isShared ? 'btn-secondary' : 'btn-primary'} text-sm disabled:opacity-40`}>{isShared ? 'Solo en esta partida' : 'Guardar'}</button>
        <button type="button" onClick={onCancel} className="ml-auto text-sm text-parchment-500 hover:text-parchment-300">Cancelar</button>
      </div>
    </div>
  );
}
