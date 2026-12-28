'use client';

import { useState } from 'react';
import { EnemyIcon } from '@/components/shared/ParticipantIcon';
import { LoadingText } from '@/components/shared/Working';
import { useAction } from '@/hooks/useAction';
import { useCatalog } from '@/hooks/useCatalog';
import { AdventureProgress, readAdventureProgress, saveAdventureProgress } from '@/lib/adventures';
import { api } from '@/lib/api';
import { DIFFICULTIES } from '@/lib/encounters';
import { STAT_LABELS } from '@/lib/itemStats';
import { questReward } from '@/lib/quests';
import { localizeName } from '@/lib/stats';
import { AbilityCheck, Adventure, AdventureScene, CheckRequest } from '@/lib/types';

interface AdventurePanelProps {
  campaignId: string;
  characters: { id: string; name: string; currentHp: number }[];
  enemies: { id: string }[]; // los que hay ahora en la campaña
  checks: AbilityCheck[];
  itemTemplates: any[];
  enemyTemplates: any[];
  canFight: boolean; // sin combate en curso, pausa ni final
  token: string;
  onNarrate: (event: { type: 'NARRATION' | 'DECISION'; text: string; options?: { label: string }[] }) => boolean;
  onRequestCheck: (check: CheckRequest) => boolean;
  onEnemiesPlaced: (enemyInstanceIds: string[]) => void;
  onChanged: () => void;
}

const levelsText = ([from, to]: [number, number]) => `Niveles ${from} a ${to}`;

