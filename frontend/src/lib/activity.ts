import { useSyncExternalStore } from 'react';

export interface Activity {
  id: number;
  label: string;
}

/** Lo que se ha enviado al servidor y aún no ha contestado. Lo enseña `WorkingNotice`, en cualquier pantalla */
let running: Activity[] = [];
const NONE: Activity[] = [];
let lastId = 0;
const listeners = new Set<() => void>();

function update(next: Activity[]) {
  running = next;
  for (const listener of listeners) listener();
}

/** Apunta algo que está en marcha; hay que llamar a lo que devuelve cuando acaba */
export function startActivity(label: string): () => void {
  const id = ++lastId;
  update([...running, { id, label }]);
  return () => update(running.filter((a) => a.id !== id));
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function useActivities(): Activity[] {
  return useSyncExternalStore(subscribe, () => running, () => NONE);
}
