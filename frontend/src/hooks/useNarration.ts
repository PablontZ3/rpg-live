'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Tone, toneFor } from '@/lib/voice/tones';
import { ChatMessage, GameEvent } from '@/lib/types';
import { loadCatalog } from './useCatalog';
import { useVoice } from './useVoice';

/** Lo que llega en directo por los sockets, para `useCampaignSocket`. Lo del historial no pasa por aquí */
export interface LiveListener {
  onNarrative: (event: GameEvent) => void;
  onMessage: (message: ChatMessage) => void;
}

/**
 * Lee en voz alta lo que cuenta el máster y lo que dice por sus personajes. Lo
 * privado no: podría oírlo quien esté al lado, o por la llamada.
 */
export function useNarration(masterId: string | undefined): LiveListener {
  const tones = useRef<Tone[]>([]);
  useEffect(() => {
    useVoice.getState().load();
    loadCatalog('voices').then((all) => { tones.current = all; }).catch(() => {}); // sin ellas, lo lee todo el narrador
  }, []);

  return useMemo(() => ({
    onNarrative: ({ text }) => useVoice.getState().say({ text }),
    onMessage: ({ text, speaker, voiceId, authorId, channel }) => {
      if (authorId !== masterId || channel === 'MASTER_PRIVATE') return;
      useVoice.getState().say(speaker ? { text, name: speaker, tone: toneFor(tones.current, voiceId, speaker) } : { text });
    },
  }), [masterId]);
}