/** Historias ya escritas (backend/content/adventures.json): el máster las cuenta escena a escena con un botón para cada cosa */
export function AdventurePanel({ campaignId, characters, enemies: placedInCampaign, checks, itemTemplates, enemyTemplates, canFight, token, onNarrate, onRequestCheck, onEnemiesPlaced, onChanged }: AdventurePanelProps) {
  const adventures = useCatalog<Adventure>('adventures');
  const shops = useCatalog('shops');
  const [progress, setProgress] = useState<AdventureProgress | null>(() => readAdventureProgress(campaignId));
  const { run, busy, notice } = useAction(onChanged);
  const [excluded, setExcluded] = useState<string[]>([]); // de entrada tiran todos
  const [chosenDifficulty, setChosenDifficulty] = useState<string | null>(null); // null = la que trae la escena

  function update(next: AdventureProgress | null) {
    setProgress(next);
    saveAdventureProgress(campaignId, next);
  }

  if (adventures.length === 0) return <LoadingText text="Cargando aventuras…" className="text-sm" />;

  const adventure = adventures.find((a) => a.id === progress?.adventureId);
  if (!progress || !adventure) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-parchment-500">Historias listas para dirigir, con sus textos, tiradas, misión y combates a la medida del grupo. Los jugadores no ven nada hasta que tú lo cuentas.</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {adventures.map((a) => (
            <li key={a.id} className="border border-stone-700 rounded-sm p-3 flex flex-col gap-2">
              <div>
                <p className="text-gold-500">{a.name}</p>
                <p className="text-xs font-mono text-parchment-700">{levelsText(a.levels)} · {a.scenes.length} escenas</p>
              </div>
              <p className="text-sm text-parchment-500 grow">{a.description}</p>
              <button onClick={() => update({ adventureId: a.id, scene: 0, done: [] })} className="btn-secondary text-sm" aria-label={`Dirigir «${a.name}»`}>Dirigir esta</button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const index = Math.min(progress.scene, adventure.scenes.length - 1);
  const scene = adventure.scenes[index];
  function goTo(next: number) {
    setExcluded([]);
    setChosenDifficulty(null);
    update({ ...progress!, scene: next });
  }
  const isDone = (step: string) => progress.done.includes(`${index}:${step}`);
  function markDone(step: string) {
    // Sobre lo último guardado: mientras el servidor contestaba, el máster ha podido cambiar de escena
    const current = readAdventureProgress(campaignId) ?? progress!;
    const key = `${index}:${step}`;
    if (!current.done.includes(key)) update({ ...current, done: [...current.done, key] });
  }

  function leave() {
    if (confirm('¿Dejar esta aventura? Lo que ya has contado sigue en la partida, pero se pierde por qué escena ibas.')) update(null);
  }

  const difficulty = chosenDifficulty ?? scene.encounter?.difficulty ?? 'balanced';
  const placeEnemies = ({ enemies, leader }: NonNullable<AdventureScene['encounter']>) => run(async () => {
    const standing = characters.filter((c) => c.currentHp > 0).map((c) => c.id);
    if (standing.length === 0) throw new Error('No hay ningún personaje en pie para luchar.');
    // Al repetirlo, tras una derrota o por no gustar los que han salido, sobran los de la vez anterior
    const before = progress?.placed;
    if (before?.scene === index) {
      for (const { id } of placedInCampaign) if (before.enemyInstanceIds.includes(id)) await api.removeEnemy(campaignId, id, token);
    }
    const { enemyIds }: any = await api.proposeEncounter({ campaignId, characterIds: standing, difficulty, enemyIds: enemies, leaderId: leader }, token);
    const { enemyInstanceIds }: any = await api.placeEnemies(campaignId, enemyIds, token);
    markDone('encounter');
    update({ ...(readAdventureProgress(campaignId) ?? progress!), placed: { scene: index, enemyInstanceIds } });
    onEnemiesPlaced(enemyInstanceIds);
  });

  const { options, check, quest, shopId, encounter } = scene;
  const rolling = characters.filter((c) => !excluded.includes(c.id));
  const rolled = check && [...checks].reverse().find((c) => c.label === check.label && c.rolls.length > 0);
  const winners = rolled ? rolled.rolls.filter((r) => r.success).length : 0;
  const foes = encounter ? [...(encounter.leader ? [encounter.leader] : []), ...encounter.enemies] : [];
  const button = (step: string, label: string, onClick: () => void, disabled = false) => (
    <button onClick={onClick} disabled={busy || disabled} className="btn-secondary text-sm disabled:opacity-40">{isDone(step) && <span aria-label="hecho">✓ </span>}{label}</button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-gold-500">{adventure.name}</p>
        <p className="text-xs font-mono text-parchment-700 mr-auto">{levelsText(adventure.levels)}</p>
        <button onClick={leave} className="text-xs text-parchment-700 hover:text-parchment-300">Dejar la aventura</button>
      </div>

      <div className="flex items-center gap-2">
        <button onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Escena anterior" className="btn-secondary text-sm disabled:opacity-40">←</button>
        <select value={index} onChange={(e) => goTo(Number(e.target.value))} aria-label="Escena" className="min-w-0 grow bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm">
          {adventure.scenes.map((s, i) => <option key={i} value={i}>{i + 1}. {s.title}</option>)}
        </select>
        <button onClick={() => goTo(index + 1)} disabled={index === adventure.scenes.length - 1} aria-label="Escena siguiente" className="btn-secondary text-sm disabled:opacity-40">→</button>
      </div>

      {notice}

      <div className="space-y-2">
        <p className="text-parchment-300 whitespace-pre-line">{scene.text}</p>
        {button('text', 'Contar a los jugadores', () => onNarrate({ type: 'NARRATION', text: scene.text }) && markDone('text'))}
      </div>

      {scene.hint && <p className="text-sm text-parchment-500 border-l-2 border-gold-600 pl-3"><span className="text-parchment-700">Solo para ti: </span>{scene.hint}</p>}

      <ul className="space-y-3 text-sm">
        {quest && (
          <li className="space-y-1">
            <p className="text-parchment-500">Misión: {quest.title}. <span className="text-parchment-700">{quest.description} Da {questReward(quest, itemTemplates)}.</span></p>
            {button('quest', 'Crear la misión', () => run(async () => {
              await api.createQuest(campaignId, quest, token);
              markDone('quest');
              return { message: 'Misión creada. Está en «Misiones».' };
            }))}
          </li>
        )}
        {shopId && (
          <li className="space-y-1">
            <p className="text-parchment-500">Tienda: {localizeName(shops, shopId)}. <span className="text-parchment-700">Ciérrala en «Tienda» cuando se vayan.</span></p>
            {button('shop', 'Abrir la tienda', () => run(async () => {
              const result = await api.setShop(campaignId, shopId, token);
              markDone('shop');
              return result;
            }))}
          </li>
        )}
        {options && (
          <li className="space-y-1">
            <p className="text-parchment-500">Decisión: <span className="text-parchment-700">{options.join(' · ')}</span></p>
            {button('options', 'Preguntar qué hacen', () => onNarrate({ type: 'DECISION', text: '¿Qué hacéis?', options: options.map((label) => ({ label })) }) && markDone('options'))}
            {isDone('options') && <p className="text-xs text-parchment-700">Sus votos salen en «Narrativa», más arriba. Pulsa allí la opción que ocurre.</p>}
          </li>
        )}
        {check && (
          <li className="space-y-1">
            <p className="text-parchment-500">Tirada de {STAT_LABELS[check.stat]} contra {check.difficulty}: {check.label}. <span className="text-parchment-700">Si lo consiguen: {check.success} Si no: {check.failure}</span></p>
            {characters.length > 1 && (
              <div className="flex flex-wrap gap-2 py-1" role="group" aria-label="Quién tira">
                {characters.map(({ id, name }) => (
                  <label key={id} className={`text-xs px-2 py-1 rounded-sm border cursor-pointer ${excluded.includes(id) ? 'border-stone-700 text-parchment-700' : 'border-gold-500 bg-stone-800'}`}>
                    <input type="checkbox" checked={!excluded.includes(id)} onChange={() => setExcluded(excluded.includes(id) ? excluded.filter((x) => x !== id) : [...excluded, id])} className="mr-1" />{name}
                  </label>
                ))}
              </div>
            )}
            {button('check', 'Pedir la tirada', () => {
              const { label, stat, difficulty } = check;
              if (onRequestCheck({ label, stat, difficulty, hidden: false, characterIds: rolling.map((c) => c.id) })) markDone('check');
            }, rolling.length === 0)}
            {rolled && (
              <p role="status" className={winners * 2 >= rolled.rolls.length ? 'text-arcane-400' : 'text-ember-400'}>
                {winners === 1 ? 'Lo consigue 1' : `Lo consiguen ${winners}`} de {rolled.rolls.length}{rolled.isOpen ? ', y faltan por tirar' : winners * 2 >= rolled.rolls.length ? ': sale bien' : ': sale mal'}.
              </p>
            )}
            {rolling.length > 1 && <p className="text-xs text-parchment-700">Deja marcado solo a quien lo intente. Si tiran varios, sale bien cuando lo consigue al menos la mitad.</p>}
          </li>
        )}
        {encounter && (
          <li className="space-y-1">
            <p className="text-parchment-500 flex flex-wrap gap-x-3 gap-y-1">Combate:
              {foes.map((id) => <span key={id} className="text-parchment-700"><EnemyIcon enemyId={id} className="inline w-4 h-4 mr-1 align-text-bottom" />{localizeName(enemyTemplates, id)}</span>)}
            </p>
            <p className="text-xs text-parchment-700">Se elige cuántos y cuáles según quién esté en pie. Después puedes cambiarlo antes de empezar.</p>
            <p className="text-xs text-parchment-700">Entre un combate y otro, dales un descanso en «Jugadores». Si pierden, haz un descanso largo y prepáralo otra vez con menos dificultad, o sigue la historia desde la derrota.</p>
            <label className="flex items-center gap-2 text-parchment-500">Dificultad
              <select value={difficulty} onChange={(e) => setChosenDifficulty(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1">
                {DIFFICULTIES.filter((d) => d.id !== 'deadly').map((d) => <option key={d.id} value={d.id}>{d.label}{d.id === encounter.difficulty && ' (la de la escena)'}</option>)}
              </select>
            </label>
            {button('encounter', 'Preparar el combate', () => placeEnemies(encounter), !canFight)}
          </li>
        )}
      </ul>
    </div>
  );
}
