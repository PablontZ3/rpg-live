'use client';

import { ReactNode, useState } from 'react';
import { Branch, WorldTree } from '@/lib/types';
import { BranchStory } from '@/components/shared/BranchStory';

interface BranchTreeProps {
  tree: WorldTree;
  /** La elegida o, sin `onPick`, la de esta partida */
  current: string;
  token: string;
  onPick?: (id: string) => void;
}

const games = (n: number) => (n === 0 ? 'nadie juega en ella ahora' : n === 1 ? 'una partida' : `${n} partidas`);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Las ramas del mundo público, cada una colgando de la que salió, con lo que las separó */
export function BranchTree({ tree, current, token, onPick }: BranchTreeProps) {
  const [opened, setOpened] = useState<string[]>([]);
  const { branches, merged } = tree;
  const nameOf = (id: string | null) => branches.find((b) => b.id === id)?.name ?? 'otra';

  const most = Math.max(...branches.map((b) => b.campaigns));
  const busiest = branches.length > 1 && most > 0 && branches.filter((b) => b.campaigns === most).length === 1 ? branches.find((b) => b.campaigns === most)?.id : null;

  function card(branch: Branch): ReactNode {
    const isCurrent = branch.id === current;
    // Lo que la separa de la otra, y de las que han salido de ella
    const facts = new Map([
      ...branches.filter((b) => b.parentId === branch.id).flatMap((b) => b.splits.map((s): [string, string] => [s.subjectName, s.there])),
      ...branch.splits.map((s): [string, string] => [s.subjectName, s.here]),
    ]);
    const body = (
      <>
        <span className={`block ${isCurrent ? 'text-gold-500' : 'text-parchment-300'}`}>{branch.name}</span>
        <span className="block text-xs text-parchment-500">{[!onPick && isCurrent ? 'la vuestra' : null, branch.id === busiest ? 'la más jugada' : null, games(branch.campaigns)].filter(Boolean).join(' · ')}</span>
        {[...facts].map(([name, fact]) => <span key={name} className="block text-sm text-arcane-400 mt-1">{capital(name)}: {fact}</span>)}
      </>
    );
    const isOpen = opened.includes(branch.id);
    return (
      <div className={`rounded-sm border ${isCurrent ? 'border-gold-500 bg-stone-800' : `border-stone-600 ${onPick ? 'hover:border-gold-500' : ''}`}`}>
        {onPick
          ? <button type="button" aria-pressed={isCurrent} onClick={() => onPick(branch.id)} className="block w-full text-left p-3">{body}</button>
          : <div className="p-3">{body}</div>}
        {/* Se puede leer sin elegirla, y también con la campaña terminada */}
        <details open={isOpen} onToggle={({ currentTarget: { open } }) => setOpened((prev) => [...prev.filter((id) => id !== branch.id), ...(open ? [branch.id] : [])])}>
          <summary className="cursor-pointer px-3 pb-3 text-sm text-arcane-400 hover:text-parchment-300">Su historia y quién gobierna</summary>
          {isOpen && <div className="px-3 pb-3"><BranchStory branchId={branch.id} tree={tree} token={token} /></div>}
        </details>
      </div>
    );
  }

  /** Si alguien juega en ella o en alguna de las que han salido de ella */
  const isLively = (b: Branch): boolean => b.campaigns > 0 || b.id === current || branches.some((child) => child.parentId === b.id && isLively(child));

  function level(parentId: string | null, isFolded = false): ReactNode {
    const all = branches.filter((b) => b.parentId === parentId);
    if (all.length === 0) return null;
    // Las vacías, plegadas al final: con cada choque sale una, y taparían las que se juegan
    const children = parentId === null || isFolded ? all : all.filter(isLively);
    const empty = all.filter((b) => !children.includes(b));
    return (
      <ul className={parentId === null ? '' : 'ml-3 pl-3 mt-2 border-l-2 border-stone-600 space-y-2'}>
        {children.map((b) => <li key={b.id}>{card(b)}{level(b.id, isFolded)}</li>)}
        {empty.length > 0 && (
          <li>
            <details>
              <summary className="cursor-pointer text-sm text-parchment-500 hover:text-parchment-300">{empty.length === 1 ? 'Una rama en la que no juega nadie ahora' : `${empty.length} ramas en las que no juega nadie ahora`}</summary>
              <ul className="mt-2 space-y-2">{empty.map((b) => <li key={b.id}>{card(b)}{level(b.id, true)}</li>)}</ul>
            </details>
          </li>
        )}
      </ul>
    );
  }

  return (
    <div className="space-y-3">
      {level(null)}
      {merged.length > 0 && !onPick && (
        <ul className="text-xs text-parchment-500 space-y-1">
          {merged.map((m) => <li key={m.id}>El {new Date(m.mergedAt).toLocaleDateString('es', { day: 'numeric', month: 'long' })} se unieron dos ramas que chocaban por {m.subjectName}. Todo siguió en «{nameOf(m.intoId)}».</li>)}
        </ul>
      )}
    </div>
  );
}
