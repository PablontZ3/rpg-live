import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useUnsavedWarning } from './useUnsavedWarning';

const SAVE_DELAY_MS = 1000;

export interface Notes {
  text: string;
  /** En `loading`, o si falla antes de llegar lo guardado, no se puede escribir: lo pisaría */
  status: 'loading' | 'saved' | 'unsaved' | 'failed';
  error: string | null;
  canWrite: boolean;
  write: (text: string) => void;
  retry: () => void;
}

/** El cuaderno de quien mira. Va en la página, no en la pestaña, para no perder nada al cambiar de una a otra */
export function useNotes(campaignId: string | undefined, token: string | null): Notes {
  const [text, setText] = useState('');
  const [status, setStatus] = useState<Notes['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(''); // lo escrito
  const stored = useRef<string | null>(null); // lo que tiene el servidor; null = no se sabe
  const saving = useRef(false);

  const load = useCallback(async () => {
    if (!campaignId || !token) return;
    const before = latest.current;
    try {
      const { text: saved } = await api.getNotes(campaignId, token);
      if (latest.current !== before || saving.current) return; // ha escrito mientras llegaba
      latest.current = stored.current = saved;
      setText(saved);
      setStatus('saved');
      setError(null);
    } catch (err: any) {
      if (stored.current !== null) return; // ya había algo que enseñar
      setStatus('failed');
      setError(err.message);
    }
  }, [campaignId, token]);

  const save = useCallback(async () => {
    if (!campaignId || !token || saving.current || stored.current === null) return;
    saving.current = true;
    try {
      // Lo que escriba mientras se guarda va en la vuelta siguiente: nunca dos a la vez
      while (stored.current !== latest.current) {
        const sending: string = latest.current;
        await api.saveNotes(campaignId, sending, token);
        stored.current = sending;
      }
      setStatus('saved');
      setError(null);
    } catch (err: any) {
      setStatus('failed');
      setError(err.message);
    } finally {
      saving.current = false;
    }
  }, [campaignId, token]);

  useEffect(() => { load(); }, [load]);
  // Lo apuntado en otro dispositivo, al volver a esta ventana
  useEffect(() => {
    const refresh = () => { if (stored.current === latest.current) load(); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [load]);

  useEffect(() => {
    if (status !== 'unsaved') return;
    const timer = setTimeout(save, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, status, save]);
  useEffect(() => () => { save(); }, [save]); // al salir de la partida
  useUnsavedWarning(status === 'unsaved' || (status === 'failed' && stored.current !== null));

  const write = (next: string) => {
    latest.current = next;
    setText(next);
    setStatus('unsaved');
  };
  return { text, status, error, canWrite: stored.current !== null, write, retry: () => (stored.current === null ? load() : save()) };
}
