'use client';

import { useEffect, useState } from 'react';

interface AbsentNoticeProps {
  campaign: { masterId: string; members: { userId: string; user?: { displayName: string }; character?: { name: string } | null }[] };
  presence: { id: string }[];
  className?: string;
}

/** Recargar la página es irse y volver: hasta pasado este rato no se dice nada */
const SETTLE_MS = 3000;

/** Quién falta ahora mismo, el máster incluido. Se ve en todas las pestañas del jugador */
export function AbsentNotice({ campaign, presence, className = '' }: AbsentNoticeProps) {
  const isHere = (userId: string) => presence.length === 0 || presence.some((p) => p.id === userId); // vacía: aún no ha llegado
  const masterAway = !isHere(campaign.masterId);
  const players = campaign.members.filter((m) => !isHere(m.userId)).map((m) => m.character?.name ?? m.user?.displayName ?? 'Jugador');
  const text = [
    masterAway ? 'El máster no está conectado.' : '',
    players.length > 0 ? `Sin conexión: ${players.join(', ')}.` : '',
  ].filter(Boolean).join(' ');

  const [settled, setSettled] = useState('');
  useEffect(() => {
    if (!text) return setSettled('');
    const timer = setTimeout(() => setSettled(text), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  if (!settled) return null;
  return (
    <p role="status" className={`text-sm text-gold-500 bg-gold-500/10 border border-gold-500 rounded-sm px-3 py-2 ${className}`}>{settled}</p>
  );
}
