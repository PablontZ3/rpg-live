'use client';

import { useEffect, useRef, useState } from 'react';
import { lastPlayed, rememberPlayed } from '@/lib/characterChanges';

interface CharacterSwitchNoticeProps {
  code: string;
  userId: string;
  character: { id: string; name: string };
}

/** El máster le ha puesto otro personaje, mientras miraba o mientras no estaba: sin decirlo, la ficha cambia sin explicación */
export function CharacterSwitchNotice({ code, userId, character }: CharacterSwitchNoticeProps) {
  const previous = useRef<{ id: string; name: string } | null>(null);
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    // Con varias pestañas, cada una avisa por su cuenta: lo guardado solo cuenta al abrirla
    const before = previous.current ?? lastPlayed(code, userId);
    if (before && before.id !== character.id) {
      setText(`El máster te ha cambiado de personaje: ahora juegas con ${character.name} en lugar de ${before.name}.`);
    }
    previous.current = { id: character.id, name: character.name };
    rememberPlayed(code, userId, character);
  }, [code, userId, character.id, character.name]);

  if (!text) return null;
  return (
    <button role="status" onClick={() => setText(null)} className="block w-[calc(100%-2rem)] mx-4 mt-4 text-left text-sm text-arcane-400 bg-arcane-500/10 border border-arcane-500 rounded-sm px-3 py-2">
      {text} (toca para cerrar)
    </button>
  );
}
