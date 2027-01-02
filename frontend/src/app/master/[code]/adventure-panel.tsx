'use client';

import { useEffect, useState } from 'react';
import { EnemyIcon } from '@/components/shared/ParticipantIcon';
import { LoadingText } from '@/components/shared/Working';
import { useAction } from '@/hooks/useAction';
import { useCatalog } from '@/hooks/useCatalog';
import { useAdventureProgress } from '@/hooks/useAdventureProgress';
import { advantageIn, adventureSummary, alreadyHappened, changesIn, checkOf, decisionOf, deedOf, isCheckPassed, isFinished, lifeLostBy, settledResults, startAdventure, usualRollers } from '@/lib/adventures';
import { api } from '@/lib/api';
import { Companion, FULL_PARTY, companionStrength, missingCompanions, outgrownCompanions } from '@/lib/companions';
import { DIFFICULTIES } from '@/lib/encounters';
import { checkName, edgeOn, useEdgeSources, useProficiencies } from '@/lib/proficiencies';
import { questReward } from '@/lib/quests';
import { localizeName } from '@/lib/stats';
import { AbilityCheck, Adventure, AdventureProgress, AdventureScene, CampaignMember, Character, CheckRequest, ChronicleEntry, CombatOutcome, CombatState, GameEvent, NpcInstance, SceneChange, Whereabouts } from '@/lib/types';
import { optionLabel, votersOf } from '@/lib/votes';
import { AdventurePlace } from './adventure-place';
import { Edges, RollerPicker } from './roller-picker';

interface AdventurePanelProps {
  campaignId: string;
  saved?: AdventureProgress | null; // por dónde va, según el servidor
  position: Whereabouts | null; // dónde está el grupo en el mapa del mundo
  characters: Character[];
  members: CampaignMember[];
  events: GameEvent[];
  quests: { id: string; title: string; completed: boolean }[];
  chronicle?: ChronicleEntry[]; // lo último que le ha pasado a cada uno en su mundo
  enemies: { id: string }[]; // los que hay ahora en la campaña
  npcs: NpcInstance[];
  checks: AbilityCheck[];
  itemTemplates: any[];
  enemyTemplates: any[];
  combat: CombatState | null;
  outcome: CombatOutcome | null; // cómo acabó el último
  canFight: boolean; // sin combate en curso, pausa ni final
  token: string;
  onNarrate: (event: { type: 'NARRATION' | 'DECISION'; text: string; options?: { label: string }[] }) => boolean;
  onResolve: (eventId: string, option: string) => void;
  onRequestCheck: (check: CheckRequest) => boolean;
  onAdjustHp: (characterId: string, delta: number) => void;
  onEnemiesPlaced: (enemyInstanceIds: string[], initiative: SceneChange['initiative'], map: AdventureScene['map']) => void;
  onDuel: (rules: NonNullable<AdventureScene['duel']>, map: AdventureScene['map']) => void; // abrir el encuentro entre jugadores con esas reglas
  onChanged: () => void;
}

const levelsText = ({ levels: [from, to], players }: Adventure) =>
  `Niveles ${from} a ${to}${!players ? '' : players[1] < FULL_PARTY ? ', para uno o dos' : `, para ${players[0]} a ${players[1]} jugadores`}`;

