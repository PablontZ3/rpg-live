'use client';

import { ProficiencySheet } from '@/components/shared/Proficiencies';
import { CharacterBio, CharacterTitle } from '@/components/shared/CharacterBio';
import { EnemyIcon, NpcIcon, ParticipantIcon, sideColor } from '@/components/shared/ParticipantIcon';
import { CharacterPortrait, PortraitIcon } from '@/components/shared/CharacterPortrait';
import { AuthGate } from '@/components/shared/AuthGate';
import { SessionButtons } from '@/components/shared/SessionButtons';
import { CampaignImage } from '@/components/shared/CampaignImage';
import { CampaignStatusNotice, ConnectionNotice, ErrorNotice, RoomUnavailable } from '@/components/shared/Notices';
import { StatusList } from '@/components/shared/StatusList';
import { useEffect, useRef, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { DEFAULT_PVP, PvpChoice, PvpSetup, pvpMissing, teamsFor } from './pvp-setup';
import { teamStyle } from '@/lib/teams';
import { useCampaignRefresh } from '@/hooks/useCampaignRefresh';
import { useChronicle } from '@/hooks/useChronicle';
import { useCampaignSocket } from '@/hooks/useCampaignSocket';
import { useSession } from '@/hooks/useSession';
import { useNotes } from '@/hooks/useNotes';
import { NotesPanel } from '@/components/shared/NotesPanel';
import { StoryBook } from '@/components/shared/StoryBook';
import { NextTurn, TurnOrder } from '@/components/shared/TurnOrder';
import { useTurnAlert } from '@/hooks/useTurnAlert';
import { OlderButton } from '@/components/shared/OlderButton';
import { UnreadBadge } from '@/components/shared/UnreadBadge';
import { TurnSoundButton } from '@/components/shared/TurnSoundButton';
import { useAction } from '@/hooks/useAction';
import { LoadingText } from '@/components/shared/Working';
import { useHelp, useTutorial } from '@/hooks/useHelp';
import { HelpButtons, TutorialButton, TutorialOffer } from '@/components/help/HelpButtons';
import { useOnce } from '@/hooks/useOnce';
import { useScrollToLatest } from '@/hooks/useScrollToLatest';
import { PointHistory } from '@/components/shared/PointHistory';
import { CombatNow } from '@/components/shared/CombatNow';
import { CombatFeed } from '@/components/shared/CombatFeed';
import { CombatOutcomeBanner } from '@/components/shared/CombatOutcomeBanner';
import { MAX_XP_AWARD, localizeName, movementFor } from '@/lib/stats';
import { sharedNames } from '@/lib/names';
import { slotName } from '@/lib/equipment';
import { BEHAVIORS } from '@/lib/behaviors';
import { deathSaveText, describePvp, guardianOf, isOffline, isPartySide, isStanding, participantEntity, participantName, wayOutText } from '@/lib/combat';
import { cellKey, freeCells, reachableCells } from '@/lib/grid';
import { BARE_MAP, SceneMap, paint } from '@/lib/terrain';
import { useGround } from '@/hooks/useGround';
import { TerrainPicker } from './terrain-picker';
import { decodeUserId } from '@/lib/token';
import { OfflineTurnNotice } from '@/components/shared/OfflineTurnNotice';
import { useQuantity } from '@/components/shared/QuantityInput';
import { ChatPanel, rollAuthor } from '@/components/shared/ChatPanel';
import { AdventureScene, CombatObjective, CombatParticipant, CombatState, DiceRollResult, SceneChange, Whereabouts } from '@/lib/types';
import { CountdownForm } from './countdown-form';
import { ObjectiveForm } from './objective-form';
import { SplitParty } from './split-party';
import { AudienceSelect } from '@/components/shared/AudienceSelect';
import { CombatCountdown } from '@/components/shared/CombatCountdown';
import { CombatObjectives } from '@/components/shared/CombatObjectives';
import { Audience, otherScene, recipientNames } from '@/lib/scenes';
import { isPendingDecision, optionLabel, votersOf } from '@/lib/votes';
import { CheckPanel } from './check-panel';
import { GroupNotes } from '@/components/shared/GroupNotes';
import { encounterDifficulty, partyHealth } from '@/lib/encounters';
import { EncounterEnemies } from './encounter-enemies';
import { EncounterProposal } from './encounter-proposal';
import { ItemReward, ItemRewards } from './item-rewards';
import { DefeatPanel } from './defeat-panel';
import { LootPanel } from './loot-panel';
import { PartyAward } from './party-award';
import { AdventurePanel } from './adventure-panel';
import { usePlaces } from '@/hooks/usePlaces';
import { ChroniclePanel } from './chronicle-panel';
import { InventedItem } from './invented-item';
import { NpcPanel, NpcTurnControls } from './npc-panel';
import { RestControl } from './rest-control';
import { StatusEditor } from './status-editor';
import { ShopControl } from './shop-control';
import { getItemStats } from '@/lib/itemStats';
import { questReward } from '@/lib/quests';
import { MarkList } from '@/components/shared/MarkList';
import { CharacterMarks } from './character-marks';
import { Reinforcements } from './reinforcements';
import { Fold } from '@/components/shared/Fold';
import { SearchBox } from '@/components/shared/SearchBox';
import { matches } from '@/lib/search';
import { FULL_PARTY } from '@/lib/companions';
import { canDiscard } from '@/lib/discard';

// El mapa del mundo pesa: solo se descarga al abrir su pestaña
const WorldPanel = dynamic(() => import('./world-panel').then(mod => ({ default: mod.WorldPanel })), {
  loading: () => <LoadingText text="Cargando el mapa del mundo…" />,
  ssr: false,
});

// Lazy load componentes de combate (solo se usan durante combate)
const TacticalGrid = dynamic(() => import('./tactical-grid').then(mod => ({ default: mod.TacticalGrid })), {
  loading: () => <LoadingText text="Cargando mapa…" />,
  ssr: false,
});

const CombatGrid = dynamic(() => import('@/components/shared/CombatGrid').then(mod => ({ default: mod.CombatGrid })), {
  loading: () => <LoadingText text="Cargando mapa…" />,
  ssr: false,
});

/** El panel va por pestañas. En pantallas anchas los jugadores, el chat y los dados están siempre al lado, sin pestaña propia */
const TABS = { historia: 'Historia', mundo: 'Mundo', combate: 'Combate', grupo: 'Grupo', chat: 'Chat y dados' } as const;
type MasterTab = keyof typeof TABS;
/** En qué pestaña está lo que señala el tutorial, para abrirla */
const TOUR_TABS: Record<string, MasterTab> = {
  'm-adventure': 'historia', 'm-narrative': 'historia', 'm-check': 'historia', 'm-quests': 'historia', 'm-notes': 'historia', 'm-world': 'mundo', 'm-chronicle': 'mundo',
  'm-encounter': 'combate', 'm-combat': 'combate',
  'm-players': 'grupo', 'm-group': 'grupo', 'm-npc': 'grupo', 'm-shop': 'grupo', chat: 'chat',
};

/**
 * Interfaz del Máster en directo (/master/[code])
 * ---------------------------------------------------------------------------
 * Requiere JWT con role: MASTER y ser el dueño de la campaña (se crea/edita
 * desde /lobby). Mientras la campaña está en LOBBY, se muestra el control
 * de sala de espera (quién está listo, expulsar, iniciar partida). En cuanto
 * arranca, se muestra el panel "director de juego" (encuentros, narrativa,
 * dados, HP).
 */
export default function MasterPage({ params }: { params: { code: string } }) {
  const code = params.code.toUpperCase();
  const { token, setToken, expired } = useSession();
  const [campaign, setCampaign] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [enemyTemplates, setEnemyTemplates] = useState<any[]>([]);
  const [itemTemplates, setItemTemplates] = useState<any[]>([]);
  const [raceTemplates, setRaceTemplates] = useState<any[]>([]);
  const [classTemplates, setClassTemplates] = useState<any[]>([]);
  const [backgrounds, setBackgrounds] = useState<any[]>([]);
  const [skillTemplates, setSkillTemplates] = useState<any[]>([]);
  const [statusTemplates, setStatusTemplates] = useState<any[]>([]);
  const [showEncounterModal, setShowEncounterModal] = useState(false);
  const [placedEnemies, setPlacedEnemies] = useState<string[] | null>(null); // los que acaba de colocar una aventura
  const [duel, setDuel] = useState<AdventureScene['duel']>(); // las reglas del duelo de una aventura
  const [advantage, setAdvantage] = useState<SceneChange['initiative']>(); // y quién sale con ventaja
  const [sceneMap, setSceneMap] = useState<SceneMap>(); // y dónde se pelea
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [tab, setTab] = useState<MasterTab>('historia');
  const [preparing, setPreparing] = useState(false); // en la sala de espera, dejando lista la partida
  const [showNarrativeModal, setShowNarrativeModal] = useState(false);

  /** Abre el encuentro con esos enemigos ya marcados: los de una escena o los que salen al paso en un viaje */
  function openEncounter(enemyInstanceIds: string[], initiative?: SceneChange['initiative'], map?: SceneMap) {
    clearCombatError();
    setDuel(undefined);
    setPlacedEnemies(enemyInstanceIds);
    setAdvantage(initiative);
    setSceneMap(map);
    setShowEncounterModal(true);
  }

  // Solo se conecta si existe la sala y es suya
  const isMaster = !!token && campaign?.masterId === decodeUserId(token);
  const socket = useCampaignSocket({ token: isMaster ? token : null, campaignCode: code });
  const {
    combatState, events, presence, diceRolls, checks, checkError, clearCheckError, sendCheck, lobby, gameStarted, combatOutcome,
    startCombat, addToCombat, combatSummary, dmAdjustHp, dmSetStatus, dmEnemyLeaves, dmRetreat, dmSetCountdown, dmClearCountdown, dmMove, dmSetTerrain, dmAddObjective, dmRemoveObjective, forceEndCombat, endTurn, raiseEvent, resolveEventLive, cancelEvent, addEventOption, rollDice,
    setReadyLive, kickPlayerLive, startGameLive, notifyCampaignChanged,
    dmAdjustCharacterHp, characterHp, campaignChangedAt, groupNotesChangedAt, syncCharacterHp,
    combatLog, clearCombatOutcome, combatError, clearCombatError, acting,
    basicAttack, guard, move, messages, unreadMessages, markMessagesRead, sendMessage, chatError, hydrateEvents, hydrateChat,
    actionError, clearActionError, connectionLost,
  } = socket;

  // El máster solo juega los turnos de los NPC que lleva él
  const { muted, toggleMuted } = useTurnAlert(!socket.replay && !!combatState?.participants[combatState.turnIndex]?.npc?.controlledByMaster);

  const refresh = useCampaignRefresh(code, (c) => {
    setLoadError(null);
    setCampaign(c);
    syncCharacterHp(c.members);
  }, (error) => {
    if (error.status === 401) return; // la sesión ha caducado: useSession vuelve al inicio de sesión
    // Un corte pasajero no debe sacar a nadie de la partida; que la sala ya no exista, sí
    const isDeleted = error.status === 404 && campaign;
    if (error.status === 404) setCampaign(null);
    setLoadError(isDeleted ? 'Esta campaña se ha eliminado.' : error.message);
  });

  useEffect(() => {
    if (!token) return;
    refresh(token);
    api.getContent('enemies').then(setEnemyTemplates as any);
    api.getContent('items').then(setItemTemplates as any);
    api.getContent('races').then(setRaceTemplates as any);
    api.getContent('classes').then(setClassTemplates as any);
    api.getContent('backgrounds').then(setBackgrounds as any);
    api.getContent('skills').then(setSkillTemplates as any);
    api.getContent('status_effects').then(setStatusTemplates as any);
  }, [code, token, refresh]);

  const { chronicle, error: chronicleError, reload: reloadChronicle } = useChronicle(campaign?.id, token, `${campaign?.sharedWorld} ${campaign?.branchId} ${campaign?.chronicleSize} ${campaign?.position?.text} ${tab === 'mundo'}`);
  const notes = useNotes(campaign?.id, token);
  const places = usePlaces(campaign?.id, token, `${campaign?.placesKey} ${tab === 'mundo'}`);

  // Al acabar un combate cambian la experiencia, los niveles y los enemigos en pie
  useEffect(() => {
    if (combatOutcome && token) refresh(token);
  }, [combatOutcome, token, refresh]);

  // El constructor de encuentros se cierra al empezar el combate, no al pedirlo: si el servidor lo rechaza, la selección sigue ahí
  useEffect(() => {
    if (combatState) setShowEncounterModal(false);
  }, [combatState]);
  const pointed = useHelp((s) => s.pointed);
  useEffect(() => {
    if (pointed && TOUR_TABS[pointed]) setTab(TOUR_TABS[pointed]);
  }, [pointed]);
  // Al cerrar el tutorial se vuelve a donde se estaba, salvo que haya empezado un combate
  const touring = useHelp((s) => s.tutorial === 'master');
  const beforeTour = useRef<MasterTab | null>(null);
  useEffect(() => {
    if (touring) beforeTour.current = tab;
    else if (beforeTour.current && !combatState) setTab(beforeTour.current);
  }, [touring]);
  useEffect(() => {
    if (tab === 'chat') markMessagesRead();
  }, [tab, unreadMessages]);
  const combatId = combatState?.id;
  useEffect(() => {
    if (combatId) setTab('combate');
  }, [combatId]);

  // `lobby_updated` trae los miembros al día; se vuelca en `campaign` para que
  // los refrescos posteriores (oro, XP, objetos) no queden tapados por él.
  useEffect(() => {
    if (!lobby) return;
    setCampaign((prev: any) => prev && { ...prev, status: lobby.status, members: lobby.members });
    if (token) refresh(token); // descarta lo que se hubiera pedido antes de este cambio
  }, [lobby, token, refresh]);

  const campaignId = campaign?.id;
  useEffect(() => {
    if (campaignId && isMaster) hydrateChat(campaignId);
  }, [campaignId, isMaster, hydrateChat]);

  const pastEvents = campaign?.events;
  useEffect(() => {
    if (pastEvents) hydrateEvents(pastEvents);
  }, [pastEvents, hydrateEvents]);

  useEffect(() => {
    if (gameStarted && token) refresh(token);
  }, [gameStarted, token, refresh]);

  useEffect(() => {
    if (campaignChangedAt && token) refresh(token);
  }, [campaignChangedAt, token, refresh]);

  if (!token) return <AuthGate title={`Panel de Máster · ${code}`} subtitle="Inicia sesión para dirigir esta campaña." expired={expired} onAuth={setToken} />;
  if (!campaign) {
    if (loadError) return <RoomUnavailable message={loadError} onRetry={() => { setLoadError(null); refresh(token); }} />;
    return <main className="min-h-screen flex items-center justify-center"><LoadingText text="Cargando la campaña…" /></main>;
  }

  if (!isMaster) {
    return (
      <main className="min-h-screen flex items-center justify-center px-4">
        <div role="alert" className="panel w-full max-w-md p-8 space-y-4 text-center">
          <p className="text-parchment-300">Esta campaña la dirige otra persona: este panel es solo para su máster.</p>
          <div className="flex gap-2 justify-center flex-wrap">
            <a href={`/player/${code}`} className="btn-primary">Entrar como jugador</a>
            <a href="/lobby" className="btn-secondary">Volver al lobby</a>
          </div>
        </div>
      </main>
    );
  }

  const { status } = campaign;
  const finished = status === 'FINISHED';
  const isLobby = status === 'LOBBY';
  const waiting = isLobby && !preparing;
  // La vida cambia por eventos sin volver a pedir la campaña: manda la última que se conoce
  // En combate, lo que cuesta cada habilidad solo llega con el estado del combate
  const members = campaign.members.map((m: any) => {
    if (!m.character) return m;
    const { currentMp } = combatState?.participants.find((p) => p.character?.id === m.character.id)?.character ?? m.character;
    return { ...m, character: { ...m.character, currentMp, ...characterHp[m.character.id] } };
  });

  async function run(action: () => Promise<any>) {
    setStatusError(null);
    try {
      await action();
      refresh(token!);
    } catch (err: any) {
      setStatusError(err.message);
    }
  }
  const changeStatus = (next: 'EXPLORATION' | 'PAUSED' | 'FINISHED') => {
    if (next === 'FINISHED' && !confirm('¿Terminar la campaña? Nadie más podrá unirse. Podrás reabrirla cuando quieras.')) return;
    run(() => api.setCampaignStatus(campaign.id, next, token!));
  };
  const hideEnemyHp = (hide: boolean) => {
    const show = (value: boolean) => setCampaign((prev: any) => prev && { ...prev, hideEnemyHp: value });
    show(hide); // ya marcada mientras contesta el servidor
    run(() => api.updateCampaign(campaign.id, { hideEnemyHp: hide }, token!).catch((error) => { show(!hide); throw error; }));
  };
  const readmit = (userId: string) => run(() => api.readmitPlayer(campaign.id, userId, token!));
  const notices = (
    <>
      <ConnectionNotice lost={connectionLost} />
      <ErrorNotice message={actionError} onClose={clearActionError} />
      <ErrorNotice message={statusError} onClose={() => setStatusError(null)} />
    </>
  );
  const isHere = (userId: string) => presence.length === 0 || presence.some((p) => p.id === userId);
  const nameOf = (userId: string) => members.find((m: any) => m.userId === userId)?.character?.name;
  const scene = otherScene(members);
  const goesOnFighting = (e: any) => e.isAlive !== false && e.currentHp > 0;
  // Tras una pelea con diez ratas, una sola «Rata Gigante» en las listas
  const standing = (campaign.enemies ?? []).filter((e: any) => goesOnFighting(e) && e.displayName);
  const sharedName = sharedNames(standing.map((e: any) => e.displayName));
  const rivals: { name: string; level?: number }[] = [
    ...(campaign.npcs ?? []).filter((n: any) => n.name).map((n: any) => ({ name: n.name as string })),
    ...standing.map((e: any) => ({ name: sharedName(e.displayName), level: enemyTemplates.find((t) => t.id === e.enemyId)?.level as number | undefined })),
  ].filter((r, i, all) => all.findIndex((other) => other.name === r.name) === i);
  const speakers = rivals.map((r) => r.name);
  /** Oculta lo que es de otra pestaña. «Chat y dados» solo existe en el móvil: en pantallas anchas equivale a Historia */
  const inTab = (name: MasterTab) => (tab === name ? '' : name === 'historia' && tab === 'chat' ? 'max-lg:hidden' : 'hidden');
  /** Los jugadores, el chat y los dados, que en una pantalla ancha están siempre al lado */
  const beside = (name: MasterTab) => (tab === name ? '' : 'max-lg:hidden');
  const chat = (
    <ChatPanel
      fill={!waiting}
      messages={messages}
      userId={decodeUserId(token)}
      rolls={waiting ? diceRolls : undefined} // en partida ya están en «Dados»
      channels={members.length > 0 ? ['GROUP', 'GLOBAL', 'COMBAT', 'MASTER_PRIVATE'] : ['GROUP', 'GLOBAL', 'COMBAT']}
      privateTo={members.map((m: any) => ({ userId: m.userId, name: m.character?.name ?? m.user?.displayName ?? 'Jugador' }))}
      error={chatError}
      onLoadOlder={socket.hasOlderMessages ? () => socket.loadOlderMessages(campaign.id) : undefined}
      speakers={speakers}
      scene={scene}
      describeRecipients={(m) => recipientNames(m.recipientIds, members)}
      onSend={(channel, text, options) => sendMessage({ campaignId: campaign.id, channel, text, ...options })}
      onRoll={(command) => rollDice(command, 'all')}
      onTyping={socket.setTyping}
    />
  );
  const stopped = status === 'PAUSED' || finished;

  if (waiting) {
    return (
      <WaitingRoomMaster
        campaign={campaign}
        members={members}
        onKick={(userId: string) => kickPlayerLive(campaign.id, userId)}
        onStart={() => startGameLive(campaign.id)}
        onPrepare={() => setPreparing(true)}
        onReadmit={readmit}
        notices={notices}
        chat={chat}
        isHere={isHere}
      />
    );
  }

  return (
    <main className="min-h-screen p-4 grid grid-cols-1 lg:grid-cols-3 gap-4 content-start [&>*]:min-w-0">
      <header className="lg:col-span-3 panel p-4 flex flex-wrap gap-3 items-center justify-between">
        <div>
          <h1 className="text-2xl text-gold-500">{campaign.name}</h1>
          <p className="font-mono text-xs text-parchment-700">Sala {code}</p>
          {!combatState && !isLobby && (
            <div data-tour="m-status" className="flex gap-2 mt-2 text-xs">
              {stopped
                ? <button onClick={() => changeStatus('EXPLORATION')} className="btn-primary px-3 py-1">{status === 'PAUSED' ? 'Reanudar' : 'Reabrir campaña'}</button>
                : <button onClick={() => changeStatus('PAUSED')} className="btn-secondary px-3 py-1">Pausar</button>}
              {!finished && <button onClick={() => changeStatus('FINISHED')} className="btn-secondary px-3 py-1">Terminar campaña</button>}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-parchment-500">
            {presence.length > 0 && <span>Conectados:</span>}
            {presence.map((p) => (
              <span key={p.id} title={p.displayName} className="px-2 py-1 bg-stone-800 rounded-sm">{p.id === campaign.masterId ? 'Tú' : nameOf(p.id) ?? p.displayName}</span>
            ))}
          </div>
          <TurnSoundButton muted={muted} onToggle={toggleMuted} />
          <HelpButtons id="master" />
          <PanelTutorial quiet={!!combatState} />
          <SessionButtons />
        </div>
      </header>

      <div className="lg:col-span-3 space-y-2 empty:hidden">{notices}</div>
      <CampaignStatusNotice status={status} className="lg:col-span-3">Puedes consultarla, hablar por el chat y tirar dados. Para cambiar algo, reábrela.</CampaignStatusNotice>

      {isLobby && (
        <div role="status" className="lg:col-span-3 panel border-gold-500 p-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-parchment-300 flex-1 min-w-[14rem]">La partida no ha empezado: {members.length === 0 ? 'todavía no se ha unido nadie' : `${members.filter((m: any) => m.isReady && m.character).length} de ${members.length} preparados`}. Deja lo que quieras listo. <span className="text-parchment-500">Lo que cuentes ahora lo leerán al empezar, y no se puede luchar hasta entonces.</span></p>
          <button onClick={() => setPreparing(false)} className="btn-primary px-3 py-1 text-sm">Volver a la sala de espera</button>
        </div>
      )}

      <nav data-tour="m-tabs" aria-label="Secciones del panel" className="lg:col-span-3 max-lg:sticky top-0 z-30 bg-stone-950 flex border-b border-stone-700 text-sm font-mono">
        {(Object.keys(TABS) as MasterTab[]).map((name) => (
          <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)} className={`flex-1 lg:flex-none px-1 lg:px-6 py-3 ${name === 'chat' ? 'lg:hidden' : ''} ${tab === name ? 'text-gold-500 border-b-2 border-gold-500' : 'text-parchment-700'}`}>
            {TABS[name]}{name === 'chat' && <UnreadBadge count={unreadMessages} />}{name === 'combate' && combatState && <span aria-label="en curso" className="text-ember-400"> ●</span>}
          </button>
        ))}
      </nav>

      {!finished && !combatState && campaign.defeat && (
        <DefeatPanel
          key={campaign.defeat.combatId}
          campaignId={campaign.id}
          defeat={campaign.defeat}
          onMap={!!campaign.position}
          characters={members.filter((m: any) => m.character).map((m: any) => m.character)}
          events={events}
          checks={checks}
          token={token}
          onNarrate={(text) => raiseEvent({ campaignId: campaign.id, type: 'NARRATION', text })}
          onRequestCheck={(check) => sendCheck('request_check', check)}
          onChanged={() => refresh(token)}
        />
      )}

      {!finished && (
        <LootPanel
          defeatId={campaign.defeat?.defeatId}
          changedAt={campaignChangedAt}
          campaignId={campaign.id}
          characters={members.filter((m: any) => m.character).map((m: any) => ({ id: m.character.id, name: m.character.name, here: isHere(m.userId) }))}
          itemTemplates={itemTemplates}
          token={token}
          combatId={combatState?.id}
          onChanged={() => refresh(token)}
        />
      )}

      {/* Los dos bloques solo existen en pantallas anchas: en el móvil sus secciones van sueltas, cada una en su pestaña */}
      <div className="contents lg:flex lg:flex-col lg:gap-4 lg:order-last lg:sticky lg:top-4 lg:h-[calc(100dvh-2rem)] lg:overflow-y-auto">
      <section data-tour="m-players" className={`panel p-4 ${beside('grupo')}`}>
        <h2 className="text-parchment-300 mb-3">Jugadores</h2>
        <ul className="space-y-2 text-sm font-mono">
          {members.filter((m: any) => m.character).map((m: any) => {
            const { currentHp: hp, maxHp = 0, currentMp: mp, maxMp = 0, isAlive: alive, level, classId } = m.character;
            const resourceName = classTemplates.find((k) => k.id === classId)?.resourceName ?? 'Recurso';
            return (
              <li key={m.id}>
                <button onClick={() => setSelectedMemberId(m.id)} className="w-full flex flex-wrap justify-between gap-x-3 hover:text-gold-500 text-left">
                  <span className={alive ? '' : 'text-parchment-700 line-through'}><PortraitIcon character={m.character} className="inline w-5 h-5 mr-2 align-text-bottom" />{m.character.name}{!isHere(m.userId) && <span className="text-xs text-parchment-700"> (sin conexión)</span>}</span>
                  <span className={hp <= 0 ? 'text-ember-500' : 'text-parchment-500'}>{hp}/{Math.max(maxHp, hp)} HP</span>
                  <span className="basis-full pl-7 text-xs text-parchment-700">Nv.{level} · {resourceName} {mp}/{Math.max(maxMp, mp)}{m.scene && ` · en «${m.scene}»`}</span>
                </button>
                <MarkList marks={campaign.marks} characterId={m.character.id} className="pl-7 mt-1" />
              </li>
            );
          })}
          {members.filter((m: any) => m.character).length === 0 && <li className="text-parchment-700">Nadie con personaje asignado todavía.</li>}
        </ul>
        <KickedPlayers players={campaign.kickedMembers} onReadmit={readmit} />
      </section>
      <section className={`panel p-4 flex flex-col lg:grow lg:min-h-[24rem] ${beside('chat')}`}>
        <h2 className="text-parchment-300 mb-3">Chat</h2>
        {chat}
      </section>
      <section className={`panel p-4  ${beside('chat')}`}>
        <h2 className="text-parchment-300 mb-3">Dados</h2>
        <DicePanel onRoll={rollDice} rolls={diceRolls} players={members.map((m: any) => ({ userId: m.userId, name: m.character?.name ?? m.user?.displayName ?? 'Jugador' }))} />
      </section>
      </div>
      <div className="contents lg:flex lg:flex-col lg:gap-4 lg:col-span-2">
      <section data-tour="m-adventure" className={`panel p-4 ${inTab('historia')}`}>
        <h2 className="text-parchment-300 mb-3">Aventura preparada</h2>
        <fieldset disabled={finished} className="contents">
          <AdventurePanel
            campaignId={campaign.id}
            characters={members.filter((m: any) => m.character).map((m: any) => m.character)}
            itemTemplates={itemTemplates}
            enemyTemplates={enemyTemplates}
            enemies={campaign.enemies ?? []}
            saved={campaign.adventure}
            position={campaign.position}
            members={members}
            events={events}
            quests={campaign.quests ?? []}
            chronicle={chronicle?.master?.world}
            npcs={campaign.npcs ?? []}
            combat={combatState}
            outcome={combatOutcome}
            onResolve={resolveEventLive}
            checks={checks}
            canFight={!combatState && !stopped}
            token={token}
            onNarrate={(event) => raiseEvent({ campaignId: campaign.id, ...event })}
            onRequestCheck={(check) => sendCheck('request_check', check)}
            onAdjustHp={dmAdjustCharacterHp}
            onDuel={(rules, map) => { clearCombatError(); refresh(token); setPlacedEnemies(null); setAdvantage(undefined); setDuel(rules); setSceneMap(map); setShowEncounterModal(true); }}
            onEnemiesPlaced={openEncounter}
            onChanged={() => { refresh(token); notifyCampaignChanged(); }}
          />
        </fieldset>
      </section>
      <section data-tour="m-narrative" className={`panel p-4 ${inTab('historia')}`}>
        <h2 className="text-parchment-300 mb-3">Narrativa</h2>
        <fieldset disabled={finished} className="contents">
          <button onClick={() => setShowNarrativeModal(true)} className="btn-primary mb-4">Nuevo evento narrativo</button>
          <EventLog events={events} members={members} itemTemplates={itemTemplates} token={token} onResolve={resolveEventLive} onCancel={cancelEvent} onAddOption={addEventOption} onItemGranted={() => { refresh(token); notifyCampaignChanged(); }} />
        </fieldset>
        {/* Fuera del fieldset: una campaña terminada también se puede releer */}
        {events.length > 0 && token && <StoryBook campaignId={campaign.id} campaignName={campaign.name} token={token} className="btn-secondary mt-3 px-3 py-1 text-sm" />}
        {socket.hasOlderEvents && <div className="mt-3"><OlderButton label="Ver lo narrado antes" onLoad={() => socket.loadOlderEvents(campaign.id)} /></div>}
      </section>
      <section data-tour="m-check" className={`panel p-4 ${inTab('historia')}`}>
        <h2 className="text-parchment-300 mb-3">Pedir una tirada</h2>
        <fieldset disabled={finished} className="contents">
          <CheckPanel
            checks={checks}
            characters={members.filter((m: any) => m.character).map((m: any) => m.character)}
            members={members}
            rivals={rivals}
            error={checkError}
            onClearError={clearCheckError}
            onRequest={(check) => sendCheck('request_check', check)}
            onClose={(checkId) => sendCheck('close_check', { checkId })}
          />
        </fieldset>
      </section>
      <section data-tour="m-quests" className={`panel p-4 ${inTab('historia')}`}>
        <h2 className="text-parchment-300 mb-3">Misiones</h2>
        <fieldset disabled={finished} className="contents">
          <QuestsPanel campaign={campaign} itemTemplates={itemTemplates} token={token} onChanged={() => { refresh(token); notifyCampaignChanged(); }} />
        </fieldset>
      </section>
      <section data-tour="m-notes" className={`panel p-4 ${inTab('historia')}`}>
        <h2 className="text-parchment-300 mb-3">Tus notas</h2>
        <NotesPanel notes={notes} hint="Secretos, nombres, lo que prometió un NPC, ideas para la próxima sesión…" />
        <h2 className="text-parchment-300 mt-6 mb-3">Cuaderno del grupo</h2>
        {token && <GroupNotes campaignId={campaign.id} userId={decodeUserId(token)} isMaster changedAt={groupNotesChangedAt} token={token} />}
      </section>
      {tab === 'mundo' && (
        <section data-tour="m-world" className="panel p-4">
          <h2 className="text-parchment-300 mb-3">Dónde está el grupo</h2>
          <WorldPanel
            campaignId={campaign.id}
            position={campaign.position}
            date={campaign.date}
            journey={campaign.journey ?? null}
            characters={members.filter((m: any) => m.character).map((m: any) => m.character)}
            events={events}
            checks={checks}
            onNarrate={(text) => raiseEvent({ campaignId: campaign.id, type: 'NARRATION', text })}
            onRequestCheck={(check) => sendCheck('request_check', check)}
            onEnemiesPlaced={(ids) => { refresh(token); openEncounter(ids); }}
            openShopId={campaign.openShopId}
            blocked={finished ? 'Reabre la campaña para mover al grupo.' : combatState ? 'En mitad de un combate no se puede mover al grupo por el mundo.' : null}
            places={places}
            isShared={campaign.sharedWorld}
            finished={finished}
            token={token}
            onChanged={() => refresh(token)}
          />
        </section>
      )}
      {tab === 'mundo' && (
        <section data-tour="m-chronicle" className="panel p-4">
          <h2 className="text-parchment-300 mb-3">Crónica del mundo {campaign.sharedWorld ? 'público' : 'privado'}</h2>
          <ChroniclePanel
            campaignId={campaign.id}
            isShared={campaign.sharedWorld}
            places={places}
            chronicle={chronicle}
            error={chronicleError}
            position={campaign.position}
            characters={members.filter((m: any) => m.character).map((m: any) => m.character)}
            quests={campaign.quests ?? []}
            finished={finished}
            token={token}
            onChanged={() => { reloadChronicle(); refresh(token); }}
          />
        </section>
      )}
      <section data-tour="m-encounter" className={`panel p-4 ${combatState ? 'hidden' : inTab('combate')}`}>
        <h2 className="text-parchment-300 mb-3">Encuentro</h2>
        <button onClick={() => { clearCombatError(); refresh(token); setPlacedEnemies(null); setAdvantage(undefined); setDuel(undefined); setSceneMap(undefined); setShowEncounterModal(true); }} className="btn-primary disabled:opacity-40" disabled={!!combatState || stopped}>
          {combatState ? 'Ya hay un combate en curso' : finished ? 'Reabre la campaña para combatir' : stopped ? 'Reanuda la partida para combatir' : 'Nuevo encuentro'}
        </button>
      </section>
      <section data-tour="m-combat" className={`panel p-4 ${inTab('combate')}`}>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="text-parchment-300">{combatState ? 'Combate activo' : 'Combate'}</h2>
          {combatState && <TutorialButton id="master-combate" />}
        </div>
        {combatState && <TutorialOffer id="master-combate" className="mb-3" />}
        {combatError && (
          <button onClick={clearCombatError} className="block w-full text-left text-sm text-ember-400 bg-ember-600/10 border border-ember-600 rounded-sm px-3 py-2 mb-3">
            {combatError} (toca para cerrar)
          </button>
        )}
        {combatOutcome && !combatState && (
          <div className="mb-3">
            <CombatOutcomeBanner outcome={combatOutcome} summary={combatSummary} entries={combatLog} participants={socket.lastParticipants} onClose={clearCombatOutcome} />
            {campaign.adventure && <button onClick={() => setTab('historia')} className="btn-secondary text-sm mt-3">Seguir la aventura</button>}
          </div>
        )}
        {combatState ? (
          <CombatControl
            combatState={combatState}
            combatLog={combatLog}
            replay={socket.replay}
            onSkipReplay={socket.skipReplay}
            changes={socket.lastChanges}
            acting={acting}
            presence={presence}
            reinforcements={!combatState.pvp && (
              <Reinforcements
                campaignId={campaign.id}
                characters={members.map((m: any) => m.character).filter((c: any) => c && c.currentHp > 0 && !combatState.participants.some((p) => p.character?.id === c.id))}
                npcs={(campaign.npcs ?? []).filter((n: any) => n.currentHp > 0 && !combatState.participants.some((p) => p.npc?.id === n.id))}
                enemies={(campaign.enemies ?? []).filter((e: any) => e.currentHp > 0 && !combatState.participants.some((p) => p.enemy?.id === e.id))}
                enemyTemplates={enemyTemplates}
                token={token}
                onJoin={(arrivals) => addToCombat(combatState.id, arrivals)}
                onChanged={() => refresh(token)}
              />
            )}
            onAdjustHp={(participantId: string, delta: number) => dmAdjustHp(participantId, combatState.id, delta)}
            maxHpOf={(p: CombatParticipant) => p.character
              ? members.find((m: any) => m.character?.id === p.character!.id)?.character.maxHp
              : p.enemy ? enemyTemplates.find((t) => t.id === p.enemy!.enemyId)?.hp
              : campaign.npcs?.find((npc: any) => npc.id === p.npc?.id)?.maxHp}
            onEnemyLeaves={(p: CombatParticipant, how: 'surrendered' | 'fled') => {
              const what = how === 'surrendered' ? 'se rinde' : 'huye';
              if (confirm(`¿${participantName(p)} ${what}? Deja el combate y cuenta como vencido${how === 'fled' ? ', pero se lleva su botín' : ''}.`)) dmEnemyLeaves(p.id, how);
            }}
            onRetreat={(p: CombatParticipant) => {
              const others = combatState.participants.filter((other) => other.character && other.id !== p.id);
              const end = p.npc ? '' : others.length === 0 ? ' Es el único personaje que queda: el combate termina sin vencedor.' : others.every((other) => !isStanding(other)) ? ' Los demás han caído: contará como derrota.' : '';
              if (confirm(`¿Sacar a ${participantName(p)} del combate? Conserva la vida que tiene${p.npc ? '' : ' y no gana la experiencia de este combate'}.${end}`)) dmRetreat(combatState.id, p.id);
            }}
            onSetCountdown={(event: string, rounds: number) => dmSetCountdown(combatState.id, event, rounds)}
            onClearCountdown={() => dmClearCountdown(combatState.id)}
            onAddObjective={(objective: Omit<CombatObjective, 'id' | 'done'>) => dmAddObjective(combatState.id, objective)}
            onRemoveObjective={(objective: CombatObjective) => confirm(`¿Quitar el objetivo «${objective.name}»?`) && dmRemoveObjective(combatState.id, objective.id)}
            statusTemplates={statusTemplates}
            onSetStatus={dmSetStatus}
            onRelocate={dmMove}
            onSetTerrain={(rows: string[], event: string) => dmSetTerrain(combatState.id, rows, event)}
            onEndTurn={() => endTurn(combatState)}
            onFinish={() => confirm('¿Finalizar el combate ahora? Termina sin vencedor y nadie gana experiencia.') && forceEndCombat(combatState.id)}
            onNpcAttack={(actorParticipantId: string, targetParticipantId: string) => {
              clearCombatError();
              basicAttack({ combatId: combatState.id, actorParticipantId, targetParticipantId });
            }}
            onNpcGuard={(actorParticipantId: string, targetParticipantId?: string) => {
              clearCombatError();
              guard({ combatId: combatState.id, actorParticipantId, targetParticipantId });
            }}
            onNpcMove={(participantId: string, toX: number, toY: number) => {
              clearCombatError();
              move({ combatId: combatState.id, participantId, toX, toY });
            }}
          />
        ) : (
          <p className="text-parchment-700 text-sm">Ningún combate en curso.</p>
        )}
        <label data-tour="c-hide-hp" className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" disabled={finished} checked={!!campaign.hideEnemyHp} onChange={(e) => hideEnemyHp(e.target.checked)} />
          <span>Ocultar a los jugadores la vida exacta de los enemigos<span className="block text-xs text-parchment-700">Leen cómo están, como «con heridas graves». Tú la ves siempre.</span></span>
        </label>
      </section>
      <section data-tour="m-group" className={`panel p-4 ${inTab('grupo')}`}>
        <h2 className="text-parchment-300">Acciones del grupo</h2>
        <div className="lg:grid lg:grid-cols-2 lg:gap-x-6">
          <RestControl campaignId={campaign.id} disabled={!!combatState || finished || !members.some((m: any) => m.character)} token={token} onChanged={() => refresh(token)} />
          <PartyAward campaignId={campaign.id} disabled={finished || !members.some((m: any) => m.character)} token={token} onChanged={() => refresh(token)} />
          <SplitParty campaignId={campaign.id} members={members} fighting={combatState?.participants.flatMap((p: any) => p.characterId ?? []) ?? []} disabled={finished} token={token} onChanged={() => refresh(token)} />
        </div>
      </section>
      <section data-tour="m-npc" className={`panel p-4 ${inTab('grupo')}`}>
        <h2 className="text-parchment-300 mb-3">NPC</h2>
        <fieldset disabled={finished} className="contents">
          <NpcPanel
            campaignId={campaign.id}
            npcs={campaign.npcs ?? []}
            combatState={combatState}
            token={token}
            onChanged={() => { refresh(token); notifyCampaignChanged(); }}
          />
        </fieldset>
      </section>
      <section data-tour="m-shop" className={`panel p-4 ${inTab('grupo')}`}>
        <h2 className="text-parchment-300 mb-3">Tienda</h2>
        <fieldset disabled={finished} className="contents">
          <ShopControl campaignId={campaign.id} openShopId={campaign.openShopId} audience={campaign.shopAudience} scene={otherScene(campaign.members)} position={campaign.position} itemTemplates={itemTemplates} token={token} onChanged={() => refresh(token)} />
        </fieldset>
      </section>
      </div>

      {showEncounterModal && (
        <EncounterModal
          campaign={campaign}
          members={members}
          enemyTemplates={enemyTemplates}
          skillTemplates={skillTemplates}
          token={token}
          placedEnemies={placedEnemies}
          duel={duel}
          advantage={advantage}
          sceneMap={sceneMap}
          startError={combatError}
          starting={acting}
          onClearStartError={clearCombatError}
          onClose={() => setShowEncounterModal(false)}
          onCampaignChanged={() => { refresh(token); notifyCampaignChanged(); }}
          onStart={(characterIds: string[], enemyInstanceIds: string[], npcIds: string[], initiativeModifiers: Record<string, number>, initialPositions: Record<string, { x: number; y: number }>, terrain: string[], floor: string, site?: { zone: string; place: string }, pvp?: PvpChoice) => {
            startCombat({ campaignId: campaign.id, characterIds, enemyInstanceIds, npcIds, initiativeModifiers, initialPositions, terrain, floor: floor || undefined, site, pvp });
          }}
        />
      )}

      {selectedMemberId && (
        <PlayerDetailModal
          campaignId={campaign.id}
          marks={campaign.marks ?? []}
          finished={finished}
          inCombat={!!combatState}
          member={members.find((m: any) => m.id === selectedMemberId)}
          token={token}
          itemTemplates={itemTemplates}
          raceTemplates={raceTemplates}
          classTemplates={classTemplates}
          backgrounds={backgrounds}
          onClose={() => setSelectedMemberId(null)}
          onAdjustHp={(characterId: string, delta: number) => dmAdjustCharacterHp(characterId, delta)}
          onItemGranted={() => { refresh(token); notifyCampaignChanged(); }}
          onKick={(userId: string) => {
            if (!confirm('¿Expulsar a este jugador? No podrá volver a entrar hasta que lo readmitas.')) return;
            setSelectedMemberId(null);
            kickPlayerLive(campaign.id, userId);
          }}
        />
      )}

      {showNarrativeModal && (
        <NarrativeModal
          campaignId={campaign.id}
          scene={scene}
          itemTemplates={itemTemplates}
          onClose={() => setShowNarrativeModal(false)}
          onRaise={(payload: any) => {
            raiseEvent(payload);
            setShowNarrativeModal(false);
          }}
          onTyping={socket.setTyping}
        />
      )}
    </main>
  );
}

/** Aparte, porque el panel no existe hasta que se carga la campaña y empieza la partida */
function PanelTutorial({ quiet }: { quiet: boolean }) {
  useTutorial('master', quiet);
  return null;
}

function WaitingRoomMaster({ campaign, members, onKick, onStart, onPrepare, onReadmit, notices, chat, isHere }: any) {
  useTutorial('master-espera');
  const missing = members.filter((m: any) => !m.isReady || !m.character);
  const allReady = members.length > 0 && missing.length === 0;
  function startAnyway() {
    const names = missing.map((m: any) => m.character?.name ?? m.user?.displayName ?? 'Jugador').join(', ');
    if (confirm(`Sin preparar: ${names}. Siguen en la partida y pueden entrar cuando quieran. ¿Empezar ya?`)) onStart();
  }
  return (
    <main className="min-h-screen p-4 max-w-3xl mx-auto">
      <header className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl text-gold-500">{campaign.name}</h1>
          <p data-tour="room-code" className="text-xs font-mono text-parchment-700">Sala {campaign.code} · Sala de espera</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <HelpButtons id="master-espera" />
          <SessionButtons />
        </div>
      </header>

      <CampaignImage url={campaign.imageUrl} className="w-full h-40 mb-4" />
      <div className="space-y-2 mb-4 empty:hidden">{notices}</div>

      <div data-tour="waiting-players" className="panel p-4 mb-4">
        <p className="text-sm text-parchment-500 mb-3">Jugadores en la sala</p>
        <ul className="space-y-2 text-sm font-mono">
          {members.map((m: any) => (
            <li key={m.id} className="flex items-center justify-between">
              <span>{m.user?.displayName ?? 'Jugador'} {m.character ? `— ${m.character.name}` : '(sin personaje elegido)'}{!isHere(m.userId) && <span className="text-parchment-700"> · sin conexión</span>}</span>
              <span className="flex items-center gap-3">
                <span className={m.isReady ? 'text-arcane-400' : 'text-parchment-700'}>{m.isReady ? 'Preparado' : 'Esperando'}</span>
                <button onClick={() => onKick(m.userId)} className="text-ember-400 hover:underline text-xs">Expulsar</button>
              </span>
            </li>
          ))}
          {members.length === 0 && <li className="text-parchment-700">Todavía no se ha unido nadie. Comparte el código {campaign.code}.</li>}
        </ul>
        <KickedPlayers players={campaign.kickedMembers} onReadmit={onReadmit} />
      </div>

      <div data-tour="start-game" className="flex flex-wrap items-center gap-3">
        <button onClick={onStart} disabled={!allReady} className="btn-primary disabled:opacity-40">
          {allReady ? 'Iniciar partida' : 'Esperando a que todos estén preparados con personaje elegido'}
        </button>
        {!allReady && members.some((m: any) => m.character) && <button onClick={startAnyway} className="btn-secondary">Empezar sin esperar</button>}
        <button data-tour="prepare-game" onClick={onPrepare} className="btn-secondary">Preparar la partida</button>
        <p className="basis-full text-xs text-parchment-700">Mientras llegan, puedes dejar listos la aventura, los NPC, el lugar y los encuentros.</p>
      </div>

      <div className="panel p-4 mt-4">
        <h2 className="text-sm text-parchment-500 mb-3">Chat</h2>
        {chat}
      </div>
    </main>
  );
}

function KickedPlayers({ players = [], onReadmit }: { players?: { userId: string; user?: { displayName: string } }[]; onReadmit: (userId: string) => void }) {
  if (players.length === 0) return null;
  return (
    <div className="border-t border-stone-700 mt-3 pt-3">
      <p className="text-xs text-parchment-700 mb-1">Expulsados</p>
      <ul className="space-y-1 text-sm font-mono">
        {players.map((p) => (
          <li key={p.userId} className="flex justify-between gap-2">
            <span className="text-parchment-500 min-w-0 truncate">{p.user?.displayName ?? 'Jugador'}</span>
            <button onClick={() => onReadmit(p.userId)} className="text-arcane-400 hover:underline text-xs">Readmitir</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const INITIATIVE_ADVANTAGE = 10;

function EncounterModal({ campaign, members, enemyTemplates, skillTemplates, token, placedEnemies, duel, advantage, sceneMap, startError, starting, onClearStartError, onClose, onCampaignChanged, onStart }: any) {
  useTutorial('master-encuentro');
  const playerCharacters = members.filter((m: any) => m.character).map((m: any) => m.character);
  const sceneOf = (characterId: string) => members.find((m: any) => m.character?.id === characterId)?.scene;
  const standing = playerCharacters.filter((c: any) => c.currentHp > 0).map((c: any) => c.id);
  // Desde una aventura llega todo marcado, a falta de revisarlo
  const [selectedChars, setSelectedChars] = useState<string[]>(placedEnemies || duel ? standing : []);
  const [selectedEnemies, setSelectedEnemies] = useState<string[]>(placedEnemies ?? []);
  const [isPvp, setIsPvp] = useState(!!duel);
  const [pvp, setPvp] = useState<PvpChoice>({ ...DEFAULT_PVP, ...duel });
  const availableNpcs = (campaign.npcs ?? []).filter((n: any) => n.currentHp > 0);
  // Con uno o dos jugadores, las aventuras cuentan con quien los acompaña
  const [selectedNpcs, setSelectedNpcs] = useState<string[]>(placedEnemies && playerCharacters.length < FULL_PARTY ? availableNpcs.map((n: any) => n.id) : []);
  const [npcsOpen] = useState(selectedNpcs.length > 0); // si ya vienen marcados, a la vista
  const [modifiers, setModifiers] = useState<Record<string, number>>(() => {
    const favoured: string[] = advantage === 'party' ? standing : advantage === 'enemies' ? placedEnemies ?? [] : [];
    return Object.fromEntries(favoured.map((id) => [id, INITIATIVE_ADVANTAGE]));
  });
  const [addingEnemyId, setAddingEnemyId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [showPositioning, setShowPositioning] = useState(false);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [terrain, setTerrain] = useState<string[]>(sceneMap?.rows ?? BARE_MAP);
  const [floor, setFloor] = useState<string>(sceneMap?.floor ?? '');
  // Sin mapa de una escena, sale el de donde está el grupo en el mundo
  const position: Whereabouts | null = campaign.position ?? null;
  const [here, setHere] = useState<SceneMap | null>(null);
  const givenMap = sceneMap ?? here ?? undefined;
  const [site, setSite] = useState<{ zone: string; place: string } | null>(null); // con cuáles se ha hecho el que hay puesto
  useEffect(() => {
    if (!position || sceneMap) return;
    api.getBattlefield(campaign.id, token).then(({ rows, floor, zone, place, isKnown, event }) => {
      setHere({ name: event ? `«${event}», ${position.text}` : position.text, description: isKnown ? 'Aquí ya habéis luchado: es el mismo mapa.' : 'Si volvéis a luchar aquí, saldrá el mismo.', rows, floor: floor ?? undefined, zone, place, source: 'donde está el grupo' });
      setTerrain((now) => (now === BARE_MAP ? rows : now));
      setFloor((now) => now || (floor ?? ''));
    }).catch((err) => setError(err.message));
  }, []);
  // Dónde se pelea, para proponer a quien vive ahí: lo del mapa elegido o, si no, lo de donde está el grupo
  const fightSite = site ?? (givenMap?.zone && givenMap.place ? { zone: givenMap.zone, place: givenMap.place } : position ? { zone: position.zone, place: position.site } : undefined);
  const ground = useGround(terrain);
  // Quien estaba donde ahora hay un muro, o fuera del mapa nuevo, vuelve a colocarse solo
  useEffect(() => {
    const fits = (cell: { x: number; y: number }) => ground.has(cell) && !ground.blocks(cell);
    setPositions((prev) => Object.values(prev).every(fits) ? prev : Object.fromEntries(Object.entries(prev).filter(([, cell]) => fits(cell))));
  }, [ground]);
  const allMarked = standing.length > 0 && standing.every((id: string) => selectedChars.includes(id));

  const fighters = playerCharacters.filter((c: any) => selectedChars.includes(c.id));
  const foes = (campaign.enemies ?? []).filter((e: any) => selectedEnemies.includes(e.id));
  const difficulty = !isPvp && fighters.length > 0 && foes.length > 0 && encounterDifficulty(foes.map((e: any) => e.enemyId), fighters, enemyTemplates);

  const favoured = [...fighters, ...(isPvp ? [] : foes)].filter((x: any) => modifiers[x.id]);
  const [advantageOpen] = useState(!!advantage);

  const fighterIds = fighters.map((c: any) => c.id); // en el orden de la lista: de él salen los equipos que se ven
  const pvpProblem = isPvp ? pvpMissing(pvp, fighterIds) : null;
  const ready = isPvp ? !pvpProblem : selectedChars.length > 0 && selectedEnemies.length > 0;

  function start() {
    const madeWith = site ?? (givenMap && { zone: givenMap.zone, place: givenMap.place });
    if (isPvp) onStart(fighterIds, [], [], modifiers, positions, terrain, floor, madeWith, { ...pvp, teams: teamsFor(pvp, fighterIds) });
    else onStart(selectedChars, selectedEnemies, selectedNpcs, modifiers, positions, terrain, floor, madeWith);
  }

  // Lo que ya venía marcado de una aventura, o el mapa de donde están, no se ha puesto a mano: vuelve a salir solo
  const isGivenMap = terrain === (givenMap?.rows ?? BARE_MAP) && floor === (givenMap?.floor ?? '');
  const chosen = JSON.stringify([selectedChars, selectedEnemies, selectedNpcs, modifiers, positions, isGivenMap ? null : [terrain, floor], isPvp, pvp]);
  const [chosenAtFirst] = useState(chosen);
  const close = () => canDiscard(chosen !== chosenAtFirst) && onClose();

  function toggle(list: string[], setList: (v: string[]) => void, id: string) {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  function toggleModifier(id: string, amount: number) {
    setModifiers((prev) => {
      const next = { ...prev };
      if (next[id] === amount) delete next[id];
      else next[id] = amount;
      return next;
    });
  }

  const once = useOnce();
  const addEnemyFromCatalog = () => once(async () => {
    if (!addingEnemyId) return;
    setError(null);
    setAdded(null);
    try {
      const enemy: any = await api.addEnemy(campaign.id, { enemyId: addingEnemyId }, token);
      setAdded(enemy.displayName);
      setSelectedEnemies((prev) => [...prev, enemy.id]);
      onCampaignChanged();
    } catch (err: any) {
      setError(err.message);
    }
  });

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-3xl max-h-[90vh] overflow-y-auto p-4 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl text-gold-500 mr-auto">Nuevo encuentro</h2>
          <TutorialButton id="master-encuentro" />
          <button onClick={close} className="text-parchment-700 hover:text-parchment-300 text-xl leading-none">×</button>
        </div>

        <div data-tour="e-type" className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de combate">
          {[{ label: 'Contra enemigos', value: false }, { label: 'Entre jugadores', value: true }].map(({ label, value }) => (
            <button key={label} type="button" aria-pressed={isPvp === value} onClick={() => setIsPvp(value)} className={`px-3 py-2 rounded-sm border text-sm ${isPvp === value ? 'border-gold-500 bg-stone-800 text-gold-500' : 'border-stone-700 text-parchment-700 hover:text-parchment-500'}`}>{label}</button>
          ))}
        </div>

        <div data-tour="e-players">
          <div className="flex items-center justify-between gap-3 mb-2">
            <p className="text-parchment-300">Jugadores (vida actual)</p>
            {standing.length > 1 && (
              <button type="button" onClick={() => setSelectedChars(allMarked ? [] : standing)} className="btn-secondary px-3 py-1 text-xs">{allMarked ? 'Quitar a todos' : 'Marcar a todos'}</button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {playerCharacters.map((c: any) => (
              <label key={c.id} className={`flex items-center justify-between px-3 py-2 rounded-sm border ${c.currentHp > 0 || selectedChars.includes(c.id) ? 'cursor-pointer' : 'opacity-60'} ${selectedChars.includes(c.id) ? 'border-gold-500 bg-stone-800' : 'border-stone-700'}`}>
                <span className="flex items-center gap-2">
                  <input type="checkbox" disabled={c.currentHp <= 0 && !selectedChars.includes(c.id)} checked={selectedChars.includes(c.id)} onChange={() => toggle(selectedChars, setSelectedChars, c.id)} />
                  <span className="text-sm">{c.name} <span className="text-parchment-700">(Nv.{c.level}){sceneOf(c.id) && ` · en «${sceneOf(c.id)}»`}</span></span>
                </span>
                <span className="text-xs font-mono text-parchment-500">{c.currentHp > 0 ? `${c.currentHp} HP` : 'caído: cúralo antes'}</span>
              </label>
            ))}
            {playerCharacters.length === 0 && <p className="text-parchment-700 text-sm col-span-full">Nadie tiene personaje asignado todavía.</p>}
          </div>
        </div>

        {isPvp && <PvpSetup fighters={fighters} choice={pvp} onChange={setPvp} />}

        {!isPvp && availableNpcs.length > 0 && (
          <Fold title={`NPC que luchan junto al grupo: ${selectedNpcs.length} de ${availableNpcs.length}`} open={npcsOpen}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {availableNpcs.map((n: any) => (
                <label key={n.id} className={`flex items-center justify-between gap-3 px-3 py-2 rounded-sm border cursor-pointer ${selectedNpcs.includes(n.id) ? 'border-parchment-500 bg-stone-800' : 'border-stone-700'}`}>
                  <span className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={selectedNpcs.includes(n.id)} onChange={() => toggle(selectedNpcs, setSelectedNpcs, n.id)} />
                    <NpcIcon npc={n} className="w-5 h-5 shrink-0" />
                    {n.name}
                  </span>
                  <span className="text-xs font-mono text-parchment-500 shrink-0">{n.currentHp} HP</span>
                </label>
              ))}
            </div>
          </Fold>
        )}

        {!isPvp && <div>
          <div data-tour="e-enemies" className="mb-3">
            <EncounterEnemies campaignId={campaign.id} enemies={campaign.enemies ?? []} enemyTemplates={enemyTemplates} selected={selectedEnemies} onSelect={setSelectedEnemies} token={token} onChanged={onCampaignChanged} />
          </div>
          <div data-tour="e-proposal" className="mb-3">
            <EncounterProposal campaignId={campaign.id} characters={fighters} enemyTemplates={enemyTemplates} site={fightSite} token={token} onPlaced={(ids) => { setSelectedEnemies((prev) => [...prev, ...ids]); onCampaignChanged(); }} />
          </div>
          <div data-tour="e-catalog">
            <Fold title="Catálogo de enemigos" count={enemyTemplates.length}>
              <EnemyCatalog enemyTemplates={enemyTemplates} skillTemplates={skillTemplates} selectedId={addingEnemyId} onSelect={setAddingEnemyId} />
              <button onClick={addEnemyFromCatalog} disabled={!addingEnemyId} className="btn-secondary text-sm disabled:opacity-40">Añadir a la campaña</button>
            </Fold>
          </div>
          {added && <p role="status" className="text-sm text-arcane-400 mt-2">Añadido y marcado: {added}.</p>}
          <div className="mt-2 empty:hidden"><ErrorNotice message={error} onClose={() => setError(null)} /></div>
        </div>}

        {(fighters.length > 0 || (!isPvp && foes.length > 0)) && (
          <Fold title="Ventaja de iniciativa (opcional)" count={favoured.length || undefined} open={advantageOpen}>
            <p className="text-xs text-parchment-700 mb-2">Marca a quien tenga +{INITIATIVE_ADVANTAGE} para actuar antes: una emboscada, un aviso a tiempo…</p>
            <div className="flex flex-wrap gap-2">
              {[...fighters.map((c: any) => ({ id: c.id, name: c.name, on: 'border-gold-500 text-gold-500' })), ...(isPvp ? [] : foes).map((e: any) => ({ id: e.id, name: e.displayName, on: 'border-ember-500 text-ember-400' }))].map(({ id, name, on }) => (
                <button key={id} type="button" aria-pressed={!!modifiers[id]} onClick={() => toggleModifier(id, INITIATIVE_ADVANTAGE)} className={`text-xs px-2 py-1 rounded-sm border ${modifiers[id] ? `bg-stone-800 ${on}` : 'border-stone-700 text-parchment-700'}`}>
                  {name}{modifiers[id] ? ' ✓' : ''}
                </button>
              ))}
            </div>
          </Fold>
        )}

        <div data-tour="e-positions" className="border-t border-stone-700 pt-4 mt-4">
          <button
            type="button"
            onClick={() => setShowPositioning(!showPositioning)}
            disabled={!ready}
            className="text-sm text-parchment-700 hover:text-parchment-500 disabled:opacity-40 mb-3"
          >
            {showPositioning ? '▼' : '▶'} Mapa y posiciones (opcional)
          </button>
          {givenMap && !showPositioning && isGivenMap && <p className="text-xs text-parchment-500">Ya está puesto el {sceneMap ? 'de la escena' : 'de donde está el grupo'}: {givenMap.name}. {here && `${here.description} `}Ábrelo para verlo o cambiarlo.</p>}

          {showPositioning && ready && (
            <TacticalGrid
              characters={fighters}
              npcs={isPvp ? [] : availableNpcs.filter((n: any) => selectedNpcs.includes(n.id))}
              enemies={isPvp ? [] : foes}
              positions={positions}
              onPositionChange={setPositions}
              terrain={terrain}
              onTerrainChange={setTerrain}
              floor={floor}
              onFloorChange={setFloor}
              sceneMap={givenMap}
              campaignId={here ? campaign.id : undefined}
              onSite={setSite}
              token={token}
            />
          )}
        </div>

        {/* Siempre a la vista: la lista de arriba puede ser muy larga */}
        <div className="sticky -bottom-4 sm:-bottom-8 -mx-4 sm:-mx-8 -mb-4 sm:-mb-8 px-4 sm:px-8 py-3 bg-stone-900 border-t border-stone-700 space-y-2">
          {difficulty && (
            <p className="text-sm text-parchment-500">
              Dificultad estimada: <span className={difficulty.color}>{difficulty.label}</span>
              <span className="block text-xs text-parchment-700">{partyHealth(fighters) > 0.95 ? 'Cuenta con el grupo descansado' : `Cuenta con la vida que les queda (${Math.round(partyHealth(fighters) * 100)} %)`} y sin ayuda de NPC.</span>
            </p>
          )}
          {pvpProblem && <p className="text-sm text-parchment-500">{pvpProblem}</p>}
          <ErrorNotice message={startError} onClose={onClearStartError} />
          <div data-tour="e-start" className="flex gap-2 justify-end">
            <button onClick={close} className="btn-secondary">Cancelar</button>
            <button
              onClick={start}
              disabled={!ready || starting}
              className="btn-primary disabled:opacity-40"
            >
              {starting ? 'Preparando…' : 'Iniciar combate'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function GoldXpAdjuster({ characterId, token, onChanged }: any) {
  const gold = useQuantity(1_000_000, 10);
  const xp = useQuantity(MAX_XP_AWARD, 10);
  const [error, setError] = useState<string | null>(null);

  async function adjustGold(sign: 1 | -1) {
    setError(null);
    try {
      await api.adjustGold(characterId, sign * gold.quantity, token);
      onChanged();
    } catch (err: any) {
      setError(err.message || 'Error al ajustar oro');
    }
  }
  async function adjustXp(sign: 1 | -1) {
    setError(null);
    try {
      await api.adjustXp(characterId, sign * xp.quantity, token);
      onChanged();
    } catch (err: any) {
      setError(err.message || 'Error al ajustar XP');
    }
  }

  return (
    <div className="space-y-2">
      {error && <p className="text-ember-400 text-xs">{error}</p>}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-sm text-parchment-500 mb-2">Oro</p>
          <div className="flex items-center gap-1">
            {gold.input('Cantidad de oro', 'w-20')}
            <button disabled={!!gold.error} onClick={() => adjustGold(-1)} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-xs">−</button>
            <button disabled={!!gold.error} onClick={() => adjustGold(1)} className="px-2 py-1 rounded-sm border border-gold-500 text-gold-500 hover:bg-gold-500/20 text-xs">+</button>
          </div>
        </div>
        <div>
          <p className="text-sm text-parchment-500 mb-2">Experiencia</p>
          <div className="flex items-center gap-1">
            {xp.input('Cantidad de experiencia', 'w-20')}
            <button disabled={!!xp.error} onClick={() => adjustXp(-1)} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-xs">−</button>
            <button disabled={!!xp.error} onClick={() => adjustXp(1)} className="px-2 py-1 rounded-sm border border-arcane-500 text-arcane-400 hover:bg-arcane-600/20 text-xs">+</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function PlayerDetailModal({ campaignId, marks, finished, inCombat, member, token, itemTemplates, raceTemplates, classTemplates, backgrounds, onClose, onAdjustHp, onItemGranted, onKick }: any) {
  useTutorial('master-jugador', inCombat);
  const hpChange = useQuantity(1_000_000, 10);
  const mpChange = useQuantity(1_000_000, 10);
  const [itemId, setItemId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const once = useOnce();

  if (!member?.character) return null;
  const c = member.character;
  const hp = c.currentHp;
  const resourceName = classTemplates.find((k: any) => k.id === c.classId)?.resourceName ?? 'Recurso';

  async function adjustMp(sign: 1 | -1) {
    setError(null);
    try {
      await api.adjustMp(c.id, sign * mpChange.quantity, token);
      onItemGranted();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function takeAway(item: any, name: string) {
    if (!confirm(`¿Quitarle a ${c.name} ${name}${item.quantity > 1 ? ' (una unidad)' : ''}?`)) return;
    setError(null);
    try {
      await api.discardItem(c.id, item.id, 1, token);
      onItemGranted();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const grant = () => once(async () => {
    if (!itemId) return;
    setError(null);
    try {
      await api.grantItem(c.id, { itemId }, token);
      setItemId('');
      onItemGranted();
    } catch (err: any) {
      setError(err.message || 'Error al dar objeto');
    }
  });

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-lg max-h-[90vh] overflow-y-auto p-4 sm:p-8 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <CharacterPortrait character={c} className="w-14 h-14" />
            <div className="min-w-0">
              <h2 className="text-2xl text-gold-500 break-words">{c.name}</h2>
              <CharacterTitle character={c} />
              <p className="text-xs font-mono text-parchment-700">{member.user?.displayName} · {localizeName(raceTemplates, c.raceId)} · {localizeName(classTemplates, c.classId)}{c.backgroundId && ` · ${localizeName(backgrounds, c.backgroundId)}`}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <TutorialButton id="master-jugador" />
            <button onClick={onClose} className="text-parchment-700 hover:text-parchment-300 text-xl leading-none">×</button>
          </div>
        </div>

        <CharacterBio character={c} />
        <Fold title="Pericias: qué se le da bien y mal"><ProficiencySheet character={c} /></Fold>

        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 font-mono text-center text-sm">
          <div className="bg-stone-800 rounded-sm py-2"><p className="text-parchment-700 text-xs">Nivel</p><p>{c.level}</p></div>
          <div className="bg-stone-800 rounded-sm py-2"><p className="text-parchment-700 text-xs">XP</p><p>{c.experience}</p></div>
          <div className="bg-stone-800 rounded-sm py-2"><p className="text-parchment-700 text-xs">Oro</p><p>{c.gold}</p></div>
          <div className="bg-stone-800 rounded-sm py-2"><p className="text-parchment-700 text-xs">Vida</p><p className={hp <= 0 ? 'text-ember-500' : ''}>{hp}</p></div>
          <div className="bg-stone-800 rounded-sm py-2"><p className="text-parchment-700 text-xs">{resourceName}</p><p>{c.currentMp}</p></div>
        </div>

        {c.level > 1 && (
          <details>
            <summary className="cursor-pointer text-sm text-parchment-500 mb-2">Qué eligió en cada nivel</summary>
            <PointHistory characterId={c.id} token={token} version={`${c.level}-${c.unspentStatPoints}-${c.skillPoints}`} />
          </details>
        )}

        {finished && <p className="text-sm text-gold-500">La campaña ha terminado: reábrela para cambiar su ficha.</p>}
        <fieldset disabled={finished} className="space-y-5 min-w-0">
          <div data-tour="p-vitals" className="space-y-5">
            <div>
              <p className="text-sm text-parchment-500 mb-2">Daño / curación narrativa (sin necesidad de combate)</p>
              <div className="flex items-center gap-2">
                {hpChange.input('Cantidad de vida', 'w-20')}
                <button disabled={!!hpChange.error} onClick={() => onAdjustHp(c.id, -hpChange.quantity)} className="px-3 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-sm">Dañar</button>
                <button disabled={!!hpChange.error} onClick={() => onAdjustHp(c.id, hpChange.quantity)} className="px-3 py-1 rounded-sm border border-arcane-500 text-arcane-400 hover:bg-arcane-600/20 text-sm">Curar</button>
              </div>
            </div>

            <div>
              <p className="text-sm text-parchment-500 mb-2">{resourceName} (por ejemplo, tras un descanso)</p>
              <div className="flex items-center gap-2">
                {mpChange.input(`Cantidad de ${resourceName}`, 'w-20')}
                <button disabled={!!mpChange.error} onClick={() => adjustMp(-1)} className="px-3 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-sm">Quitar</button>
                <button disabled={!!mpChange.error} onClick={() => adjustMp(1)} className="px-3 py-1 rounded-sm border border-arcane-500 text-arcane-400 hover:bg-arcane-600/20 text-sm">Devolver</button>
              </div>
            </div>
          </div>

          <CharacterMarks campaignId={campaignId} character={c} marks={marks.filter((m: any) => m.characterId === c.id)} token={token} onChanged={onItemGranted} />

          <div data-tour="p-rewards">
            <GoldXpAdjuster characterId={c.id} token={token} onChanged={onItemGranted} />
          </div>

          <div data-tour="p-inventory">
            <Fold title="Inventario" count={c.inventory?.length ?? 0} className="mb-2">
              <ul className="text-sm font-mono space-y-1">
                {c.inventory?.length ? c.inventory.map((it: any) => {
                  const def = it.itemId ? itemTemplates.find((t: any) => t.id === it.itemId) : it.definition;
                  return (
                    <li key={it.id} className="text-parchment-300 flex items-center gap-1">
                      <span>{def?.name ?? it.itemId}{it.quantity > 1 ? ` ×${it.quantity}` : ''}</span>
                      {it.equippedSlot && <span className="text-[10px] text-arcane-400 border border-arcane-500 rounded-sm px-1">{slotName(it.equippedSlot)}</span>}
                      <button onClick={() => takeAway(it, def?.name ?? it.itemId)} aria-label={`Quitar ${def?.name ?? it.itemId}`} className="ml-auto text-xs text-ember-400 hover:underline">Quitar</button>
                    </li>
                  );
                }) : <li className="text-parchment-700">Sin objetos todavía.</li>}
              </ul>
            </Fold>
            <Fold title="Darle un objeto del catálogo">
              <ItemCatalog itemTemplates={itemTemplates} selectedId={itemId} onSelect={setItemId} />
              <button onClick={grant} disabled={!itemId} className="btn-secondary text-sm disabled:opacity-40">Dar objeto</button>
            </Fold>
            <Fold title="Darle un objeto inventado">
              <InventedItem character={c} itemTemplates={itemTemplates} token={token} onChanged={onItemGranted} />
            </Fold>
          </div>
          <CharacterSwitch campaignId={campaignId} member={member} classTemplates={classTemplates} token={token} onChanged={onItemGranted} />
        </fieldset>
        <ErrorNotice message={error} onClose={() => setError(null)} />
        <button onClick={() => onKick(member.userId)} className="px-3 py-2 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-sm">Expulsar de la campaña</button>
      </div>
    </div>
  );
}

/** Cambiar el personaje con el que juega: él no puede hacerlo una vez dentro */
function CharacterSwitch({ campaignId, member, classTemplates, token, onChanged }: { campaignId: string; member: any; classTemplates: any[]; token: string; onChanged: () => void }) {
  const [options, setOptions] = useState<{ id: string; name: string; level: number; classId: string }[] | null>(null);
  const [characterId, setCharacterId] = useState('');
  const { run, busy, notice } = useAction(onChanged);
  const current = member.character.id;

  useEffect(() => {
    setCharacterId('');
    api.getMemberCharacters(campaignId, member.userId, token)
      .then((list) => setOptions(list.filter((c) => c.id !== current)))
      .catch((error) => console.error('No se pudieron cargar sus personajes:', error));
  }, [campaignId, member.userId, current, token]);

  if (!options) return null;
  const change = () => run(async () => {
    await api.reassignCharacter(campaignId, member.userId, characterId, token);
    return { message: `Ahora juega con ${options.find((c) => c.id === characterId)?.name}.` };
  });
  return (
    <div>
      <p className="text-sm text-parchment-500 mb-2">Cambiar de personaje</p>
      {notice}
      {options.length === 0 ? <p className="text-xs text-parchment-700">No tiene más personajes.</p> : (
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <select aria-label="Otro personaje" value={characterId} onChange={(e) => setCharacterId(e.target.value)} className="flex-1 min-w-[10rem] bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm">
            <option value="">Elige otro de los suyos…</option>
            {options.map((c) => <option key={c.id} value={c.id}>{c.name} (Nv.{c.level}, {localizeName(classTemplates, c.classId)})</option>)}
          </select>
          <button onClick={change} disabled={busy || !characterId} className="btn-secondary text-sm disabled:opacity-40">Cambiar</button>
        </div>
      )}
    </div>
  );
}

function QuestsPanel({ campaign, itemTemplates, token, onChanged }: any) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [xpReward, setXpReward] = useState('');
  const [goldReward, setGoldReward] = useState('');
  const [itemRewards, setItemRewards] = useState<ItemReward[]>([]);
  const hasReward = parseInt(xpReward, 10) > 0 || parseInt(goldReward, 10) > 0 || itemRewards.length > 0;
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const quests = campaign.quests ?? [];
  const playerCharacters = campaign.members?.filter((m: any) => m.character).map((m: any) => m.character) ?? [];

  const once = useOnce();
  const create = () => once(async () => {
    if (!title.trim()) return setError('Escribe un título para la misión.');
    const data: any = { title, description };
    if (hasReward) {
      data.xpReward = parseInt(xpReward, 10) || 0;
      data.goldReward = parseInt(goldReward, 10) || 0;
      data.itemRewards = itemRewards;
      data.selectedPlayers = selectedPlayers;
    }
    await run(async () => {
      await api.createQuest(campaign.id, data, token);
      setTitle('');
      setDescription('');
      setXpReward('');
      setGoldReward('');
      setItemRewards([]);
      setSelectedPlayers([]);
      setShowAdvanced(false);
    });
  });
  async function run(action: () => Promise<any>) {
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err: any) {
      setError(err.message || 'No se pudo actualizar la misión.');
    }
  }
  const [rewardNotice, setRewardNotice] = useState<string | null>(null);
  const toggle = (quest: any) => run(async () => {
    setRewardNotice(null);
    const { reward }: any = await api.setQuestCompleted(campaign.id, quest.id, !quest.completed, token);
    if (reward) setRewardNotice(describeReward(reward));
  });
  const remove = (quest: any) => confirm(`¿Eliminar la misión «${quest.title}»? No se puede recuperar.`) && run(() => api.removeQuest(campaign.id, quest.id, token));

  function togglePlayer(characterId: string) {
    setSelectedPlayers(prev =>
      prev.includes(characterId) ? prev.filter(id => id !== characterId) : [...prev, characterId]
    );
  }

  const pending = quests.filter((q: any) => !q.completed);
  const done = quests.filter((q: any) => q.completed);
  const list = (some: any[]) => (
    <ul className="space-y-2 text-sm">
      {some.map((q: any) => (
        <li key={q.id} className="flex items-center flex-wrap justify-between gap-2 border border-stone-700 rounded-sm p-2">
          <div className="flex-1 min-w-[10rem]">
            <p className={q.completed ? 'line-through text-parchment-700' : 'text-parchment-100'}>{q.title}</p>
            {q.description && <p className="text-xs text-parchment-700">{q.description}</p>}
            {questReward(q, itemTemplates) && <p className="text-xs text-arcane-400 mt-1">🎯 {questReward(q, itemTemplates)} {q.rewardGranted ? 'ya entregada' : 'al completar'}{q.selectedPlayers?.length > 0 ? ` (${q.selectedPlayers.length} ${q.selectedPlayers.length === 1 ? 'jugador' : 'jugadores'})` : ' (todos)'}{!q.rewardGranted && '. Solo para quien esté conectado o se haya ido hace menos de un minuto.'}</p>}
          </div>
          <div className="flex gap-2 text-xs shrink-0">
            <button onClick={() => toggle(q)} className="btn-secondary px-2 py-1">{q.completed ? 'Reabrir' : 'Completar'}</button>
            <button onClick={() => remove(q)} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Eliminar</button>
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-ember-400 text-sm">{error}</p>}
      {rewardNotice && <button role="status" onClick={() => setRewardNotice(null)} className="block w-full text-left text-sm text-arcane-400 bg-arcane-500/10 border border-arcane-500 rounded-sm px-3 py-2">{rewardNotice} (toca para cerrar)</button>}

      {quests.length === 0 && <p className="text-sm text-parchment-700">Todavía no hay misiones.</p>}
      {pending.length > 0 && list(pending)}
      {done.length > 0 && <Fold title="Completadas" count={done.length}>{list(done)}</Fold>}
      <details>
        <summary className="cursor-pointer text-sm text-parchment-300 mb-2">Añadir una misión</summary>
      <div className="space-y-2">
        <div className="flex gap-2 flex-wrap">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título de la misión" className="flex-1 min-w-[160px] bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm" />
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descripción (opcional)" className="flex-1 min-w-[200px] bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm" />
        </div>

        <button type="button" onClick={() => setShowAdvanced(!showAdvanced)} className="text-xs text-parchment-700 hover:text-parchment-500">
          {showAdvanced ? '▼' : '▶'} Recompensa (opcional)
        </button>

        {showAdvanced && (
          <div className="border border-stone-700 rounded-sm p-3 space-y-2">
            <div className="flex items-center gap-2">
              <label className="text-xs text-parchment-500">Experiencia al completar:</label>
              <input type="number" min={0} max={MAX_XP_AWARD} value={xpReward} onChange={(e) => setXpReward(e.target.value)} placeholder="0" className="w-24 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm" />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="quest-gold" className="text-xs text-parchment-500">Oro al completar:</label>
              <input id="quest-gold" type="number" min={0} value={goldReward} onChange={(e) => setGoldReward(e.target.value)} placeholder="0" className="w-24 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm" />
            </div>
            <ItemRewards rewards={itemRewards} onChange={setItemRewards} itemTemplates={itemTemplates} />
            <p className="text-xs text-parchment-700">Cada uno recibe la recompensa entera. Solo la recibe quien esté conectado al completarla, o se haya ido hace menos de un minuto.</p>
            {hasReward && (
              <div>
                <p className="text-xs text-parchment-500 mb-1">Jugadores que recibirán la recompensa (vacío = todos):</p>
                <div className="flex flex-wrap gap-2">
                  {playerCharacters.map((c: any) => (
                    <label key={c.id} className={`text-xs px-2 py-1 rounded-sm border cursor-pointer ${selectedPlayers.includes(c.id) ? 'border-arcane-500 bg-stone-800 text-arcane-400' : 'border-stone-700 text-parchment-700'}`}>
                      <input type="checkbox" checked={selectedPlayers.includes(c.id)} onChange={() => togglePlayer(c.id)} className="mr-1" />
                      {c.name}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <button onClick={create} className="btn-primary text-sm block">Añadir misión</button>
      </div>
      </details>
    </div>
  );
}

/** Quién se ha llevado la experiencia de una misión y quién no, por no estar */
function describeReward({ text, rewarded, absent }: { text: string; rewarded: string[]; absent: string[] }): string {
  const names = new Intl.ListFormat('es', { type: 'conjunction' });
  if (rewarded.length === 0 && absent.length === 0) return `La recompensa (${text}) era para alguien que ya no está en la campaña y no la ha recibido nadie. Si quieres que no se pierda, dásela a otro desde su ficha o con «Dar a todo el grupo».`;
  if (rewarded.length === 0) return `Nadie ha recibido la recompensa (${text}): ninguno está conectado. Reabre la misión y complétala cuando vuelvan.`;
  const missed = absent.length > 0 ? ` ${names.format(absent)} no ${absent.length > 1 ? 'la reciben' : 'la recibe'} por estar sin conexión.` : '';
  return `${text} para ${names.format(rewarded)}${rewarded.length > 1 ? ' (cada uno)' : ''}.${missed}`;
}

function CombatControl({ combatState, combatLog, replay, onSkipReplay, changes, acting, presence, reinforcements, statusTemplates, maxHpOf, onEnemyLeaves, onRetreat, onSetCountdown, onClearCountdown, onRelocate, onSetTerrain, onAddObjective, onRemoveObjective, onAdjustHp, onSetStatus, onEndTurn, onFinish, onNpcAttack, onNpcGuard, onNpcMove }: any) {
  const [showMap, setShowMap] = useState(() => window.matchMedia('(min-width: 1024px)').matches); // en el móvil taparía a los participantes
  const currentParticipant = combatState.participants[combatState.turnIndex];
  const standing = combatState.participants.filter(isStanding);
  const fallen = combatState.participants.filter((p: CombatParticipant) => !isStanding(p));
  const row = (p: CombatParticipant) => (
    <ParticipantHpRow
      key={p.id}
      participant={p}
      maxHp={maxHpOf(p)}
      isCurrent={p.id === currentParticipant?.id}
      guardian={guardianOf(p, combatState.participants)}
      showTeam={combatState.pvp?.mode === 'teams'}
      offline={isOffline(p, presence)}
      statusTemplates={statusTemplates}
      onAdjustHp={onAdjustHp}
      onSetStatus={onSetStatus}
      onLeave={onEnemyLeaves}
      onRetreat={!combatState.pvp && onRetreat}
    />
  );
  const npcTurn = !replay && currentParticipant?.npc?.controlledByMaster && currentParticipant.npc.currentHp > 0 ? currentParticipant : null;

  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <p className="text-parchment-500">Ronda {combatState.round} · Turno de {participantName(currentParticipant)}<NextTurn combatState={combatState} /></p>
        <button
          data-tour="c-map"
          onClick={() => setShowMap(!showMap)}
          className="text-xs px-2 py-1 rounded-sm border border-stone-600 hover:border-gold-500 text-parchment-500 hover:text-gold-500"
        >
          {showMap ? '▼ Ocultar' : '▶ Ver'} Mapa
        </button>
      </div>

      <TurnOrder combatState={combatState} />
      <CombatCountdown combatState={combatState} onClear={onClearCountdown} />
      {combatState.pvp && <p className="text-gold-500">Entre jugadores: {describePvp(combatState.pvp)}.</p>}
      <CombatNow entries={combatLog} participants={combatState.participants} current={currentParticipant} replay={replay} onSkip={onSkipReplay} />
      {!replay && <OfflineTurnNotice current={currentParticipant} participants={combatState.participants} presence={presence} />}

      {npcTurn && (
        <fieldset disabled={acting} className="min-w-0">
          <NpcTurnControls
            combatState={combatState}
            participant={npcTurn}
            onAttack={(targetId) => onNpcAttack(npcTurn.id, targetId)}
            onGuard={(allyId) => onNpcGuard(npcTurn.id, allyId)}
            onEndTurn={onEndTurn}
          />
        </fieldset>
      )}

      <div className={!showMap ? '' : (combatState.terrain?.[0].length ?? 0) > 10 ? 'space-y-3 [&>*]:min-w-0' : 'space-y-3 xl:space-y-0 xl:grid xl:grid-cols-2 xl:gap-4 [&>*]:min-w-0'}>
        {showMap && (
          <div className="border border-stone-700 rounded-sm p-3 bg-stone-900">
            <MapTab combatState={combatState} changes={changes} onRelocate={onRelocate} onSetTerrain={onSetTerrain} acting={acting} mover={npcTurn} onCellClick={npcTurn?.movementLeft > 0 && !acting ? (x, y) => onNpcMove(npcTurn.id, x, y) : undefined} />
          </div>
        )}
  
        <ul data-tour="c-participants" className="space-y-3 max-h-96 xl:max-h-[34rem] overflow-y-auto">
          {standing.map(row)}
          {fallen.length > 0 && <li className="pt-2 border-t border-stone-700 text-xs text-parchment-500">Fuera de combate ({fallen.length})</li>}
          {fallen.map(row)}
        </ul>
      </div>
      <CombatObjectives objectives={combatState.objectives} onRemove={onRemoveObjective} />
      <CombatFeed entries={combatLog} participants={combatState.participants} />
      <ObjectiveForm onAdd={onAddObjective} rows={combatState.terrain ?? BARE_MAP} />
      <CountdownForm onSet={onSetCountdown} replaces={!!combatState.countdown} />
      {reinforcements}
      <div data-tour="c-controls" className="flex flex-wrap gap-2">
        <button onClick={onEndTurn} disabled={acting} className="btn-secondary text-sm disabled:opacity-40">Forzar avance de turno</button>
        <button onClick={onFinish} className="px-3 py-2 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-sm">Finalizar combate</button>
      </div>
    </div>
  );
}

const LEAVE = 'px-2 py-0.5 rounded-sm border border-stone-600 text-parchment-500 hover:border-gold-500 hover:text-gold-500 text-xs';

function ParticipantHpRow({ participant: p, maxHp = 0, isCurrent, onLeave, onRetreat, guardian, showTeam, offline, statusTemplates, onAdjustHp, onSetStatus }: any) {
  const [editing, setEditing] = useState(false);
  const { quantity: n, error, input } = useQuantity(1_000_000, 10);
  const hp = participantEntity(p)?.currentHp ?? 0;

  return (
    <li className="flex flex-wrap items-center justify-between font-mono gap-x-2 gap-y-1">
      {/* El nombre, en su propia línea: junto a los botones no cabe ni en el ordenador */}
      <span className="flex-1 min-w-0 break-words"><ParticipantIcon participant={p} className={`inline w-5 h-5 mr-2 align-text-bottom ${hp > 0 ? sideColor(p) : 'text-parchment-700 grayscale opacity-50'}`} /><span className={isCurrent ? 'text-gold-500' : hp > 0 ? '' : 'text-parchment-700'}>{participantName(p)}</span>{showTeam && p.team && <span className={`text-xs ${teamStyle(p.team).text}`}> · equipo {p.team}</span>}{offline && <span className="text-xs text-parchment-700"> (sin conexión)</span>}</span>
      <span className={`shrink-0 ${hp > 0 ? 'text-parchment-300' : 'text-parchment-700'}`}>{wayOutText(p) ?? `${hp}/${Math.max(maxHp, hp)} HP`}</span>
      {!p.leftAs && <span className="basis-full flex flex-wrap items-center justify-end gap-1">
        {input(`Vida para ${participantName(p)}`)}
        <button disabled={!!error} onClick={() => onAdjustHp(p.id, -n)} className="px-2 py-0.5 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-xs">Dañar</button>
        <button disabled={!!error} onClick={() => onAdjustHp(p.id, n)} className="px-2 py-0.5 rounded-sm border border-arcane-500 text-arcane-400 hover:bg-arcane-600/20 text-xs">Curar</button>
        {hp > 0 && <button onClick={() => setEditing(!editing)} aria-expanded={editing} aria-label={`Estados de ${participantName(p)}`} className="px-2 py-0.5 rounded-sm border border-stone-600 text-parchment-500 hover:border-gold-500 hover:text-gold-500 text-xs">Estados</button>}
        {hp > 0 && !isPartySide(p) && (
          <>
            <button onClick={() => onLeave(p, 'surrendered')} className={LEAVE}>Se rinde</button>
            <button onClick={() => onLeave(p, 'fled')} className={LEAVE}>Huye</button>
          </>
        )}
        {onRetreat && !p.enemy && <button onClick={() => onRetreat(p)} className={LEAVE} aria-label={`Sacar a ${participantName(p)} del combate`}>Se retira</button>}
      </span>}
      {editing && hp > 0
        ? <StatusEditor participant={p} name={participantName(p)} statusTemplates={statusTemplates} onSetStatus={onSetStatus} />
        : p.statuses?.length > 0 && <div className="basis-full -mt-1"><StatusList statuses={p.statuses} /></div>}
      {guardian && <span className="basis-full -mt-1 text-xs text-arcane-400">Lo protege {participantName(guardian)}</span>}
      {deathSaveText(p) && <span className="basis-full -mt-1 text-xs text-ember-400">{deathSaveText(p)}</span>}
    </li>
  );
}

interface DicePanelProps {
  onRoll: (command: string, visibility: DiceRollResult['visibility'], targetUserId?: string) => void;
  rolls: DiceRollResult[];
  players: { userId: string; name: string }[];
}

function DicePanel({ onRoll, rolls, players }: DicePanelProps) {
  const [visibility, setVisibility] = useState<'all' | 'master_only' | 'player_only'>('all');
  const [targetUserId, setTargetUserId] = useState('');
  const target = visibility === 'player_only' ? players.find((p) => p.userId === targetUserId) : undefined;
  const needsTarget = visibility === 'player_only' && !target;
  const { scroll } = useScrollToLatest<HTMLDivElement>(`${rolls.length} ${rolls[rolls.length - 1]?.createdAt}`);
  const dice = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];
  const [count, setCount] = useState('1');
  const [modifier, setModifier] = useState('0');
  const amount = Math.min(20, Math.max(1, parseInt(count, 10) || 1));
  const extra = Math.min(999, Math.max(-999, parseInt(modifier, 10) || 0));
  const roll = (die: string) => onRoll(`/${amount}${die}${extra > 0 ? `+${extra}` : extra || ''}`, visibility, target?.userId);
  return (
    <div className="flex flex-col grow min-h-0 gap-3 text-sm">
      <div className="flex gap-2 flex-wrap">
        {dice.map((cmd) => (
          <button key={cmd} disabled={needsTarget} onClick={() => roll(cmd)} className="btn-secondary font-mono text-xs disabled:opacity-40">{cmd}</button>
        ))}
      </div>
      <div className="flex gap-3 flex-wrap text-xs text-parchment-500">
        <label className="flex items-center gap-2">Dados <input type="number" min={1} max={20} value={count} onChange={(e) => setCount(e.target.value)} className="w-14 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-center" /></label>
        <label className="flex items-center gap-2">Suma <input type="number" min={-999} max={999} value={modifier} onChange={(e) => setModifier(e.target.value)} className="w-16 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-center" /></label>
      </div>
      <div className="flex gap-2 flex-wrap">
        <select aria-label="Quién ve la tirada" value={visibility} onChange={(e) => setVisibility(e.target.value as any)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-xs">
          <option value="all">Visible para todos</option>
          <option value="master_only">Solo Máster</option>
          <option value="player_only">Solo un jugador</option>
        </select>
        {visibility === 'player_only' && (
          <select aria-label="Jugador que ve la tirada" value={target?.userId ?? ''} onChange={(e) => setTargetUserId(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-xs">
            <option value="">¿Qué jugador?</option>
            {players.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}
          </select>
        )}
      </div>
      {/* Junto a un combate la fila crece: la lista ocupa todo ese alto, sin estirarla ella */}
      <div {...scroll} className="max-h-40 lg:max-h-24 overflow-y-auto">
        <ul aria-label="Tiradas" className="space-y-1 font-mono text-xs text-parchment-500">
          {rolls.map((r, i) => <li key={r.id ?? `${r.createdAt}-${i}`} className="break-words">{r.expression} → {r.result} <span className="text-parchment-700">{rollAuthor(r)}</span></li>)}
        </ul>
      </div>
    </div>
  );
}

function NarrativeModal({ campaignId, scene, itemTemplates, onClose, onRaise, onTyping }: any) {
  useTutorial('master-narrativa');
  const [text, setText] = useState('');
  const [audience, setAudience] = useState<Audience>('all');
  const [isDecision, setIsDecision] = useState(false);
  const [optionLabels, setOptionLabels] = useState<string[]>(['', '']);
  const [error, setError] = useState<string | null>(null);
  const [optionItems, setOptionItems] = useState<Record<number, { mode: 'none' | 'catalog' | 'custom'; itemId?: string; definition?: any }>>({});

  useEffect(() => () => onTyping(false), [onTyping]); // lanzado o descartado
  const typing = (written: string) => onTyping(!!written.trim(), scene ? { audience } : undefined);

  const close = () => canDiscard(!!text.trim() || optionLabels.some((label) => label.trim())) && onClose();

  function updateOptionLabel(i: number, value: string) {
    typing(value || text);
    setOptionLabels((prev) => prev.map((o, idx) => (idx === i ? value : o)));
  }

  function updateOptionItem(i: number, patch: any) {
    setOptionItems((prev) => ({ ...prev, [i]: { ...(prev[i] ?? { mode: 'none' }), ...patch } }));
  }

  function submit() {
    if (!text.trim()) return setError('Escribe qué ocurre antes de lanzar el evento.');
    let options: any[] | undefined;
    if (isDecision) {
      options = optionLabels
        .map((label, i) => {
          if (!label.trim()) return null;
          const item = optionItems[i];
          const base: any = { label };
          if (item?.mode === 'catalog' && item.itemId) base.itemId = item.itemId;
          if ((item as any)?.goldReward) base.goldReward = (item as any).goldReward;
          if ((item as any)?.xpReward) base.xpReward = (item as any).xpReward;
          return base;
        })
        .filter(Boolean);
      const labels = options.map((o) => o.label.trim().toLowerCase());
      if (new Set(labels).size !== labels.length) return setError('Hay dos opciones iguales: cámbiale el texto a una.');
      if (labels.length < 2) return setError('Una decisión necesita al menos dos opciones.');
    }
    onRaise({ campaignId, type: isDecision ? 'DECISION' : 'NARRATION', text, options, audience: scene ? audience : undefined });
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-8 space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl text-gold-500 mr-auto">Nuevo evento narrativo</h2>
          <TutorialButton id="master-narrativa" />
          <button onClick={close} className="text-parchment-700 hover:text-parchment-300 text-xl leading-none">×</button>
        </div>

        <textarea data-tour="n-text" value={text} onChange={(e) => { setText(e.target.value); typing(e.target.value); }} placeholder="Oís un ruido detrás de la puerta…" className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 h-24 text-sm" />

        {scene && <AudienceSelect scene={scene} value={audience} onChange={setAudience} className="block" />}

        <label data-tour="n-decision" className="flex items-center gap-2 text-sm text-parchment-500">
          <input type="checkbox" checked={isDecision} onChange={(e) => setIsDecision(e.target.checked)} />
          Es una decisión con opciones
        </label>

        {isDecision && (
          <div className="space-y-3">
            {optionLabels.map((label, i) => (
              <div key={i} className="border border-stone-700 rounded-sm p-3 space-y-2">
                <input value={label} onChange={(e) => updateOptionLabel(i, e.target.value)} placeholder={`Opción ${i + 1}, ej. "Abrir"`} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm" />
                <div className="flex gap-2 text-xs">
                  {(['none', 'catalog'] as const).map((mode) => (
                    <button key={mode} onClick={() => updateOptionItem(i, { mode })} className={`px-2 py-1 rounded-sm border ${optionItems[i]?.mode === mode || (!optionItems[i] && mode === 'none') ? 'border-gold-500 text-gold-500' : 'border-stone-700 text-parchment-700'}`}>
                      {mode === 'none' ? 'Sin recompensa' : 'Objeto del catálogo'}
                    </button>
                  ))}
                </div>
                {optionItems[i]?.mode === 'catalog' && (
                  <select value={optionItems[i]?.itemId ?? ''} onChange={(e) => updateOptionItem(i, { itemId: e.target.value })} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-xs">
                    <option value="">Elige un objeto…</option>
                    {itemTemplates.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-[10px] text-parchment-700 mb-1">Oro (opcional)</p>
                    <input type="number" min={0} value={(optionItems[i] as any)?.goldReward ?? ''} onChange={(e) => updateOptionItem(i, { goldReward: parseInt(e.target.value, 10) || 0 } as any)} placeholder="0" className="w-full bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-xs" />
                  </div>
                  <div>
                    <p className="text-[10px] text-parchment-700 mb-1">XP (opcional)</p>
                    <input type="number" min={0} value={(optionItems[i] as any)?.xpReward ?? ''} onChange={(e) => updateOptionItem(i, { xpReward: parseInt(e.target.value, 10) || 0 } as any)} placeholder="0" className="w-full bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-xs" />
                  </div>
                </div>
              </div>
            ))}
            <button onClick={() => setOptionLabels((prev) => [...prev, ''])} className="btn-secondary text-xs">+ Añadir opción</button>
          </div>
        )}

        <ErrorNotice message={error} onClose={() => setError(null)} />
        <div className="flex gap-2 justify-end pt-2 border-t border-stone-700">
          <button onClick={close} className="btn-secondary">Cancelar</button>
          <button onClick={submit} className="btn-primary">Lanzar evento</button>
        </div>
      </div>
    </div>
  );
}

const ONLY_MINE_KEY = 'rpg_master_only_mine';

function EventLog({ events, ...rest }: any) {
  const [onlyMine, setOnlyMine] = useState(() => localStorage.getItem(ONLY_MINE_KEY) === '1');
  const shown = onlyMine ? events.filter((ev: any) => !ev.automatic) : events;
  function toggle() {
    setOnlyMine(!onlyMine);
    localStorage.setItem(ONLY_MINE_KEY, onlyMine ? '0' : '1');
  }
  return (
    <>
      {events.some((ev: any) => ev.automatic) && (
        <label className="mb-3 flex w-fit items-center gap-2 text-xs text-parchment-500" title="Sin los descansos, premios, misiones, repartos y viajes que apunta el juego">
          <input type="checkbox" checked={onlyMine} onChange={toggle} />
          Ver solo lo que has narrado
        </label>
      )}
      <ul className="space-y-3 max-h-96 overflow-y-auto">
        {shown.map((ev: any) => (
          <EventLogItem key={ev.id} event={ev} {...rest} />
        ))}
        {shown.length === 0 && <li className="text-parchment-700 text-sm">{events.length === 0 ? 'Todavía no se ha lanzado ningún evento.' : 'De lo último, no has narrado nada.'}</li>}
      </ul>
    </>
  );
}

function EventLogItem({ event, members, itemTemplates, token, onResolve, onCancel, onAddOption, onItemGranted }: any) {
  const [newOption, setNewOption] = useState('');
  const [targetUserId, setTargetUserId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const resolving = useRef(false); // un doble toque no debe dar dos veces la recompensa
  const recipients = recipientNames(event.recipientIds, members);
  const isPending = isPendingDecision(event);
  const options: any[] = Array.isArray(event.options) ? event.options : [];
  const players = members.filter((m: any) => m.character);

  async function resolveWith(option: any) {
    if (resolving.current) return;
    const needsTarget = option.itemId || option.goldReward || option.xpReward;
    if (needsTarget) {
      const target = players.find((m: any) => m.userId === targetUserId);
      if (!target) {
        setError('Esa opción da una recompensa: elige primero quién la recibe.');
        return;
      }
      resolving.current = true;
      try {
        if (option.itemId) await api.grantItem(target.character.id, { itemId: option.itemId }, token);
        if (option.goldReward) await api.adjustGold(target.character.id, option.goldReward, token);
        if (option.xpReward) await api.adjustXp(target.character.id, option.xpReward, token);
      } catch (err: any) {
        resolving.current = false;
        setError(`No se ha podido entregar toda la recompensa: ${err.message}`);
        return;
      } finally {
        onItemGranted();
      }
    }
    onResolve(event.id, option.label);
  }

  const itemLabel = (opt: any) => {
    const parts: string[] = [];
    const itemName = opt.itemId ? itemTemplates.find((t: any) => t.id === opt.itemId)?.name : opt.definition?.name;
    if (itemName) parts.push(itemName);
    if (opt.goldReward) parts.push(`${opt.goldReward} oro`);
    if (opt.xpReward) parts.push(`${opt.xpReward} XP`);
    return parts.join(', ');
  };

  return (
    <li className="border-l-2 border-stone-700 pl-3">
      <p className="text-parchment-300 text-sm">{event.text}</p>
      {(recipients || event.type === 'SYSTEM') && <p className="text-xs text-parchment-700">Solo para {recipients ?? 'ti'}</p>}
      {event.resolution && <p className="text-xs text-arcane-400 mt-1">Resuelto: {event.resolution}</p>}
      {event.cancelled && <p className="text-xs text-parchment-700 mt-1">Cancelada</p>}
      {isPending && (
        <div className="mt-2 space-y-2">
          {players.length > 0 && options.some((o) => o.itemId || o.goldReward || o.xpReward) && (
            <select value={targetUserId} onChange={(e) => { setTargetUserId(e.target.value); setError(null); }} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-xs">
              <option value="">¿Quién recibe la recompensa?</option>
              {players.map((m: any) => <option key={m.userId} value={m.userId}>{m.character.name}</option>)}
            </select>
          )}
          {error && <p role="alert" className="text-ember-400 text-xs">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {options.length === 0 && <button onClick={() => onResolve(event.id, 'Cerrada sin elegir')} className="btn-secondary px-3 py-1 text-xs">Cerrar sin elegir (no tiene opciones)</button>}
            {options.map((opt: any, i: number) => {
              const voters = votersOf(event, optionLabel(opt), members);
              return (
                <button key={i} onClick={() => resolveWith(opt)} className="px-3 py-1 rounded-sm border border-stone-600 text-xs text-parchment-300 hover:border-gold-500 hover:text-gold-500">
                  {opt.label}{itemLabel(opt) ? ` (${itemLabel(opt)})` : ''}
                  {voters.length > 0 && <span className="block text-left text-gold-500">{voters.length} {voters.length === 1 ? 'voto' : 'votos'}: {voters.join(', ')}</span>}
                </button>
              );
            })}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); if (newOption.trim() && onAddOption(event.id, newOption)) setNewOption(''); }} className="flex flex-wrap items-center gap-2">
            <input aria-label="Otra opción" placeholder="Se les ha ocurrido otra cosa…" maxLength={200} value={newOption} onChange={(e) => setNewOption(e.target.value)} className="flex-1 min-w-[10rem] bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-xs" />
            <button type="submit" disabled={!newOption.trim()} className="btn-secondary px-2 py-1 text-xs disabled:opacity-40">Añadir opción</button>
            <button type="button" onClick={() => confirm('¿Cancelar esta decisión? Se queda en la historia como retirada, sin resultado.') && onCancel(event.id)} className="text-xs text-ember-400 hover:underline">Cancelar decisión</button>
          </form>
        </div>
      )}
    </li>
  );
}

function MapTab({ combatState, changes, mover, acting, onCellClick, onRelocate, onSetTerrain }: { acting: boolean; onSetTerrain: (rows: string[], event: string) => void; onRelocate: (participantId: string, x: number, y: number) => void; combatState: CombatState; changes?: { beat: number; hp: Record<string, number> }; mover: CombatParticipant | null; onCellClick?: (x: number, y: number) => void }) {
  const currentParticipant = combatState.participants[combatState.turnIndex];
  const [relocating, setRelocating] = useState(''); // a quién va a colocar el máster en otra casilla
  const onMap = combatState.participants.filter((p) => p.posX !== null);
  const moved = onMap.find((p) => p.id === relocating);
  const [draft, setDraft] = useState<string[] | null>(null); // el terreno que está cambiando, sin aplicar
  const [brush, setBrush] = useState<string | null>(null);
  const [event, setEvent] = useState(''); // qué ocurre para que cambie
  const current = combatState.terrain ?? BARE_MAP;
  const ground = useGround(draft ?? combatState.terrain, combatState.floor);
  const currentKey = current.join();
  useEffect(() => setDraft(null), [currentKey]); // aplicado
  const reachable = moved ? freeCells(combatState.participants, ground) : mover ? reachableCells(combatState.participants, mover, ground) : undefined;

  function touch(x: number, y: number) {
    if (moved) {
      onRelocate(moved.id, x, y);
      setRelocating('');
    } else if (mover) {
      const burns = reachableCells(combatState.participants, mover, ground).get(cellKey(x, y));
      if (!burns || confirm(`Para llegar, ${participantName(mover)} pisará ${burns} ${burns === 1 ? 'casilla' : 'casillas'} que le quitan vida. ¿Moverlo?`)) onCellClick?.(x, y);
    }
  }

  return (
    <div className="space-y-4">
      <div className="text-center space-y-1">
        <p className="text-sm text-parchment-500">
          Ronda {combatState.round} · Turno de{' '}
          <span className="text-gold-500">{participantName(currentParticipant)}</span>
        </p>
        {draft
          ? <p className="text-xs text-arcane-400">{brush ? 'Toca las casillas que quieras pintar. ' : 'Elige un mapa o con qué pintar. '}Los jugadores no lo ven hasta que ocurra</p>
          : moved
          ? <p className="text-xs text-arcane-400">Toca la casilla donde quieres poner a {participantName(moved)}</p>
          : onCellClick && <p className="text-xs text-arcane-400">Toca una casilla iluminada para mover a {participantName(mover)}</p>}
      </div>

      <CombatGrid
        participants={combatState.participants}
        currentTurnParticipantId={currentParticipant?.id}
        objectives={combatState.objectives}
        changes={changes}
        ground={ground}
        reachable={draft ? undefined : reachable}
        onCellClick={!draft && (moved || onCellClick) ? touch : undefined}
        onPaint={draft && brush ? (x, y) => setDraft((rows) => rows && paint(rows, x, y, brush)) : undefined}
      />

      <div data-tour="c-terrain" className="text-center">
        {draft ? (
          <div className="border border-stone-700 rounded-sm p-2 space-y-2 text-left">
            <label className="block text-xs text-parchment-500">
              Qué ocurre (lo leerán los jugadores)
              <input value={event} onChange={(e) => setEvent(e.target.value)} maxLength={200} placeholder="Se hunde el puente, el volcán suelta lava…" className="mt-1 w-full bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm text-parchment-100" />
            </label>
            <TerrainPicker rows={draft} onChange={setDraft} brush={brush} onBrush={setBrush} />
            <div className="flex gap-2">
              <button disabled={acting || !event.trim() || draft.join() === currentKey} onClick={() => onSetTerrain(draft, event)} className="btn-primary text-xs disabled:opacity-40">Que ocurra</button>
              <button onClick={() => setDraft(null)} className="btn-secondary text-xs">Cancelar</button>
            </div>
          </div>
        ) : (
          <button onClick={() => { setRelocating(''); setBrush(null); setEvent(''); setDraft(current); }} className="btn-secondary text-xs">Suceso que cambia el terreno</button>
        )}
      </div>

      <label data-tour="c-relocate" className="flex flex-wrap items-center justify-center gap-2 text-xs text-parchment-500">
        Cambiar de sitio a
        <select value={moved?.id ?? ''} onChange={(e) => setRelocating(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 max-w-[12rem]">
          <option value="">Nadie</option>
          {onMap.map((p) => <option key={p.id} value={p.id}>{participantName(p)}</option>)}
        </select>
      </label>

      <div className="text-xs text-parchment-700 space-y-1 text-center">
        <p>{combatState.pvp ? '◆ Invocaciones · Sin símbolo: personajes · ✕ Caídos · Un color por equipo' : '▲ Enemigos · ◆ NPC e invocaciones aliadas · Sin símbolo: personajes · ✕ Caídos'}</p>
        <p className="text-gold-500">Borde dorado = turno actual</p>
      </div>
    </div>
  );
}

function EnemyCatalog({ enemyTemplates, skillTemplates, selectedId, onSelect }: { enemyTemplates: any[]; skillTemplates: any[]; selectedId: string; onSelect: (id: string) => void }) {
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [showDetailModal, setShowDetailModal] = useState<any>(null);

  const [query, setQuery] = useState('');
  const searching = !!query.trim();

  // Agrupar enemigos por categoría, y dentro por nivel
  const found = enemyTemplates.filter((e) => matches(query, e.name, e.category)).sort((a, b) => a.level - b.level);
  const categorizedEnemies = found.reduce((acc, enemy) => {
    const category = enemy.category || 'Sin Categoría';
    if (!acc[category]) acc[category] = [];
    acc[category].push(enemy);
    return acc;
  }, {} as Record<string, any[]>);

  const categories = Object.keys(categorizedEnemies).sort();

  return (
    <div className="space-y-2 max-h-96 overflow-y-auto mb-2">
      <SearchBox label="Buscar un enemigo" value={query} onChange={setQuery} />
      {found.length === 0 && <p className="text-sm text-parchment-700">No hay ningún enemigo con ese nombre ni de ese tipo.</p>}
      {categories.map((category) => (
        <div key={category} className="border border-stone-700 rounded-sm">
          <button
            onClick={() => setExpandedCategory(expandedCategory === category ? null : category)}
            className="w-full flex items-center justify-between p-2 hover:bg-stone-800 transition-colors"
          >
            <span className="text-sm text-parchment-300">{category} ({categorizedEnemies[category].length})</span>
            <span className="text-parchment-700">{searching || expandedCategory === category ? '▼' : '▶'}</span>
          </button>
          {(searching || expandedCategory === category) && (
            <div className="grid grid-cols-2 gap-2 p-2 border-t border-stone-700">
              {categorizedEnemies[category].map((enemy: any) => (
                <div key={enemy.id} className="relative">
                  <button
                    onClick={() => onSelect(enemy.id)}
                    aria-pressed={selectedId === enemy.id}
                    className={`w-full h-full text-left p-2 pr-8 rounded-sm border text-xs transition-all ${selectedId === enemy.id ? 'border-gold-500 bg-stone-800' : 'border-stone-700 hover:border-gold-600'}`}
                  >
                    <p className="text-parchment-100 mb-1"><EnemyIcon enemyId={enemy.id} className="inline w-6 h-6 mr-2 align-middle text-ember-400" />{enemy.name}</p>
                    {enemy.description && <p className="text-parchment-700 text-xs mb-1 line-clamp-1">{enemy.description}</p>}
                    <p className="text-parchment-700 font-mono text-xs">HP {enemy.hp} · Atk {enemy.damage} · Def {enemy.defense} · Vel {enemy.speed}</p>
                    <p className="text-arcane-400 font-mono text-xs">Nivel {enemy.level} · XP {enemy.xpReward}</p>
                  </button>
                  <button onClick={() => setShowDetailModal(enemy)} aria-label={`Ver detalles de ${enemy.name}`} title="Ver detalles" className="absolute top-0 right-0 p-2 text-gold-600 hover:text-gold-400 text-xs">ℹ</button>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {/* Detail Modal */}
      {showDetailModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50" onClick={() => setShowDetailModal(null)}>
          <div className="panel w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <h3 className="text-xl text-gold-500 font-bold flex items-center gap-3"><EnemyIcon enemyId={showDetailModal.id} className="w-14 h-14 shrink-0 text-ember-400" />{showDetailModal.name}</h3>
              <button onClick={() => setShowDetailModal(null)} className="text-parchment-500 hover:text-parchment-300 text-2xl leading-none">×</button>
            </div>
            <p className="text-sm text-parchment-500 font-mono">{showDetailModal.category}</p>
            <p className="text-sm text-parchment-300">{showDetailModal.description}</p>
            <div className="border-t border-stone-700 pt-3 space-y-2">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <span className="text-parchment-500">Pensado para el nivel:</span>
                <span className="text-gold-400 font-mono">{showDetailModal.level}</span>
                <span className="text-parchment-500">Puntos de vida:</span>
                <span className="text-gold-400 font-mono">{showDetailModal.hp}</span>
                <span className="text-parchment-500">Golpe máximo:</span>
                <span className="text-gold-400 font-mono">{showDetailModal.damage}</span>
                <span className="text-parchment-500">Defensa (Armadura):</span>
                <span className="text-gold-400 font-mono">{showDetailModal.defense}</span>
                <span className="text-parchment-500">Puntería:</span>
                <span className="text-gold-400 font-mono">+{showDetailModal.accuracy ?? 0}</span>
                <span className="text-parchment-500">Alcance:</span>
                <span className="text-gold-400 font-mono">{showDetailModal.range ?? 1}</span>
                <span className="text-parchment-500">Velocidad:</span>
                <span className="text-gold-400 font-mono">{showDetailModal.speed} (se mueve {movementFor(showDetailModal.speed)})</span>
                <span className="text-parchment-500">Recompensa XP:</span>
                <span className="text-gold-400 font-mono">{showDetailModal.xpReward}</span>
                <span className="text-parchment-500">Comportamiento:</span>
                <span className="text-gold-400 font-mono">{BEHAVIORS[showDetailModal.behavior]?.name ?? showDetailModal.behavior}</span>
              </div>
              {showDetailModal.skills && showDetailModal.skills.length > 0 && (
                <>
                  <p className="text-xs text-parchment-500 mt-2">Habilidades:</p>
                  <div className="flex flex-wrap gap-1">
                    {showDetailModal.skills.map((skill: string, idx: number) => (
                      <span key={idx} className="px-2 py-1 bg-stone-800 border border-stone-700 rounded-sm text-xs text-parchment-300">
                        {localizeName(skillTemplates, skill)}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
            <button onClick={() => setShowDetailModal(null)} className="btn-secondary w-full">Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}


function ItemCatalog({ itemTemplates, selectedId, onSelect }: { itemTemplates: any[]; selectedId: string; onSelect: (id: string) => void }) {
  const [statusTemplates, setStatusTemplates] = useState<any[]>([]);
  useEffect(() => {
    api.getContent('status_effects').then(setStatusTemplates as any);
  }, []);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [showDetailModal, setShowDetailModal] = useState<any>(null);

  const [query, setQuery] = useState('');
  const searching = !!query.trim();
  const found = itemTemplates.filter((i) => matches(query, i.name));
  const categorizedItems = found.reduce((acc, item) => {
    const category = item.category || "Sin Categoría";
    if (!acc[category]) acc[category] = [];
    acc[category].push(item);
    return acc;
  }, {} as Record<string, any[]>);

  const categories = Object.keys(categorizedItems).sort();

  return (
    <div className="space-y-2 max-h-80 overflow-y-auto mb-2">
      <SearchBox label="Buscar un objeto" value={query} onChange={setQuery} />
      {found.length === 0 && <p className="text-sm text-parchment-700">No hay ningún objeto con ese nombre.</p>}
      {categories.map((category) => (
        <div key={category} className="border border-stone-700 rounded-sm">
          <button
            onClick={() => setExpandedCategory(expandedCategory === category ? null : category)}
            className="w-full flex items-center justify-between p-2 hover:bg-stone-800 transition-colors"
          >
            <span className="text-sm text-parchment-300">{category} ({categorizedItems[category].length})</span>
            <span className="text-parchment-700">{searching || expandedCategory === category ? '▼' : '▶'}</span>
          </button>
          {(searching || expandedCategory === category) && (
            <div className="grid grid-cols-1 gap-2 p-2 border-t border-stone-700 max-h-64 overflow-y-auto">
              {categorizedItems[category].map((item: any) => (
                <div key={item.id} className="relative">
                  <button
                    onClick={() => onSelect(item.id)}
                    aria-pressed={selectedId === item.id}
                    className={`w-full h-full text-left p-2 pr-8 rounded-sm border text-xs transition-all ${selectedId === item.id ? "border-gold-500 bg-stone-800" : "border-stone-700 hover:border-gold-600"}`}
                  >
                    <p className="text-parchment-100 font-bold">{item.name}</p>
                    {item.description && <p className="text-parchment-700 text-xs mt-1 line-clamp-2">{item.description}</p>}
                    {(() => {
                      const stats = getItemStats(item, statusTemplates);
                      if (stats.length === 0) return null;
                      return (
                        <p className="text-arcane-400 font-mono text-xs mt-1">
                          {stats.map((s, i) => (
                            <span key={i}>
                              {i > 0 && ' · '}
                              {s.label}: {s.value}
                            </span>
                          ))}
                        </p>
                      );
                    })()}
                  </button>
                  <button onClick={() => setShowDetailModal(item)} aria-label={`Ver detalles de ${item.name}`} title="Ver detalles" className="absolute top-0 right-0 p-2 text-gold-600 hover:text-gold-400 text-xs">ℹ</button>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {showDetailModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50" onClick={() => setShowDetailModal(null)}>
          <div className="panel w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <h3 className="text-xl text-gold-500 font-bold">{showDetailModal.name}</h3>
              <button onClick={() => setShowDetailModal(null)} className="text-parchment-500 hover:text-parchment-300 text-2xl leading-none">×</button>
            </div>
            <p className="text-sm text-parchment-500 font-mono">{showDetailModal.category}</p>
            <p className="text-sm text-parchment-300">{showDetailModal.description}</p>

            {(() => {
              const stats = getItemStats(showDetailModal, statusTemplates);
              if (stats.length === 0) return null;
              return (
                <div className="border-t border-stone-700 pt-3 space-y-2">
                  <p className="text-xs text-parchment-500 font-bold">
                    {showDetailModal.equipable ? 'Estadísticas' : 'Efecto'}
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {showDetailModal.equipable && (
                      <>
                        <span className="text-parchment-500">Slot:</span>
                        <span className="text-gold-400 font-mono">{slotName(showDetailModal.equipable.slot)}</span>
                      </>
                    )}
                    {stats.map((stat, idx) => (
                      <div key={idx} className="col-span-2 grid grid-cols-2 gap-2">
                        <span className="text-parchment-500">{stat.label}:</span>
                        <span className="text-arcane-400 font-mono">{stat.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {showDetailModal.statModifiers && Object.keys(showDetailModal.statModifiers).length > 0 && (
              <div className="border-t border-stone-700 pt-3 space-y-2">
                <p className="text-xs text-parchment-500 font-bold">Modificadores</p>
                <p className="text-sm text-arcane-400 font-mono">
                  {Object.entries(showDetailModal.statModifiers)
                    .map(([key, val]: [string, any]) => `${key.toUpperCase()} ${val > 0 ? "+" : ""}${val}`)
                    .join(", ")}
                </p>
              </div>
            )}

            <button onClick={() => setShowDetailModal(null)} className="btn-secondary w-full">Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}

