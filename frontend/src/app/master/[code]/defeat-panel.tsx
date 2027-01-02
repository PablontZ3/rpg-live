'use client';

import { useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { useCatalog } from '@/hooks/useCatalog';
import { checkOf, isCheckPassed, usualRollers } from '@/lib/adventures';
import { api } from '@/lib/api';
import { EdgeNote } from '@/components/shared/Proficiencies';
import { checkName, edgeOn, useEdgeSources, useProficiencies } from '@/lib/proficiencies';
import { AbilityCheck, Character, CheckRequest, Defeat, GameEvent, OpenDefeat } from '@/lib/types';

interface DefeatPanelProps {
  campaignId: string;
  defeat: OpenDefeat;
  onMap: boolean; // el grupo está colocado en el mapa del mundo
  characters: Character[];
  events: GameEvent[];
  checks: AbilityCheck[];
  token: string;
  onNarrate: (text: string) => boolean;
  onRequestCheck: (check: CheckRequest) => boolean;
  onChanged: () => void;
}

const DAYS = [0, 1, 2, 3, 5, 7, 10, 15, 30, 60, 90];
const GOLD: [number, string][] = [[0, 'nada'], [0.1, 'el 10 %'], [0.25, 'el 25 %'], [0.5, 'la mitad'], [1, 'todo']];
const field = 'bg-stone-800 border border-stone-600 rounded-sm px-2 py-1';

/** Tras perder un combate, cómo sigue la historia. Encima de las pestañas, como el botín de una victoria */
export function DefeatPanel(props: DefeatPanelProps) {
  const { campaignId, defeat, token, onChanged } = props;
  const catalog = useCatalog<Defeat>('defeats');
  const { run, busy, notice } = useAction(onChanged);
  if (catalog.length === 0) return null;
  const chosen = catalog.find((d) => d.id === defeat.defeatId);
  const dismiss = (label: string) => (
    <button type="button" disabled={busy} onClick={() => run(() => api.dismissDefeat(campaignId, token))} className="btn-secondary text-sm disabled:opacity-40">{label}</button>
  );
  return (
    <section aria-label="Tras la derrota" className="lg:col-span-3 panel p-4 border-ember-500 space-y-3 text-sm">
      <h2 className="text-ember-400">{chosen ? chosen.name : 'El grupo ha caído. ¿Qué pasa ahora?'}</h2>
      {notice}
      {chosen
        ? <Aftermath {...props} chosen={chosen}>{dismiss('Ya está resuelto')}</Aftermath>
        : <Choice {...props} catalog={catalog} busy={busy} onChoose={(choice) => run(() => api.resolveDefeat(campaignId, choice, token))}>{dismiss('Lo cuento a mi manera')}</Choice>}
    </section>
  );
}

function Choice({ defeat, onMap, catalog, busy, onChoose, children }: DefeatPanelProps & { catalog: Defeat[]; busy: boolean; onChoose: (choice: { defeatId: string; text: string; days: number; goldLoss: number }) => void; children: React.ReactNode }) {
  const local = catalog.filter((d) => d.places?.includes(defeat.place ?? '') || d.zones?.includes(defeat.zone ?? ''));
  const fitting = catalog.filter((d) => d.foes?.some((f) => defeat.foes.includes(f)));
  const anyFoe = catalog.filter((d) => !d.foes && !d.zones && !d.places);
  const others = catalog.filter((d) => ![...local, ...fitting, ...anyFoe].includes(d));
  const [picked, setPicked] = useState<Defeat>(local[0] ?? fitting[0] ?? anyFoe[0] ?? catalog[0]);
  const [text, setText] = useState(picked.text);
  const [days, setDays] = useState(picked.days);
  const [goldLoss, setGoldLoss] = useState(picked.goldLoss);

  function pick(id: string) {
    const next = catalog.find((d) => d.id === id)!;
    if (text !== picked.text && !confirm('Has cambiado el texto. ¿Elegir otra salida y perder lo escrito?')) return;
    setPicked(next);
    setText(next.text);
    setDays(next.days);
    setGoldLoss(next.goldLoss);
  }
  const group = (label: string, list: Defeat[]) => list.length > 0 && <optgroup label={label}>{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>;

  return (
    <div className="max-w-2xl space-y-3">
      <select value={picked.id} onChange={(e) => pick(e.target.value)} aria-label="Qué pasa tras la derrota" className={`w-full py-2 ${field}`}>
        {group('Van con este sitio', local)}
        {group('Van con estos enemigos', fitting)}
        {group('Valen siempre', anyFoe)}
        {group('Otras', others)}
      </select>
      <p className="text-parchment-500">{picked.description}</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} aria-label="Lo que leerán los jugadores" className={`w-full text-parchment-300 ${field}`} />
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-parchment-500">
        <label className="flex items-center gap-2">Pasan
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Días que pasan" className={field}>
            {/* Los de la salida elegida, aunque no estén en la lista: si no, el desplegable enseñaría otros */}
            {[...new Set([...DAYS, picked.days])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d === 0 ? 'solo unas horas' : d === 1 ? '1 día' : `${d} días`}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">Pierden
          <select value={goldLoss} onChange={(e) => setGoldLoss(Number(e.target.value))} aria-label="Oro que pierden" className={field}>
            {GOLD.map(([share, label]) => <option key={share} value={share}>{share === 0 ? 'nada de oro' : `${label} de su oro`}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-parchment-700">
        Quienes han luchado {picked.recovery >= 1 ? 'recuperan toda la vida y el recurso' : `vuelven en sí con ${picked.recovery === 0.5 ? 'la mitad' : `un ${picked.recovery * 100} %`} de la vida y del recurso`}{picked.refuge && onMap ? ', y el grupo despierta en el pueblo o la ciudad más cercana' : ''}.
        {goldLoss > 0 && ' El oro se queda apuntado aquí arriba, por si lo recuperan.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || !text.trim()} onClick={() => onChoose({ defeatId: picked.id, text, days, goldLoss })} className="btn-primary text-sm disabled:opacity-40">Contarlo y seguir</button>
        {children}
      </div>
    </div>
  );
}

/** Ya lo saben los jugadores: lo que puede venir después */
function Aftermath({ defeat, chosen: { hint, check }, characters, events, checks, onNarrate, onRequestCheck, children }: DefeatPanelProps & { chosen: Defeat; children: React.ReactNode }) {
  const asked = checkOf(check?.label, checks, defeat.since);
  const passed = asked && !asked.isOpen && asked.rolls.length > 0 ? isCheckPassed(asked) : null;
  const proficiencies = useProficiencies();
  const sourcesOf = useEdgeSources();
  const edgeOf = (c: Character) => edgeOn(sourcesOf(c), check?.proficiency);
  const rollers = check ? usualRollers({ ...check }, characters, (c) => edgeOf(c).edge) : [];
  const result = check && (passed ? check.success : check.failure);
  const isTold = events.some((e) => e.text === result && e.createdAt > defeat.since);
  return (
    <div className="max-w-2xl space-y-3">
      {hint && <p className="text-parchment-500 border-l-2 border-gold-600 pl-3"><span className="text-parchment-700">Solo para ti: </span>{hint}</p>}
      {check && (
        <div className="space-y-2">
          <p className="text-parchment-500">Tirada de {checkName({ stat: check.stat, proficiencyId: check.proficiency }, proficiencies)} contra {check.difficulty}: {check.label}.</p>
          {!asked && <button type="button" disabled={rollers.length === 0} onClick={() => onRequestCheck({ label: check.label, stat: check.stat, proficiencyId: check.proficiency, difficulty: check.difficulty, hidden: false, characterIds: rollers.map((c) => c.id) })} className="btn-secondary text-sm disabled:opacity-40">Pedir la tirada{rollers.length === 1 && ` a ${rollers[0].name}`}</button>}
          {!asked && rollers.length === 1 && <p><EdgeNote result={edgeOf(rollers[0])} /></p>}
          {asked && passed === null && <p role="status" className="text-parchment-500">Esperando la tirada.</p>}
          {passed !== null && (
            <>
              <p role="status" className={passed ? 'text-arcane-400' : 'text-ember-400'}>{passed ? 'Sale bien: ' : 'Sale mal: '}{result}</p>
              <button type="button" disabled={isTold} onClick={() => onNarrate(result!)} className="btn-secondary text-sm disabled:opacity-40">{isTold ? '✓ Contado' : 'Contar lo que ocurre'}</button>
            </>
          )}
        </div>
      )}
      {children}
    </div>
  );
}
