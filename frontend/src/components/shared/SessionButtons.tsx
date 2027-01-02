'use client';

import { useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';

const STYLE = 'text-xs text-parchment-700 transition-colors px-3 py-1 border border-stone-700 rounded-sm whitespace-nowrap';

/** El segundo toque de un doble clic dado en otro botón: al plegar el chat, estos quedan justo debajo del ratón */
const isStray = (e: MouseEvent) => e.detail > 1;

/** Salir de una campaña: volver al lobby sin cerrar sesión, o cerrarla */
export function SessionButtons() {
  const router = useRouter();

  function logout(e: MouseEvent) {
    if (isStray(e)) return;
    if (!confirm('¿Cerrar sesión? Cualquier cambio no guardado se perderá.')) return;
    localStorage.removeItem('rpg_token');
    router.push('/lobby');
  }

  return (
    <div className="flex gap-2 shrink-0">
      <button onClick={(e) => !isStray(e) && router.push('/lobby')} className={`${STYLE} hover:text-gold-500 hover:border-gold-500`}>← Lobby</button>
      <button onClick={logout} className={`${STYLE} hover:text-ember-400 hover:border-ember-600`}>Cerrar sesión</button>
    </div>
  );
}
