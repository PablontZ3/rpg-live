'use client';

import { useEffect, useRef, useState } from 'react';
import { AUDIENCES, GUIDE, GuideSection, searchGuide } from '@/lib/guide';

interface GuideBookProps {
  initialChapter?: string;
  /** Al cambiar de capítulo; la página `/guia` lo pone en la dirección */
  onChapterChange?: (id: string) => void;
  className?: string;
}

/** La guía entera: índice, buscador y el capítulo elegido */
export function GuideBook({ initialChapter, onChapterChange, className = '' }: GuideBookProps) {
  const [chapterId, setChapterId] = useState(initialChapter);
  const [query, setQuery] = useState('');
  useEffect(() => setChapterId(initialChapter), [initialChapter]);

  const index = Math.max(0, GUIDE.findIndex((c) => c.id === chapterId));
  const chapter = GUIDE[index];
  const searching = query.trim() !== '';
  const results = searchGuide(query);

  const content = useRef<HTMLDivElement>(null);
  function open(id: string) {
    setChapterId(id);
    setQuery('');
    onChapterChange?.(id);
    content.current?.scrollTo({ top: 0 });
  }

  return (
    <div className={`flex flex-col md:flex-row gap-4 md:gap-6 ${className}`}>
      <div className="md:w-56 shrink-0 space-y-3 md:overflow-y-auto">
        <input type="search" aria-label="Buscar en la guía" placeholder="Buscar en la guía" value={query} onChange={(e) => setQuery(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm" />
        <select aria-label="Capítulo" value={chapter.id} onChange={(e) => open(e.target.value)} className="md:hidden w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm">
          {AUDIENCES.map((audience) => (
            <optgroup key={audience} label={audience}>
              {GUIDE.filter((c) => c.audience === audience).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </optgroup>
          ))}
        </select>
        <nav aria-label="Capítulos" className="hidden md:block space-y-4">
          {AUDIENCES.map((audience) => (
            <div key={audience}>
              <p className="text-xs text-parchment-700 mb-1">{audience}</p>
              <ul>
                {GUIDE.filter((c) => c.audience === audience).map((c) => {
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
            <p role="status" className="text-sm text-parchment-500">{results.length === 0 ? `No hay nada sobre «${query.trim()}». Prueba con otra palabra.` : results.length === 1 ? '1 apartado' : `${results.length} apartados`}</p>
            {results.map(({ chapter: from, section }) => (
              <Section key={`${from.id}-${section.title}`} section={section}>
                <button type="button" onClick={() => open(from.id)} className="text-xs text-parchment-500 hover:text-gold-500 underline">Está en «{from.title}»</button>
              </Section>
            ))}
          </div>
        ) : (
          <article className="max-w-prose space-y-6">
            <h2 className="text-2xl text-gold-500">{chapter.title}</h2>
            {chapter.sections.map((section) => <Section key={section.title} section={section} />)}
            {GUIDE[index + 1] && (
              <button type="button" onClick={() => open(GUIDE[index + 1].id)} className="btn-secondary text-sm">Siguiente: {GUIDE[index + 1].title}</button>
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
