'use client';

import { Notes } from '@/hooks/useNotes';

const MAX_NOTES = 20000; // réplica de backend/src/campaigns/dto/notes.dto.ts

/** Cuaderno personal: se guarda solo y no lo lee nadie más */
export function NotesPanel({ notes, hint }: { notes: Notes; hint: string }) {
  const { text, status, error, canWrite, write, retry } = notes;
  return (
    <div data-tour="notes" className="space-y-2">
      <textarea
        aria-label="Tus notas"
        value={text}
        disabled={!canWrite}
        maxLength={MAX_NOTES}
        placeholder={status === 'loading' ? 'Cargando…' : hint}
        onChange={(e) => write(e.target.value)}
        className="w-full min-h-[12rem] resize-y bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm leading-relaxed disabled:opacity-60"
      />
      {status === 'failed'
        ? <p role="alert" className="text-xs text-ember-400">{canWrite ? 'No se ha podido guardar' : 'No se han podido cargar tus notas'}: {error} <button type="button" onClick={retry} className="underline">Reintentar</button></p>
        : <p className="text-xs text-parchment-700">{status === 'unsaved' ? 'Guardando…' : 'Se guarda solo. Solo lo lees tú.'}{text.length > MAX_NOTES * 0.9 && ` Te quedan ${MAX_NOTES - text.length} letras.`}</p>}
    </div>
  );
}
