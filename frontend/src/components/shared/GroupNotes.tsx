'use client';

import { useEffect, useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { matches } from '@/lib/search';
import { GroupNote } from '@/lib/types';
import { SearchBox } from './SearchBox';
import { LoadingText } from './Working';

const MAX_GROUP_NOTE = 1000; // réplica de backend/src/campaigns/dto/notes.dto.ts
const SEARCH_FROM = 8; // con menos, se ven de un vistazo
const FIELD = 'w-full resize-y bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm leading-relaxed';

const drafts = new Map<string, string>(); // lo que se deja a medias al cambiar de pestaña
const when = (date: string) => new Date(date).toLocaleDateString('es', { day: 'numeric', month: 'short' });

interface GroupNotesProps {
  campaignId: string;
  userId: string | null;
  isMaster?: boolean;
  /** Cambia cuando alguien toca el cuaderno */
  changedAt: number;
  token: string;
}

/** El cuaderno del grupo: apuntes firmados que leen todos, máster incluido */
export function GroupNotes({ campaignId, userId, isMaster = false, changedAt, token }: GroupNotesProps) {
  const [notes, setNotes] = useState<GroupNote[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [draft, setDraft] = useState(drafts.get(campaignId) ?? '');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [query, setQuery] = useState('');
  const [reload, setReload] = useState(0);
  const { run, busy, notice } = useAction(() => setReload((n) => n + 1));

  useEffect(() => {
    let current = true;
    api.getGroupNotes(campaignId, token)
      .then((list) => { if (current) { setNotes(list); setFailed(null); } })
      .catch((err) => { if (current) setFailed(err.message); });
    return () => { current = false; };
  }, [campaignId, token, changedAt, reload]);

  const write = (text: string) => { setDraft(text); drafts.set(campaignId, text); };
  const add = () => run(async () => { await api.addGroupNote(campaignId, draft, token); write(''); });
  const shown = [...(notes ?? [])].reverse().filter((n) => matches(query, n.text, n.author));

  return (
    <div data-tour="group-notes" className="space-y-3">
      <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) add(); }} className="space-y-2">
        <textarea aria-label="Nuevo apunte del grupo" value={draft} maxLength={MAX_GROUP_NOTE} rows={2} placeholder="Una pista, un nombre, una deuda… Lo leéis todos, también el máster." onChange={(e) => write(e.target.value)} className={FIELD} />
        <button type="submit" disabled={busy || !draft.trim()} className="btn-primary text-sm disabled:opacity-40">Apuntar</button>
      </form>
      {notice}
      {failed && <p role="alert" className="text-xs text-ember-400">{failed} <button type="button" onClick={() => setReload((n) => n + 1)} className="underline">Reintentar</button></p>}
      {notes === null && !failed && <LoadingText text="Cargando el cuaderno…" />}
      {notes?.length === 0 && <p className="text-sm text-parchment-700">Todavía no hay nada apuntado.</p>}
      {(notes?.length ?? 0) > SEARCH_FROM && <SearchBox value={query} onChange={setQuery} label="Buscar en el cuaderno del grupo" />}
      {query && shown.length === 0 && <p className="text-sm text-parchment-700">Ningún apunte dice eso.</p>}
      <ul aria-label="Apuntes del grupo" className="space-y-2 max-h-96 overflow-y-auto">
        {shown.map((n) => {
          const isMine = n.userId === userId;
          return (
            <li key={n.id} className="bg-stone-800 border border-stone-700 rounded-sm px-3 py-2 text-sm">
              {editing?.id === n.id ? (
                <div className="space-y-2">
                  <textarea aria-label="Cambiar el apunte" autoFocus value={editing.text} maxLength={MAX_GROUP_NOTE} rows={3} onChange={(e) => setEditing({ id: n.id, text: e.target.value })} className={FIELD} />
                  <button type="button" disabled={busy || !editing.text.trim()} onClick={() => run(async () => { await api.editGroupNote(campaignId, n.id, editing.text, token); setEditing(null); })} className="btn-secondary text-xs mr-2 disabled:opacity-40">Guardar</button>
                  <button type="button" onClick={() => setEditing(null)} className="text-xs text-parchment-500 hover:underline">Cancelar</button>
                </div>
              ) : <p className="whitespace-pre-wrap break-words text-parchment-300">{n.text}</p>}
              <p className="mt-1 text-xs text-parchment-700">
                {n.author}, {when(n.createdAt)}
                {isMine && editing?.id !== n.id && <button type="button" onClick={() => setEditing({ id: n.id, text: n.text })} className="ml-3 text-parchment-500 hover:underline">Cambiar</button>}
                {(isMine || isMaster) && <button type="button" disabled={busy} onClick={() => { if (confirm('¿Borrar este apunte para todo el grupo?')) run(() => api.removeGroupNote(campaignId, n.id, token)); }} className="ml-3 text-ember-400 hover:underline">Borrar</button>}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
