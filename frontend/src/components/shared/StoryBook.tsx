'use client';

import { useEffect, useMemo, useState } from 'react';
import { matches } from '@/lib/search';
import { StoryEntry, dayOf, loadChat, loadStory, mergeStory, saveAsFile, storyAsText, timeOf } from '@/lib/storyBook';
import { SearchBox } from './SearchBox';
import { LoadingText } from './Working';

const SHOWN = 200; // de una vez: una campaña larga tiene miles

interface StoryBookProps {
  campaignId: string;
  campaignName: string;
  token: string;
  className?: string;
}

/** Botón que abre la historia entera, para buscar en ella o guardarla en un archivo */
export function StoryBook({ className, ...props }: StoryBookProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" data-tour="story-book" onClick={() => setOpen(true)} className={className}>🔍 Buscar o guardar la historia</button>
      {open && <StoryBookDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function StoryBookDialog({ campaignId, campaignName, token, onClose }: Omit<StoryBookProps, 'className'> & { onClose: () => void }) {
  const [story, setStory] = useState<StoryEntry[] | null>(null);
  const [chat, setChat] = useState<StoryEntry[] | null>(null);
  const [withChat, setWithChat] = useState(false);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(SHOWN);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // El chat, solo si se pide: suele ser mucho más largo
  useEffect(() => {
    let current = true;
    setFailed(false);
    const fail = () => current && setFailed(true);
    if (!story) loadStory(campaignId, token).then((all) => current && setStory(all), fail);
    if (withChat && !chat) loadChat(campaignId, token).then((all) => current && setChat(all), fail);
    return () => { current = false; };
  }, [withChat, attempt]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  const loading = !story || (withChat && !chat);
  const entries = useMemo(() => mergeStory(story ?? [], withChat ? chat ?? [] : []), [story, chat, withChat]);
  const found = useMemo(() => entries.filter((e) => matches(query, e.text, e.who)), [entries, query]);
  const visible = found.slice(0, shown);

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="La historia" className="panel w-full max-w-2xl h-[85dvh] flex flex-col gap-3 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl text-gold-500">La historia</h2>
          <button type="button" onClick={onClose} className="btn-secondary px-3 py-1 text-sm">Cerrar</button>
        </div>
        <SearchBox label="Buscar un nombre, un lugar, una frase…" value={query} onChange={(q) => { setQuery(q); setShown(SHOWN); }} />
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={withChat} onChange={(e) => setWithChat(e.target.checked)} />Incluir también el chat</label>
          <button type="button" disabled={loading || entries.length === 0} onClick={() => saveAsFile(campaignName, storyAsText(campaignName, entries))} className="btn-secondary px-3 py-1 text-sm disabled:opacity-40">⬇ Guardar en un archivo</button>
        </div>
        {failed
          ? <p role="alert" className="text-sm text-ember-400">No se ha podido cargar. <button type="button" onClick={() => setAttempt(attempt + 1)} className="underline">Reintentar</button></p>
          : loading
          ? <LoadingText text="Cargando la historia…" />
          : <p role="status" className="text-xs text-parchment-700">{query.trim() ? (found.length === 0 ? 'No aparece en ningún sitio.' : `${found.length} ${found.length === 1 ? 'resultado' : 'resultados'}`) : entries.length === 0 ? 'Todavía no se ha contado nada.' : 'Desde el principio.'}</p>}
        <ol className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-2 text-sm">
          {visible.map((entry, i) => (
            <li key={entry.id}>
              {(i === 0 || dayOf(visible[i - 1].at) !== dayOf(entry.at)) && <p className="text-xs text-gold-500 mb-2 first-letter:uppercase">{dayOf(entry.at)}</p>}
              <p className="whitespace-pre-line break-words text-parchment-300"><span className="text-xs font-mono text-parchment-700">{timeOf(entry.at)} </span>{entry.who && <strong className="text-parchment-100">{entry.who}: </strong>}{entry.text}</p>
            </li>
          ))}
          {found.length > shown && <li><button type="button" onClick={() => setShown(shown + SHOWN)} className="text-xs text-arcane-400 hover:underline">Ver más ({found.length - shown})</button></li>}
        </ol>
      </div>
    </div>
  );
}
