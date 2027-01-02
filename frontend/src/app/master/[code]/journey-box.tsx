'use client';

import { useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { useCatalog } from '@/hooks/useCatalog';
import { checkOf, isCheckPassed, usualRollers } from '@/lib/adventures';
import { api } from '@/lib/api';
import { EdgeNote } from '@/components/shared/Proficiencies';
import { checkName, edgeOn, useEdgeSources, useProficiencies } from '@/lib/proficiencies';
import { AbilityCheck, Character, CheckRequest, GameEvent, OpenJourney, TravelEvent, Whereabouts } from '@/lib/types';

interface OpenJourneyBoxProps {
  campaignId: string;
  journey: OpenJourney;
  position: Whereabouts;
  characters: Character[];
  events: GameEvent[];
  checks: AbilityCheck[];
  blocked: boolean;
  token: string;
  onNarrate: (text: string) => boolean;
  onRequestCheck: (check: CheckRequest) => boolean;
  onEnemiesPlaced: (enemyInstanceIds: string[]) => void;
  onChanged: () => void;
}

const leftText = (days: number) => (days < 1 ? 'menos de un día' : `${Math.round(days)} ${Math.round(days) === 1 ? 'día' : 'días'}`);

/** El viaje a medias: lo que les ha salido al paso y seguir camino. Nada le llega a los jugadores hasta que el máster lo cuenta */
export function OpenJourneyBox({ campaignId, journey, position, characters, events, checks, blocked, token, onNarrate, onRequestCheck, onEnemiesPlaced, onChanged }: OpenJourneyBoxProps) {
  const catalog = useCatalog<TravelEvent>('travel_events');
  const { run, busy, notice } = useAction(onChanged);
  const [placed, setPlaced] = useState<string[]>([]); // los del combate que se acaba de preparar aquí
  const event = catalog.find((e) => e.id === journey.eventId);
  const standing = characters.filter((c) => c.currentHp > 0);
  const isTold = (text: string) => events.some((e) => e.text === text && e.createdAt > journey.since);
  const tell = (text: string, label: string) => (
    <button type="button" disabled={blocked || busy || isTold(text)} onClick={() => onNarrate(text)} className="btn-secondary text-sm disabled:opacity-40">{isTold(text) ? '✓ Contado' : label}</button>
  );

  const check = event?.check;
  const asked = checkOf(check?.label, checks, journey.since);
  const passed = asked && !asked.isOpen && asked.rolls.length > 0 ? isCheckPassed(asked) : null;
  const proficiencies = useProficiencies();
  const sourcesOf = useEdgeSources();
  const edgeOf = (c: Character) => edgeOn(sourcesOf(c), check?.proficiency);
  const rollers = check ? usualRollers({ ...check }, characters, (c) => edgeOf(c).edge) : [];

  const prepare = ({ fight, foes, enemies }: TravelEvent) => run(async () => {
    if (standing.length === 0) throw new Error('No hay ningún personaje en pie para luchar.');
    for (const id of placed) await api.removeEnemy(campaignId, id, token).catch(() => {}); // al repetirlo sobran los de antes, si siguen ahí
    const { enemyIds }: any = await api.proposeEncounter({ campaignId, characterIds: standing.map((c) => c.id), difficulty: fight!, categories: enemies ? undefined : foes, among: enemies, zone: event?.site?.zone ?? position.zone, place: event?.site?.place ?? position.site }, token);
    const { enemyInstanceIds }: any = await api.placeEnemies(campaignId, enemyIds, token);
    setPlaced(enemyInstanceIds);
    onEnemiesPlaced(enemyInstanceIds);
  });

  return (
    <section data-tour="world-journey" aria-label="Viaje a medias" className="border border-gold-600 rounded-sm p-3 space-y-3">
      <p className="text-parchment-300">{journey.daysLeft > 0 ? <>De camino a <strong className="text-gold-500 font-normal">{journey.name}</strong>. Quedan {leftText(journey.daysLeft)}.</> : 'Han llegado, pero algo les sale al paso.'}</p>
      {event && (
        <div className="space-y-2 text-sm">
          <h3 className="text-gold-500">{event.name}</h3>
          <p className="text-parchment-300">{event.text}</p>
          {tell(event.text, 'Contar a los jugadores')}
          {event.hint && <p className="text-parchment-500 border-l-2 border-gold-600 pl-3"><span className="text-parchment-700">Solo para ti: </span>{event.hint}</p>}
          {check && (
            <div className="space-y-2">
              <p className="text-parchment-500">Tirada de {checkName({ stat: check.stat, proficiencyId: check.proficiency }, proficiencies)} contra {check.difficulty}: {check.label}.</p>
              {!asked && <button type="button" disabled={blocked || busy || rollers.length === 0} onClick={() => onRequestCheck({ label: check.label, stat: check.stat, proficiencyId: check.proficiency, difficulty: check.difficulty, hidden: false, characterIds: rollers.map((c) => c.id) })} className="btn-secondary text-sm disabled:opacity-40">Pedir la tirada{rollers.length === 1 && ` a ${rollers[0].name}`}</button>}
          {!asked && rollers.length === 1 && <p><EdgeNote result={edgeOf(rollers[0])} /></p>}
              {asked && passed === null && <p role="status" className="text-parchment-500">Esperando la tirada.</p>}
              {passed !== null && (
                <>
                  <p role="status" className={passed ? 'text-arcane-400' : 'text-ember-400'}>{passed ? 'Sale bien: ' : 'Sale mal: '}{passed ? check.success : check.failure}</p>
                  {tell(passed ? check.success : check.failure, 'Contar lo que ocurre')}
                </>
              )}
            </div>
          )}
          {event.fight && <button type="button" disabled={blocked || busy} onClick={() => prepare(event)} className="btn-secondary text-sm disabled:opacity-40">Preparar el combate</button>}
        </div>
      )}
      {notice}
      <div className="flex flex-wrap gap-2 pt-1">
        {journey.daysLeft > 0 && <button type="button" disabled={blocked || busy} onClick={() => run(() => api.travel(campaignId, { ...journey.to, onFoot: journey.onFoot, rests: journey.rests, encounters: journey.encounters }, token))} className="btn-primary text-sm disabled:opacity-40">Seguir el viaje</button>}
        <button type="button" disabled={blocked || busy} onClick={() => run(() => api.endJourney(campaignId, token))} className="btn-secondary text-sm disabled:opacity-40">{journey.daysLeft > 0 ? 'Dejar el viaje aquí' : 'Ya está resuelto'}</button>
      </div>
    </section>
  );
}
