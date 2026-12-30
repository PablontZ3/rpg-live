'use client';

import { useEffect, useRef, useState } from 'react';
import { CombatGrid } from '@/components/shared/CombatGrid';
import { useGround } from '@/hooks/useGround';
import { cellKey } from '@/lib/grid';
import { BARE_MAP } from '@/lib/terrain';
import { CombatState } from '@/lib/types';

/** Un suceso ha cambiado el mapa en plena pelea: qué ha pasado y dónde, para que nadie se lo encuentre por sorpresa */
export function TerrainChangeNotice({ combatState }: { combatState: CombatState }) {
  const ground = useGround(combatState.terrain, combatState.floor);
  const rows = combatState.terrain ?? BARE_MAP;
  const seen = useRef(rows); // lo último que dio por visto
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    if (rows.join() === seen.current.join()) setText(null);
    else setText(combatState.lastAction?.message ?? 'El terreno ha cambiado.');
  }, [rows.join()]);

  if (!text) return null;
  const changed = new Set(rows.flatMap((row, y) => [...row].flatMap((symbol, x) => (symbol === seen.current[y][x] ? [] : [cellKey(x, y)]))));
  const close = () => {
    seen.current = rows;
    setText(null);
  };
  return (
    <div role="alertdialog" aria-labelledby="terrain-change" className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-md max-h-[90vh] overflow-y-auto p-4 space-y-3">
        <h3 id="terrain-change" className="text-lg text-gold-500">¡El mapa cambia!</h3>
        <p className="text-parchment-100">{text}</p>
        <CombatGrid participants={combatState.participants} ground={ground} marked={changed} />
        <p className="text-xs text-parchment-500 text-center">Con borde dorado, las casillas que han cambiado.</p>
        <button autoFocus onClick={close} className="btn-primary w-full">Entendido</button>
      </div>
    </div>
  );
}
