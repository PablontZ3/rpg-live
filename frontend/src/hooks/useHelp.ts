'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { decodeUserId } from '@/lib/token';
import { TutorialId } from '@/lib/tutorials';

interface Memory {
  seen: string[];
  /** Ha pedido que no salgan solos */
  off: boolean;
}

interface HelpState extends Memory {
  userId: string | null;
  tutorial: TutorialId | null;
  /** Lo que señala ahora el tutorial (`data-tour`): la pantalla puede tener que abrir su pestaña */
  pointed: string | null;
  /** Capítulo abierto de la guía */
  guide: string | null;
  /** Le toca jugar: la guía y los tutoriales lo dicen, porque tapan la pantalla */
  myTurn: boolean;
  /** Carga lo que ya ha visto quien tiene la sesión abierta */
  load: () => void;
  openTutorial: (id: TutorialId) => void;
  /** Cierra sin darlo por visto: ha cambiado la pantalla antes de acabarlo */
  dropTutorial: (id: TutorialId) => void;
  finishTutorial: (id: TutorialId, off?: boolean) => void;
  openGuide: (chapter: string) => void;
  closeGuide: () => void;
}

/** Por cuenta, para que en un navegador compartido cada uno vea los suyos */
const storageKey = (userId: string) => `rpg_tutorials_${userId}`;

function remembered(userId: string): Memory {
  try {
    const { seen, off } = JSON.parse(localStorage.getItem(storageKey(userId)) ?? '{}');
    return { seen: Array.isArray(seen) ? seen : [], off: off === true };
  } catch {
    return { seen: [], off: false };
  }
}

export const useHelp = create<HelpState>((set, get) => ({
  userId: null,
  seen: [],
  off: false,
  tutorial: null,
  pointed: null,
  guide: null,
  myTurn: false,
  load: () => {
    const token = localStorage.getItem('rpg_token');
    const userId = token ? decodeUserId(token) : null;
    if (userId !== get().userId) set({ userId, ...(userId ? remembered(userId) : { seen: [], off: false }) });
  },
  openTutorial: (tutorial) => set({ tutorial }),
  dropTutorial: (id) => { if (get().tutorial === id) set({ tutorial: null }); },
  finishTutorial: (id, off = get().off) => {
    const { userId, seen } = get();
    const memory: Memory = { seen: seen.includes(id) ? seen : [...seen, id], off };
    if (userId) localStorage.setItem(storageKey(userId), JSON.stringify(memory));
    set({ ...memory, tutorial: null });
  },
  openGuide: (guide) => set({ guide }),
  closeGuide: () => set({ guide: null }),
}));

/**
 * Abre solo el tutorial de una pantalla la primera vez. Con `quiet` no se abre,
 * para no tapar un combate; ahí se ofrece con `TutorialOffer`. Si la pantalla
 * cambia antes de acabarlo, se cierra y volverá a salir.
 */
export function useTutorial(id: TutorialId, quiet = false) {
  useEffect(() => {
    const help = useHelp.getState();
    help.load();
    const { seen, off, tutorial } = useHelp.getState();
    if (!quiet && !off && !seen.includes(id) && !tutorial) help.openTutorial(id);
    return () => help.dropTutorial(id);
  }, [id, quiet]);
}
