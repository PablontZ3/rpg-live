'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { BranchStory as Story, WorldTree } from '@/lib/types';
import { LoadingText } from '@/components/shared/Working';

interface BranchStoryProps {
  branchId: string;
  /** Al cambiar, se vuelve a pedir la historia */
  tree: WorldTree;
  token: string;
}

const LATEST = 6;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const summary = 'cursor-pointer text-xs text-arcane-400 hover:text-parchment-300';

/** Qué se decidió en una rama, por dónde va su historia y quién gobierna */
export function BranchStory({ branchId, tree, token }: BranchStoryProps) {
  const [data, setData] = useState<Story | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    api.getBranchStory(branchId, token).then(
      (story) => { if (isCurrent) { setData(story); setError(null); } },
      (err) => { if (isCurrent) setError(err.message); },
    );
    return () => { isCurrent = false; };
  }, [branchId, tree, token]);

  if (error) return <p role="alert" className="text-sm text-ember-400">{error}</p>;
  if (!data) return <LoadingText text="Recordando su historia…" className="text-sm" />;

  const { decisions, story, older, rulers } = data;
  const nameOf = (id: string) => `«${tree.branches.find((b) => b.id === id)?.name ?? 'otra rama'}»`;
  const [changed, usual] = [rulers.filter((r) => r.isNew), rulers.filter((r) => !r.isNew && r.name)];
  const [before, latest] = [story.slice(0, -LATEST), story.slice(-LATEST)];
  const events = (list: Story['story']) => (
    <ol className="space-y-2 border-l-2 border-stone-600 pl-3">
      {list.map(({ id, text, where, isOnlyHere }) => (
        <li key={id} className="text-parchment-300 break-words">
          {text}
          {(where || isOnlyHere) && <span className="block text-xs text-parchment-500">{capital([where, isOnlyHere ? 'solo en esta rama' : null].filter(Boolean).join(' · '))}</span>}
        </li>
      ))}
    </ol>
  );

  return (
    <div className="space-y-4 text-sm">
      {decisions.length > 0 && (
        <section className="space-y-2">
          <h4 className="text-gold-500">Qué se decidió aquí</h4>
          {decisions.map(({ about, here, others }, i) => (
            <div key={i} className="break-words">
              <p className="text-xs text-parchment-500">{capital(about)}</p>
              <p className="text-parchment-300">{here}</p>
              {others.map((o, j) => <p key={j} className="mt-1 text-xs text-parchment-500">En {o.branches.map(nameOf).join(' y ')}: {o.text}</p>)}
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2">
        <h4 className="text-gold-500">Por dónde va la historia</h4>
        {story.length === 0 && <p className="text-parchment-500">Todavía no ha pasado nada importante: lo primero puede ser cosa vuestra.</p>}
        {before.length > 0 && (
          <details>
            <summary className={summary}>Lo que pasó antes ({before.length + older})</summary>
            <div className="mt-2 space-y-2">
              {older > 0 && <p className="text-xs text-parchment-500">Aquí salen las {before.length} más recientes.</p>}
              {events(before)}
            </div>
          </details>
        )}
        {latest.length > 0 && events(latest)}
      </section>

      <section className="space-y-2">
        <h4 className="text-gold-500">Quién gobierna</h4>
        {changed.length === 0 && <p className="text-parchment-500">Siguen los gobernantes de siempre.</p>}
        {changed.map(({ territory, name, before: old }) => (
          <p key={territory} className="text-parchment-300 break-words">
            {territory}: {name ?? 'nadie, o no se sabe quién'}
            {old && <span className="text-parchment-500"> (antes, {old})</span>}
          </p>
        ))}
        <details>
          <summary className={summary}>{changed.length > 0 ? 'Los que siguen como siempre' : 'Ver quiénes son'} ({usual.length})</summary>
          <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-parchment-500">
            {usual.map(({ territory, name }) => <li key={territory}><span className="text-parchment-300">{territory}</span>: {name}</li>)}
          </ul>
        </details>
      </section>
    </div>
  );
}
