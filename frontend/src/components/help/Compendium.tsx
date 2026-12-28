'use client';

import { useEffect, useRef, useState } from 'react';
import { PortraitIcon } from '@/components/shared/CharacterPortrait';
import { Fold } from '@/components/shared/Fold';
import { EnemyIcon } from '@/components/shared/ParticipantIcon';
import { CATALOGS, CatalogId, Entry, EntryRef, Fact, groupEntries } from '@/lib/compendium';

/** Lo que comparten todas las fichas: si se enseña lo secreto y cómo saltar de una a otra */
export interface EntryActions {
  secrets: boolean;
  onSecrets: (show: boolean) => void;
  onOpen: (to: EntryRef, from: Entry) => void;
  /** La ficha desde la que se ha saltado a la que está abierta */
  back?: { name: string; go: () => void };
}

/** Un catálogo entero, plegado por secciones. `focus` es la ficha que sale abierta */
export function CatalogChapter({ id, entries, focus, ...actions }: { id: CatalogId; entries: Entry[]; focus?: string } & EntryActions) {
  const groups = groupEntries(entries, id);
  const list = (some: Entry[]) => <EntryList entries={some} focus={focus} {...actions} />;
  return (
    <div className="space-y-3">
      <p className="text-parchment-300 leading-relaxed">{CATALOGS.find((c) => c.id === id)?.intro}</p>
      {id === 'enemigos' && (
        <label className="flex items-start gap-2 text-sm text-parchment-300">
          <input type="checkbox" checked={actions.secrets} onChange={(e) => actions.onSecrets(e.target.checked)} className="mt-1" />
          <span>Enseñar su vida, su daño, sus habilidades y lo que sueltan. Si juegas, te puede quitar la sorpresa.</span>
        </label>
      )}
      {groups.map(([group, some]) => (group
        ? <Fold key={group} title={group} count={some.length} open={some.some((e) => e.id === focus)}>{list(some)}</Fold>
        : <div key="todas">{list(some)}</div>))}
    </div>
  );
}

export function EntryList({ entries, focus, where = false, ...actions }: { entries: Entry[]; focus?: string; where?: boolean } & EntryActions) {
  return (
    <ul className="divide-y divide-stone-700">
      {entries.map((entry) => <EntryRow key={`${entry.chapter}-${entry.id}`} entry={entry} focused={entry.id === focus} where={where} {...actions} />)}
    </ul>
  );
}

/** Una línea que se abre al tocarla. `where` dice de qué catálogo es, para los resultados de una búsqueda */
function EntryRow({ entry, focused, where, secrets, onSecrets, onOpen, back }: { entry: Entry; focused: boolean; where: boolean } & EntryActions) {
  const [open, setOpen] = useState(focused);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (focused) row.current?.scrollIntoView({ block: 'start' }); }, [focused]);

  return (
    <li ref={row}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 px-2 py-2 text-left hover:bg-stone-800">
        {entry.enemyId && <EnemyIcon enemyId={entry.enemyId} className="w-8 h-8 shrink-0 text-ember-400" />}
        {entry.classId && <PortraitIcon character={{ name: entry.name, classId: entry.classId }} className="w-8 h-8 shrink-0" />}
        <span className="flex-1 min-w-0">
          <span className="block text-parchment-100">{entry.name}</span>
          <span className={`block text-xs text-parchment-500 ${open ? '' : 'truncate'}`}>{where && `${CATALOGS.find((c) => c.id === entry.chapter)?.title} · `}{entry.summary}</span>
        </span>
        <span aria-hidden className={`text-parchment-700 transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>
      </button>
      {open && (
        <div className="px-2 pb-4 space-y-3 text-sm">
          {focused && back && <button type="button" onClick={back.go} className="text-parchment-500 hover:text-gold-500 underline">← Volver a {back.name}</button>}
          {entry.description && <p className="text-parchment-300 leading-relaxed">{entry.description}</p>}
          {entry.flavor && <p className="italic text-parchment-500">«{entry.flavor}»</p>}
          <Facts facts={entry.facts} onOpen={(to) => onOpen(to, entry)} />
          {!!entry.secrets?.length && (secrets
            ? <Facts facts={entry.secrets} onOpen={(to) => onOpen(to, entry)} />
            : <button type="button" onClick={() => onSecrets(true)} className="text-parchment-500 hover:text-gold-500 underline text-left">
                {entry.chapter === 'enemigos' ? 'Ver también sus cifras, sus habilidades y lo que suelta' : 'Ver qué enemigos lo sueltan'} (puede quitarte la sorpresa)
              </button>)}
        </div>
      )}
    </li>
  );
}

function Facts({ facts, onOpen }: { facts: Fact[]; onOpen: (to: EntryRef) => void }) {
  return (
    <dl className="grid grid-cols-[6.5rem_1fr] sm:grid-cols-[10rem_1fr] gap-x-4 gap-y-2">
      {facts.map((fact, n) => (
        <div key={n} className="contents">
          <dt className="text-parchment-500">{fact.label}</dt>
          <dd className="text-parchment-100 min-w-0 break-words">
            {fact.text}
            {fact.lines?.map((line) => <p key={line}>{line}</p>)}
            {fact.refs && (
              <ul className="flex flex-wrap gap-x-4 gap-y-1">
                {fact.refs.map((to) => (
                  <li key={to.id}>
                    <button type="button" onClick={() => onOpen(to)} className="text-arcane-400 hover:text-gold-500 underline underline-offset-2 text-left">{to.name}</button>
                    {to.note && <span className="text-parchment-500"> {to.note}</span>}
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
