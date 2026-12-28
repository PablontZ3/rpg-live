'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { LoadingText } from '@/components/shared/Working';
import { useCompendium } from '@/hooks/useCompendium';
import { CATALOGS, CatalogId, Entry, EntryRef, searchEntries } from '@/lib/compendium';
import { AUDIENCES, GUIDE, GuideChapter, GuideSection, searchGuide } from '@/lib/guide';
import { CatalogChapter, EntryActions, EntryList } from './Compendium';

interface GuideBookProps {
  initialChapter?: string;
  /** Al cambiar de capítulo; la página `/guia` lo pone en la dirección */
  onChapterChange?: (id: string) => void;
  className?: string;
}

type Chapter = Omit<GuideChapter, 'audience' | 'sections'> & { audience: string; sections?: GuideSection[] };

const CATALOG_GROUP = 'Catálogos';
const CHAPTERS: Chapter[] = [...GUIDE, ...CATALOGS.map(({ id, title }) => ({ id, title, audience: CATALOG_GROUP }))];
const GROUPS = [...AUDIENCES, CATALOG_GROUP];
/** Fichas que se enseñan de una búsqueda: con más, es mejor escribir algo más concreto */
const MAX_FOUND = 30;
const SECRETS_KEY = 'rpg_guide_secrets';

type Place = { chapter?: string; entry?: string };

/** La guía entera: índice, buscador y el capítulo elegido */
export function GuideBook({ initialChapter, onChapterChange, className = '' }: GuideBookProps) {
  const [place, setPlace] = useState<Place>({ chapter: initialChapter });
  /** Las fichas desde las que se ha ido saltando a otras, para volver */
  const [trail, setTrail] = useState<EntryRef[]>([]);
  const [query, setQuery] = useState('');
  // Si es el capítulo en el que ya estamos, es el aviso de nuestro propio cambio
  useEffect(() => setPlace((now) => (now.chapter === initialChapter ? now : { chapter: initialChapter })), [initialChapter]);

  const index = Math.max(0, CHAPTERS.findIndex((c) => c.id === place.chapter));
  const chapter = CHAPTERS[index];
  const searching = query.trim() !== '';
  const { entries, failed, retry } = useCompendium(searching || !chapter.sections);
  const results = searchGuide(query);
  const found = useMemo(() => searchEntries(entries ?? [], query), [entries, query]);
  const total = results.length + found.length;

  const [secrets, setSecrets] = useState(false);
  useEffect(() => setSecrets(localStorage.getItem(SECRETS_KEY) === 'true'), []);
  const last = trail[trail.length - 1];

  const content = useRef<HTMLDivElement>(null);
  function go(next: Place, from: EntryRef[] = []) {
    setPlace(next);
    setTrail(from);
    setQuery('');
    if (next.chapter) onChapterChange?.(next.chapter);
    content.current?.scrollTo({ top: 0 });
  }
  const open = (id: string) => go({ chapter: id });
  const actions: EntryActions = {
    secrets,
    onSecrets: (show) => {
      localStorage.setItem(SECRETS_KEY, String(show));
      setSecrets(show);
    },
    onOpen: (to: EntryRef, from: Entry) => go({ chapter: to.chapter, entry: to.id }, [...trail, { chapter: from.chapter, id: from.id, name: from.name }]),
    back: last && { name: last.name, go: () => go({ chapter: last.chapter, entry: last.id }, trail.slice(0, -1)) },
  };
  const waiting = failed
    ? <p role="alert" className="text-sm text-parchment-300">No se han podido cargar los catálogos. <button type="button" onClick={retry} className="underline hover:text-gold-500">Reintentar</button></p>
    : <LoadingText text="Cargando los catálogos…" />;

  return (
    <div className={`flex flex-col md:flex-row gap-4 md:gap-6 ${className}`}>
      <div className="md:w-56 shrink-0 space-y-3 md:overflow-y-auto">
        <input type="search" aria-label="Buscar en la guía" placeholder="Buscar en la guía" value={query} onChange={(e) => setQuery(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm" />
        <select aria-label="Capítulo" value={chapter.id} onChange={(e) => open(e.target.value)} className="md:hidden w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm">
          {GROUPS.map((audience) => (
            <optgroup key={audience} label={audience}>
              {CHAPTERS.filter((c) => c.audience === audience).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </optgroup>
          ))}
        </select>
        <nav aria-label="Capítulos" className="hidden md:block space-y-4">
          {GROUPS.map((audience) => (
            <div key={audience}>
              <p className="text-xs text-parchment-700 mb-1">{audience}</p>
              <ul>
                {CHAPTERS.filter((c) => c.audience === audience).map((c) => {
                  const current = !searching && c.id === chapter.id;
                  return (
                    <li key={c.id}>
                      <button type="button" onClick={() => open(c.id)} aria-current={current ? 'page' : undefined} className={`w-full text-left text-sm px-2 py-1.5 rounded-sm ${current ? 'bg-stone-800 text-gold-500' : 'text-parchment-300 hover:text-gold-500'}`}>{c.title}</button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div ref={content} tabIndex={-1} className="flex-1 min-w-0 min-h-0 overflow-y-auto outline-none">
        {searching ? (
          <div className="max-w-prose space-y-6">
            <p role="status" className="text-sm text-parchment-500">{total > 0 ? `${total} ${total === 1 ? 'resultado' : 'resultados'}` : entries && `No hay nada sobre «${query.trim()}». Prueba con otra palabra.`}</p>
            {entries ? found.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-lg text-parchment-100">En los catálogos</h3>
                <EntryList key={query} entries={found.slice(0, MAX_FOUND)} where {...actions} />
                {found.length > MAX_FOUND && <p className="text-sm text-parchment-500">Y {found.length - MAX_FOUND} más. Escribe algo más concreto para verlas.</p>}
              </section>
            ) : waiting}
            {results.map(({ chapter: from, section }) => (
              <Section key={`${from.id}-${section.title}`} section={section}>
                <button type="button" onClick={() => open(from.id)} className="text-xs text-parchment-500 hover:text-gold-500 underline">Está en «{from.title}»</button>
              </Section>
            ))}
          </div>
        ) : (
          <article className="max-w-prose space-y-6">
            <h2 className="text-2xl text-gold-500">{chapter.title}</h2>
            {chapter.sections
              ? chapter.sections.map((section) => <Section key={section.title} section={section} />)
              : entries ? <CatalogChapter key={`${chapter.id}-${place.entry}`} id={chapter.id as CatalogId} entries={entries} focus={place.entry} {...actions} /> : waiting}
            {CHAPTERS[index + 1] && (
              <button type="button" onClick={() => open(CHAPTERS[index + 1].id)} className="btn-secondary text-sm">Siguiente: {CHAPTERS[index + 1].title}</button>
            )}
          </article>
        )}
      </div>
    </div>
  );
}

function Section({ section, children }: { section: GuideSection; children?: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-lg text-parchment-100">{section.title}</h3>
      {section.list && (
        <ul className="list-disc pl-5 space-y-1 text-parchment-300">
          {section.list.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      {section.text?.map((paragraph) => <p key={paragraph} className="text-parchment-300 leading-relaxed">{paragraph}</p>)}
      {children}
    </section>
  );
}
