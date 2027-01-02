'use client';

import { useState } from 'react';
import { CheckResults, CheckTitle } from '@/components/shared/CheckResults';
import { ErrorNotice } from '@/components/shared/Notices';
import { CheckOptions } from '@/components/shared/Proficiencies';
import { checkTarget, useProficiencies } from '@/lib/proficiencies';
import { recipientNames } from '@/lib/scenes';
import { AbilityCheck, CampaignMember, Character, CheckRequest } from '@/lib/types';
import { NO_OPPONENT, OpponentFields, Rival, opponentOf } from './opponent-fields';
import { Edges, RollerPicker } from './roller-picker';

const FIELD = 'bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm';

interface CheckPanelProps {
  checks: AbilityCheck[];
  characters: Character[];
  members: CampaignMember[];
  rivals: Rival[]; // quién puede tirar en contra
  error: string | null;
  onClearError: () => void;
  onRequest: (check: CheckRequest) => boolean;
  onClose: (checkId: string) => void;
}

/** El máster pide una tirada, contra una dificultad o contra alguien que también tira, y ve cómo le va a cada uno */
export function CheckPanel({ checks, characters, members, rivals, error, onClearError, onRequest, onClose }: CheckPanelProps) {
  const [label, setLabel] = useState('');
  const [target, setTarget] = useState('athletics'); // una pericia, o un atributo solo
  const [edges, setEdges] = useState<Edges>({});
  const proficiencies = useProficiencies();
  const { stat, proficiencyId } = checkTarget(target, proficiencies);
  const opposedBy = proficiencies.find((p) => p.id === proficiencyId)?.opposedBy;
  const [isContest, setIsContest] = useState(false);
  const [against, setAgainst] = useState(NO_OPPONENT);
  const [difficulty, setDifficulty] = useState('12');
  const [hidden, setHidden] = useState(false);
  const [secret, setSecret] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]); // de entrada tiran todos
  const chosen = characters.filter((c) => !excluded.includes(c.id));
  const dc = Number(difficulty);
  // Quien ya no está (un NPC borrado, un enemigo vencido) deja de estar elegido
  const draft = against.picked && !rivals.some((r) => r.name === against.picked) ? NO_OPPONENT : against;
  const opponent = isContest ? opponentOf(draft, rivals, opposedBy) : null;
  const ready = !!label.trim() && chosen.length > 0 && (isContest ? !!opponent : Number.isInteger(dc) && dc >= 1 && dc <= 40);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (ready && onRequest({ label, stat, proficiencyId, edges, ...(opponent ? { opponent } : { difficulty: dc }), hidden, secret, characterIds: chosen.map((c) => c.id) })) {
      setLabel('');
      setEdges({}); // era por lo que pasaba en esa
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <input aria-label="Para qué es la tirada" placeholder="Saltar el foso, mentir al guardia…" maxLength={100} value={label} onChange={(e) => setLabel(e.target.value)} className={`${FIELD} flex-1 min-w-[12rem]`} />
          <select aria-label="Pericia o atributo" value={target} onChange={(e) => setTarget(e.target.value)} className={FIELD}>
            <CheckOptions />
          </select>
          {!isContest && <label className="flex items-center gap-2 text-sm">Dificultad <input type="number" min={1} max={40} value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={`${FIELD} w-16 text-center`} /></label>}
        </div>
        <div role="group" aria-label="Contra qué" className="flex flex-wrap gap-2">
          {([[false, 'Contra una dificultad'], [true, 'Contra alguien que también tira']] as const).map(([value, text]) => (
            <button key={text} type="button" aria-pressed={isContest === value} onClick={() => setIsContest(value)} className={`px-3 py-1 text-xs rounded-sm border ${isContest === value ? 'border-gold-500 text-gold-500' : 'border-stone-600 text-parchment-500'}`}>{text}</button>
          ))}
        </div>
        {isContest && <OpponentFields draft={draft} onChange={setAgainst} rivals={rivals} opposedBy={opposedBy} />}
        <p className="text-xs text-parchment-700">Cada uno tira 1d20 y suma su atributo. Con ventaja son dos dados y cuenta el mejor; con desventaja, el peor.{!isContest && ' Orientación: 8 fácil, 12 normal, 16 difícil, 20 muy difícil.'}</p>
        <RollerPicker
          characters={characters} stat={stat} proficiencyId={proficiencyId} edges={edges} onEdges={setEdges}
          isRolling={(id) => !excluded.includes(id)}
          onToggle={(id) => setExcluded(excluded.includes(id) ? excluded.filter((e) => e !== id) : [...excluded, id])}
        />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />{isContest ? 'No enseñar lo que saca el otro, tampoco al final' : 'No enseñar la dificultad'}</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />Que solo la vean quienes tiran</label>
        <button type="submit" disabled={!ready} className="btn-primary text-sm disabled:opacity-40">Pedir tirada</button>
      </form>
      <ErrorNotice message={error} onClose={onClearError} />
      {[...checks].reverse().map((c) => {
        const waiting = characters.filter((p) => c.characterIds.includes(p.id) && !c.rolls.some((r) => r.characterId === p.id));
        const unrolled = !c.isOpen && c.rolls.length === 0;
        const seenBy = recipientNames(c.recipientIds, members);
        return (
          <section key={c.id} aria-label={`Tirada: ${c.label}`} className="border-t border-stone-700 pt-3 space-y-1">
            <div className="flex justify-between gap-2 text-sm">
              <p className="break-words min-w-0">{c.label} <span className="font-mono text-xs text-parchment-500"><CheckTitle check={c} />{c.hidden && (c.opponent ? ' (no ven lo que saca el otro)' : ' (dificultad oculta)')}</span></p>
              {c.isOpen && <button onClick={() => onClose(c.id)} className="text-xs text-ember-400 hover:underline">Cerrar</button>}
            </div>
            {seenBy && <p className="text-xs text-parchment-700">Solo la ve {seenBy}</p>}
            <CheckResults check={c} />
            {unrolled && <p className="text-xs text-parchment-700">Cerrada sin tirar</p>}
            {!unrolled && waiting.length > 0 && <p className="text-xs text-parchment-700">{c.isOpen ? 'Faltan' : 'Sin tirar'}: {waiting.map((p) => p.name).join(', ')}</p>}
          </section>
        );
      })}
    </div>
  );
}