/** Historias ya escritas (backend/content/adventures.json): el máster las cuenta escena a escena con un botón para cada cosa */
export function AdventurePanel({ campaignId, saved, position, characters, members, events, quests, chronicle = [], npcs, enemies: placedInCampaign, checks, itemTemplates, enemyTemplates, combat, outcome, canFight, token, onNarrate, onResolve, onRequestCheck, onAdjustHp, onEnemiesPlaced, onDuel, onChanged }: AdventurePanelProps) {
  const adventures = useCatalog<Adventure>('adventures');
  const shops = useCatalog('shops');
  const companions = useCatalog<Companion>('companions');
  const outcomes = useCatalog<{ id: string; denies?: boolean }>('outcomes');
  const { progress, update, error: saveError } = useAdventureProgress(campaignId, saved, token);
  const { run, busy, notice } = useAction(onChanged);
  const [pickedId, setPickedId] = useState<string | null>(null); // la del desplegable, antes de empezarla
  const [chosenVersion, setChosenVersion] = useState<'original' | 'sequel' | null>(null); // null = la que toca según lo que ya ha pasado
  const [chosenRollers, setChosenRollers] = useState<string[] | null>(null); // null = los de costumbre
  const [edges, setEdges] = useState<Edges>({}); // la ventaja o desventaja que da el máster
  const sourcesOf = useEdgeSources();
  const proficiencies = useProficiencies();
  const [chosenDifficulty, setChosenDifficulty] = useState<string | null>(null); // null = la que trae la escena

  const adventure = adventures.find((a) => a.id === progress?.adventureId);

  // Lo que se va resolviendo se apunta en su escena, se haga aquí, en «Narrativa» o en «Pedir una tirada»
  useEffect(() => {
    if (!adventure) return;
    update((now) => {
      if (now?.adventureId !== adventure.id) return now;
      const results = settledResults(adventure, now, events, checks);
      return Object.keys(results).every((i) => results[i].choice === now.results[i]?.choice && results[i].check === now.results[i]?.check) ? now : { ...now, results };
    });
  }, [adventure, events, checks, update]);

  // Y cómo acaba el combate que se preparó aquí
  useEffect(() => {
    update((now) => {
      const placed = now?.placed;
      if (!now || !placed) return now;
      if (combat) {
        const isThis = combat.participants.some((p) => p.enemy && placed.enemyInstanceIds.includes(p.enemy.id));
        const combatId = isThis ? combat.id : undefined; // uno preparado a mano no cuenta para la escena
        return placed.combatId === combatId ? now : { ...now, placed: { ...placed, combatId } };
      }
      if (!placed.combatId || (outcome !== 'victory' && outcome !== 'defeat')) return now;
      const before = now.results[placed.scene];
      const result = { ...before, combat: outcome, ...(outcome === 'defeat' ? { defeats: (before?.defeats ?? 0) + 1 } : {}) };
      return { ...now, placed: { scene: placed.scene, enemyInstanceIds: placed.enemyInstanceIds }, results: { ...now.results, [placed.scene]: result } };
    });
  }, [combat, outcome, update]);

  if (adventures.length === 0) return <LoadingText text="Cargando aventuras…" className="text-sm" />;

  if (!progress || !adventure) {
    // De entrada, la primera que le va al nivel del grupo y que no hayan terminado en esta campaña
    const level = Math.max(1, ...characters.map((c) => c.level));
    const originals = adventures.filter((a) => !a.after);
    const sequelOf = (a: Adventure) => adventures.find((other) => other.after === a.id);
    const isDone = (a: Adventure) => [a, sequelOf(a)].some((version) => version && isFinished(version, quests));
    // Las que son para uno o dos van delante si el grupo es así; las demás sueltas solo se eligen a mano
    const forFew = originals.find((a) => a.players && a.players[1] < FULL_PARTY && characters.length > 0 && characters.length <= a.players[1] && level >= a.levels[0] && level <= a.levels[1] && !isDone(a));
    const chained = originals.filter((a) => !a.players);
    const suggested = forFew ?? chained.find((a) => level <= a.levels[1] && !isDone(a)) ?? chained.find((a) => !isDone(a)) ?? originals[0];
    const listed = originals.find((a) => a.id === pickedId) ?? suggested;
    const sequel = sequelOf(listed);
    const happened = alreadyHappened(listed, chronicle);
    const isOver = !!happened || isFinished(listed, quests);
    const isSequel = !!sequel && (chosenVersion ? chosenVersion === 'sequel' : isOver);
    const picked = isSequel ? sequel : listed;
    const alsoHappened = isSequel && (alreadyHappened(sequel, chronicle) || isFinished(sequel, quests));
    return (
      <div className="space-y-3">
        <p className="text-sm text-parchment-500">Historias listas para dirigir, con sus textos, tiradas, misión y combates a la medida del grupo. Los jugadores no ven nada hasta que tú lo cuentas.</p>
        <select value={listed.id} onChange={(e) => { setPickedId(e.target.value); setChosenVersion(null); }} aria-label="Aventura" className="w-full bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm">
          {originals.map((a) => <option key={a.id} value={a.id}>{a.name} ({levelsText(a).toLowerCase()}){(alreadyHappened(a, chronicle) || isFinished(a, quests)) && ' · ya ocurrió'}</option>)}
        </select>
        {sequel && (
          <div className="space-y-2">
            {isOver && <p className="text-sm text-arcane-400">{happened && !happened.isOwn ? `En vuestro mundo otro grupo ya vivió esta historia: ${happened.text}` : 'Vuestro grupo ya vivió esta historia.'} Por eso sale lo que vino después.</p>}
            <div role="group" aria-label="Qué versión" className="flex flex-wrap gap-2">
              {([['original', listed], ['sequel', sequel]] as const).map(([version, { name }]) => (
                <button key={version} type="button" aria-pressed={(version === 'sequel') === isSequel} onClick={() => setChosenVersion(version)} className={`text-left text-sm px-3 py-2 rounded-sm border ${(version === 'sequel') === isSequel ? 'border-gold-500 bg-stone-800 text-parchment-100' : 'border-stone-600 text-parchment-500 hover:border-gold-500'}`}>
                  <span className="block text-xs text-parchment-500">{version === 'sequel' ? 'Lo que vino después' : 'La primera vez'}</span>{name}
                </button>
              ))}
            </div>
            {isSequel && !isOver && <p className="text-sm text-parchment-500">Cuenta lo que pasa después de «{listed.name}», y la crónica no dice que aquí haya ocurrido. Úsala si vuestra mesa ya la conoce.</p>}
            {!isSequel && isOver && <p className="text-sm text-parchment-500">Contradice lo que ya ha pasado: los que cayeron saldrían como si nada.</p>}
            {alsoHappened && <p className="text-sm text-parchment-500">La continuación también ha ocurrido ya aquí. Puedes dirigirla igual, pero ese final ya está en la crónica o en vuestras misiones.</p>}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-parchment-300 flex-1 min-w-[14rem]">{picked.description} <span className="text-parchment-700">{picked.scenes.length} escenas.</span></p>
          <button onClick={() => update(() => startAdventure(picked.id, [...events, ...checks]))} className="btn-primary text-sm" aria-label={`Dirigir «${picked.name}»`}>Dirigir esta</button>
        </div>
      </div>
    );
  }

  const index = Math.min(progress.scene, adventure.scenes.length - 1);
  const scene = adventure.scenes[index];
  function goTo(next: number) {
    setChosenRollers(null);
    setEdges({});
    setChosenDifficulty(null);
    update((now) => now && { ...now, scene: next });
  }
  const groupLevel = Math.max(1, ...characters.map((c) => c.level));
  const isForFew = !!adventure.players && adventure.players[1] < FULL_PARTY; // medida para jugarse sin compañía
  const needed = scene.encounter && !isForFew ? missingCompanions(companions, characters.length, npcs) : [];
  const isDone = (step: string) => progress.done.includes(`${index}:${step}`);
  function markDone(step: string) {
    const key = `${index}:${step}`;
    update((now) => (!now || now.done.includes(key) ? now : { ...now, done: [...now.done, key] }));
  }

  function leave() {
    if (!confirm('¿Dejar esta aventura? Lo que ya has contado sigue en la partida, pero se pierde por qué escena ibas.')) return;
    const known = npcs.filter((npc) => adventure!.cast?.some((c) => c.name === npc.name));
    if (known.length > 0 && confirm(`¿Quitar también de «NPC» a sus personajes? ${known.map((npc) => npc.name).join(', ')}.`)) {
      run(async () => {
        for (const { id } of known) await api.removeNpc(campaignId, id, token);
      });
    }
    update(() => null);
  }

  // Lo último que ha pasado manda si dos cosas cambian lo mismo
  const changes = changesIn(adventure, progress, index);
  const text = [scene.text, ...changes.flatMap((c) => c.text ?? [])].join('\n\n');
  const skipped = changes.some((c) => c.skipEncounter);
  const ownDifficulty = [...changes].reverse().find((c) => c.difficulty)?.difficulty ?? scene.encounter?.difficulty ?? 'balanced';
  const difficulty = chosenDifficulty ?? ownDifficulty;
  const placeEnemies = ({ enemies, leader: usual, leaderName }: NonNullable<AdventureScene['encounter']>) => run(async () => {
    const leader = changes.some((c) => c.withoutLeader) ? undefined : usual;
    const standing = characters.filter((c) => c.currentHp > 0).map((c) => c.id);
    if (standing.length === 0) throw new Error('No hay ningún personaje en pie para luchar.');
    // Al repetirlo, tras una derrota o por no gustar los que han salido, sobran los de la vez anterior
    const before = progress?.placed;
    if (before?.scene === index) {
      for (const { id } of placedInCampaign) if (before.enemyInstanceIds.includes(id)) await api.removeEnemy(campaignId, id, token);
    }
    for (const { id, changes: stronger } of outgrownCompanions(companions, npcs, groupLevel)) await api.updateNpc(campaignId, id, stronger, token);
    const { enemyIds }: any = await api.proposeEncounter({ campaignId, characterIds: standing, difficulty, enemyIds: enemies, leaderId: leader }, token);
    const { enemyInstanceIds }: any = await api.placeEnemies(campaignId, enemyIds, token);
    const boss = leader && leaderName && enemyInstanceIds[enemyIds.indexOf(leader)];
    if (boss) await api.renameEnemy(campaignId, boss, leaderName, token);
    markDone('encounter');
    update((now) => now && { ...now, placed: { scene: index, enemyInstanceIds } });
    onEnemiesPlaced(enemyInstanceIds, advantageIn(changes) ?? undefined, scene.map);
  });

  const deed = deedOf(adventure);
  const denies = (outcomeId: string) => !!outcomes.find((o) => o.id === outcomeId)?.denies; // «en esta rama no ha pasado»
  const doneBefore = deed && chronicle.find((e) => !e.isOwn && e.subjectId === deed.subjectId && !denies(e.outcomeId));
  const original = adventures.find((a) => a.id === adventure.after);
  const before = original && alreadyHappened(original, chronicle);
  const isOwnPast = !!original && (before ? before.isOwn : isFinished(original, quests));
  const next = !original && doneBefore && alreadyHappened(adventure, chronicle) ? adventures.find((a) => a.after === adventure.id) : undefined;
  const { options, check, quest, reward, shopId, encounter, duel, map } = scene;
  const cast = (scene.cast ?? []).flatMap((id) => adventure.cast?.find((npc) => npc.id === id) ?? []);
  const edgeOf = (c: Character) => edgeOn(sourcesOf(c), check?.proficiency, edges[c.id]).edge;
  const rolling = check ? (chosenRollers ? characters.filter((c) => chosenRollers.includes(c.id)) : usualRollers(check, characters, edgeOf)) : [];
  const isRolling = (id: string) => rolling.some((c) => c.id === id);
  const asked = checkOf(check?.label, checks, progress.since);
  const rolled = asked && asked.rolls.length > 0 ? asked : undefined;
  const passed = rolled && isCheckPassed(rolled);
  // Cómo ha salido, cuando ya han tirado todos
  const settled = rolled ? (rolled.isOpen ? undefined : passed) : progress.results[index]?.check;
  const ending = check && settled !== undefined ? (settled ? check.success : check.failure) : undefined;
  const hurt = rolled && !rolled.isOpen && check?.lifeLost ? lifeLostBy(rolled, check.lifeLost, characters) : [];
  const decision = decisionOf(options, events, progress.since);
  const result = progress.results[index] ?? {};
  const isLast = index === adventure.scenes.length - 1;
  const openQuest = quests.find((q) => q.id === progress.questId && !q.completed);
  const winners = rolled ? rolled.rolls.filter((r) => r.success).length : 0;
  const foes = encounter ? [...(encounter.leader && !changes.some((c) => c.withoutLeader) ? [encounter.leader] : []), ...encounter.enemies] : [];
  const chosen = options?.find((o) => o.label === result.choice);
  const button = (step: string, label: string, onClick: () => void, disabled = false) => (
    <button onClick={onClick} disabled={busy || disabled} className="btn-secondary text-sm disabled:opacity-40">{isDone(step) && <span aria-label="hecho">✓ </span>}{label}</button>
  );

  const mapLine = map && <p className="text-parchment-500">Mapa: {map.name}. <span className="text-parchment-700">{map.description} Sale ya puesto, y puedes cambiarlo antes de empezar.</span></p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-gold-500">{adventure.name}</p>
        <p className="text-xs font-mono text-parchment-700 mr-auto">{levelsText(adventure)}</p>
        <button onClick={leave} className="text-xs text-parchment-700 hover:text-parchment-300">Dejar la aventura</button>
      </div>

      <div className="flex items-center gap-2">
        <button onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Escena anterior" className="btn-secondary text-sm disabled:opacity-40">←</button>
        <select value={index} onChange={(e) => goTo(Number(e.target.value))} aria-label="Escena" className="min-w-0 grow bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm">
          {adventure.scenes.map((s, i) => <option key={i} value={i}>{i + 1}. {s.title}</option>)}
        </select>
        <button onClick={() => goTo(index + 1)} disabled={index === adventure.scenes.length - 1} aria-label="Escena siguiente" className="btn-secondary text-sm disabled:opacity-40">→</button>
      </div>

      {doneBefore && <p className="text-sm text-arcane-400">En el mundo público otro grupo {doneBefore.isParallel ? 'está cambiando esta historia a la vez que vosotros' : 'ya cambió esta historia'}: {doneBefore.text} {doneBefore.isParallel ? 'Puedes dirigirla igual: si la vuestra acaba de otra forma, el mundo se divide en dos ramas.' : 'Puedes dirigirla igual, pero en la crónica ese final ya tiene dueño.'}{next && ` Para contar lo que vino después, déjala y elige «${next.name}».`}</p>}

      {original && <p className="text-sm text-parchment-500">Viene después de «{original.name}»: {before?.text ?? deedOf(original)?.text}{isOwnPast && ' Lo hicisteis vosotros: donde el texto dice «alguien», díselo a ellos.'}</p>}

      {/* Con cada escena, una nueva: si no, seguiría el aviso de haberlos colocado */}
      {adventure.at && <AdventurePlace key={index} campaignId={campaignId} at={adventure.at} position={position} canMove={canFight} token={token} onChanged={onChanged} />}

      {notice}
      {saveError && <p role="alert" className="text-sm text-ember-400">{saveError}</p>}

      <div className="space-y-2">
        <p className="text-parchment-300 whitespace-pre-line">{text}</p>
        {button('text', 'Contar a los jugadores', () => onNarrate({ type: 'NARRATION', text }) && markDone('text'))}
      </div>

      {scene.hint && <p className="text-sm text-parchment-500 border-l-2 border-gold-600 pl-3"><span className="text-parchment-700">Solo para ti: </span>{scene.hint}</p>}

      {changes.length > 0 && (
        <ul aria-label="Por lo que ha pasado" className="text-sm text-arcane-400 border-l-2 border-arcane-500 pl-3 space-y-1">
          {changes.map((change, i) => <li key={i}>{change.note}</li>)}
          {advantageIn(changes) === null && <li>Una ventaja anula la otra: nadie sale con ella.</li>}
        </ul>
      )}

      <ul className="space-y-3 text-sm">
        {cast.length > 0 && (
          <li className="space-y-1">
            <p className="text-parchment-500">Aparece: {cast.map((npc) => npc.name).join(', ')}. <span className="text-parchment-700">Al crearlo sale en «NPC» y puedes hablar con su nombre en el chat.</span></p>
            <div className="flex flex-wrap gap-2">
              {cast.map(({ name, description, portraitId, voiceId, hp, weaponDamage, accuracy }) => npcs.some((npc) => npc.name === name)
                ? <span key={name} className="px-3 py-2 text-parchment-700">✓ {name}: en «NPC»</span>
                : <button key={name} disabled={busy} className="btn-secondary text-sm disabled:opacity-40" onClick={() => run(async () => {
                    await api.createNpc(campaignId, { name, description, portraitId, voiceId: voiceId ?? null, currentHp: hp ?? null, maxHp: hp ?? null, weaponDamage: weaponDamage ?? null, accuracy: accuracy ?? 0, controlledByMaster: !hp }, token);
                  })}>Crear a {name}</button>)}
            </div>
          </li>
        )}
        {quest && (
          <li className="space-y-1">
            <p className="text-parchment-500">Misión: {quest.title}. <span className="text-parchment-700">{quest.description} Da {questReward(quest, itemTemplates)}.</span></p>
            {button('quest', 'Crear la misión', () => run(async () => {
              const { id: questId } = await api.createQuest(campaignId, quest, token);
              update((now) => now && { ...now, questId });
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
            <p className="text-parchment-500">Decisión: <span className="text-parchment-700">{options.map((o) => o.label).join(' · ')}</span></p>
            {button('options', 'Preguntar qué hacen', () => onNarrate({ type: 'DECISION', text: '¿Qué hacéis?', options: options.map(({ label }) => ({ label })) }) && markDone('options'))}
            {decision && !decision.resolution && (
              <div className="space-y-2 pt-1">
                <p className="text-xs text-parchment-700">Pulsa lo que ocurre. Sus votos orientan, pero decides tú.</p>
                <div className="flex flex-wrap gap-2">
                  {decision.options!.map(optionLabel).map((option) => {
                    const voters = votersOf(decision, option, members);
                    return (
                      <button key={option} onClick={() => onResolve(decision.id, option)} className="text-left px-3 py-2 rounded-sm border border-stone-600 text-parchment-300 hover:border-gold-500">
                        {option}
                        {voters.length > 0 && <span className="block text-xs text-gold-500">{voters.length} {voters.length === 1 ? 'voto' : 'votos'}: {voters.join(', ')}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {result.choice && <p role="status" className="text-arcane-400">Ocurre: {result.choice}</p>}
            {chosen?.text && (
              <div className="space-y-1">
                <p className="text-parchment-300">{chosen.text}</p>
                {button('choice', 'Contar lo que ocurre', () => onNarrate({ type: 'NARRATION', text: chosen.text! }) && markDone('choice'))}
              </div>
            )}
          </li>
        )}
        {check && (
          <li className="space-y-1">
            <p className="text-parchment-500">Tirada de {checkName({ stat: check.stat, proficiencyId: check.proficiency }, proficiencies)} contra {check.difficulty}: {check.label}. <span className="text-parchment-700">Si lo consiguen: {check.success} Si no: {check.failure}</span></p>
            <RollerPicker
              characters={characters} stat={check.stat} proficiencyId={check.proficiency ?? null} edges={edges} onEdges={setEdges} isRolling={isRolling}
              onToggle={(id) => setChosenRollers(isRolling(id) ? rolling.filter((c) => c.id !== id).map((c) => c.id) : [...rolling.map((c) => c.id), id])}
            />
            {button('check', 'Pedir la tirada', () => {
              const { label, stat, proficiency: proficiencyId, difficulty } = check;
              if (onRequestCheck({ label, stat, proficiencyId, edges, difficulty, hidden: false, characterIds: rolling.map((c) => c.id) })) markDone('check');
            }, rolling.length === 0)}
            {!rolled && result.check !== undefined && <p role="status" className={result.check ? 'text-arcane-400' : 'text-ember-400'}>{result.check ? 'Salió bien.' : 'Salió mal.'}</p>}
            {rolled && (
              <p role="status" className={passed ? 'text-arcane-400' : 'text-ember-400'}>
                {winners === 1 ? 'Lo consigue 1' : `Lo consiguen ${winners}`} de {rolled.rolls.length}{rolled.isOpen ? ', y faltan por tirar' : passed ? ': sale bien' : ': sale mal'}.
              </p>
            )}
            {ending && (
              <div className="space-y-1">
                <p className="text-parchment-300">{ending}</p>
                {button('outcome', 'Contar lo que ocurre', () => onNarrate({ type: 'NARRATION', text: ending }) && markDone('outcome'))}
              </div>
            )}
            {hurt.length > 0 && !isDone('damage') && button('damage', `Quitarles vida: ${hurt.map(({ character, amount }) => `${character.name} −${amount}`).join(', ')}`, () => {
              for (const { character, amount } of hurt) onAdjustHp(character.id, -amount);
              markDone('damage');
            })}
            {isDone('damage') && <p className="text-parchment-700">✓ Vida quitada a quienes fallaron.</p>}
            {characters.length > 1 && <p className="text-xs text-parchment-700">{check.everyone ? 'Les toca a todos.' : 'Sale marcado quien mejor lo hace. Cámbialo si lo intenta otro.'} Si tiran varios, sale bien cuando lo consigue al menos la mitad.</p>}
          </li>
        )}
        {encounter && (
          <li className="space-y-1">
            <p className="text-parchment-500 flex flex-wrap gap-x-3 gap-y-1">Combate:
              {foes.map((id, i) => <span key={i} className="text-parchment-700"><EnemyIcon enemyId={id} className="inline w-4 h-4 mr-1 align-text-bottom" />{(i === 0 && id === encounter.leader && encounter.leaderName) || localizeName(enemyTemplates, id)}</span>)}
            </p>
            {mapLine}
            <p className="text-xs text-parchment-700">Se elige cuántos y cuáles según quién esté en pie. Después puedes cambiarlo antes de empezar.</p>
            <p className="text-xs text-parchment-700">Entre un combate y otro, dales un descanso en «Grupo». Si pierden, arriba te propondremos cómo sigue la historia. Después puedes preparar el combate otra vez, con menos dificultad si quieres.</p>
            {characters.length < FULL_PARTY && !isForFew && <p className="text-xs text-parchment-700">Sois pocos para lo que viene. Los compañeros luchan solos, suben de fuerza con el grupo y salen ya marcados al preparar el combate.</p>}
            {needed.length > 0 && (
              <button disabled={busy} className="btn-secondary text-sm disabled:opacity-40" onClick={() => run(async () => {
                const strength = companionStrength(groupLevel);
                for (const { name, description, portraitId, voiceId } of needed) await api.createNpc(campaignId, { name, description, portraitId, voiceId: voiceId ?? null, ...strength, currentHp: strength.maxHp, controlledByMaster: false }, token);
                return { message: `Ya os ${needed.length === 1 ? 'acompaña' : 'acompañan'} ${needed.map((c) => c.name).join(' y ')}. ${needed.length === 1 ? 'Está' : 'Están'} en «NPC».` };
              })}>Añadir a {needed.map((c) => c.name).join(' y ')} al grupo</button>
            )}
            <label className="flex items-center gap-2 text-parchment-500">Dificultad
              <select value={difficulty} onChange={(e) => setChosenDifficulty(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1">
                {DIFFICULTIES.filter((d) => d.id !== 'deadly').map((d) => <option key={d.id} value={d.id}>{d.label}{d.id === ownDifficulty && ' (la de la escena)'}</option>)}
              </select>
            </label>
            {button('encounter', skipped ? 'Pelear de todas formas' : 'Preparar el combate', () => placeEnemies(encounter), !canFight)}
            {result.combat && <p role="status" className={result.combat === 'victory' ? 'text-arcane-400' : 'text-ember-400'}>{result.combat === 'victory' ? 'Ganado.' : 'Perdido.'}</p>}
          </li>
        )}
        {duel && (
          <li className="space-y-1">
            <p className="text-parchment-500">Combate entre jugadores: {duel.mode === 'ffa' ? 'todos contra todos' : 'por equipos'}. <span className="text-parchment-700">No es a muerte: al acabar, cada uno recupera la vida y el recurso con que entró.</span></p>
            {mapLine}
            {button('duel', 'Preparar el duelo', () => { markDone('duel'); onDuel(duel, map); }, !canFight || characters.filter((c) => c.currentHp > 0).length < 2)}
            {characters.length < 2 && <p className="text-xs text-parchment-700">Hacen falta al menos dos personajes.</p>}
          </li>
        )}
        {reward && (
          <li className="space-y-1">
            <p className="text-parchment-500">Recompensa: {reward.text} <span className="text-parchment-700">Da a cada uno {questReward(reward, itemTemplates)}.</span></p>
            {button('reward', 'Darla al grupo', () => run(async () => {
              const given = await api.awardParty(campaignId, { xp: reward.xpReward, gold: reward.goldReward, items: reward.itemRewards }, token);
              markDone('reward');
              return given;
            }))}
          </li>
        )}
        {isLast && (
          <li className="space-y-2">
            <p className="text-parchment-500">Para terminar. <span className="text-parchment-700">El resumen recuerda a los jugadores lo que decidieron, lo que intentaron y los combates que ganaron.</span></p>
            <div className="flex flex-wrap gap-2">
              {openQuest && button('complete', `Completar «${openQuest.title}»`, () => run(async () => {
                await api.setQuestCompleted(campaignId, openQuest.id, true, token);
                markDone('complete');
                return { message: 'Misión completada: la recompensa ya está entregada.' };
              }))}
              {button('summary', 'Contar el resumen', () => onNarrate({ type: 'NARRATION', text: adventureSummary(adventure, progress, characters) }) && markDone('summary'))}
            </div>
          </li>
        )}
      </ul>
    </div>
  );
}
