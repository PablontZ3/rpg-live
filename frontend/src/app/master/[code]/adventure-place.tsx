'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAction } from '@/hooks/useAction';
import { Journey, Whereabouts } from '@/lib/types';
import { Point, whereText } from '@/lib/world';

interface AdventurePlaceProps {
  campaignId: string;
  at: Point; // dónde pasa la aventura
  position: Whereabouts | null; // dónde está el grupo
  canMove: boolean;
  token: string;
  onChanged: () => void;
}

/** Dónde pasa la aventura en el mapa del mundo, y llevar allí al grupo. Si ya está, no dice nada */
export function AdventurePlace({ campaignId, at: { x, y }, position, canMove, token, onChanged }: AdventurePlaceProps) {
  const [seen, setSeen] = useState<{ target: Whereabouts; journey: Journey | null } | null>(null);
  const { run, busy, notice } = useAction(onChanged);
  useEffect(() => {
    let current = true;
    api.lookAt(campaignId, { x, y }, false, token).then((found) => current && setSeen(found), () => {}); // la aventura se juega igual
    return () => { current = false; };
  }, [campaignId, x, y, token, position?.x, position?.y]);

  if (!seen) return null;
  const { target, journey } = seen;
  const isThere = !!position && position.x === target.x && position.y === target.y;
  return (
    <div className="space-y-2">
      {notice}
      {!isThere && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-sm">
          <p className="text-parchment-500 flex-1 min-w-[14rem]">Pasa {whereText(target)}. {journey && <span className="text-parchment-700">Desde donde está el grupo: {journey.text}.</span>}</p>
          {journey
            ? <button type="button" disabled={busy || !canMove} onClick={() => run(() => api.travel(campaignId, { x, y, onFoot: false, rests: true }, token))} className="btn-secondary text-sm disabled:opacity-40">Viajar hasta allí</button>
            : <button type="button" disabled={busy || !canMove} onClick={() => run(() => api.setPosition(campaignId, { x, y, z: 0 }, token))} className="btn-secondary text-sm disabled:opacity-40">Colocar ahí al grupo</button>}
        </div>
      )}
    </div>
  );
}
