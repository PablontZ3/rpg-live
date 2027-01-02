'use client';

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { CheckNotice } from './check-notice';
import { LearnProficiency } from './learn-proficiency';
import { GroupNotes } from '@/components/shared/GroupNotes';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { rankStats, skillAtRank, skillRequiredLevel, skillWarnings } from '@/lib/skills';
import { PointHistory } from '@/components/shared/PointHistory';
import { characterSnapshot, describeChanges, forgetPlayed, lastSeen, rememberSeen } from '@/lib/characterChanges';
import { useCampaignRefresh } from '@/hooks/useCampaignRefresh';
import { useCampaignSocket } from '@/hooks/useCampaignSocket';
import { useNarration } from '@/hooks/useNarration';
import { useSession } from '@/hooks/useSession';
import { EQUIPMENT_SLOTS, slotFor, slotName } from '@/lib/equipment';
import { formatItemStatsMultiline } from '@/lib/itemStats';
import { alsoStruck, canSee, deathSaveText, guardianOf, describePvp, distanceBetween, isFightElsewhere, isOffline, isOut, isStanding, participantEntity, participantName, sameSide, shortList } from '@/lib/combat';
import { cellKey, reachableCells } from '@/lib/grid';
import { useGround } from '@/hooks/useGround';
import { decodeUserId } from '@/lib/token';
import { OfflineTurnNotice } from '@/components/shared/OfflineTurnNotice';
import { AbsentNotice } from '@/components/shared/AbsentNotice';
import { CharacterSwitchNotice } from '@/components/shared/CharacterSwitchNotice';
import { TerrainChangeNotice } from './terrain-change-notice';
import { ChatPanel } from '@/components/shared/ChatPanel';
import { MarkList } from '@/components/shared/MarkList';
import { MasterTyping } from '@/components/shared/MasterTyping';
import { HealingPanel } from './healing-panel';
import { CheerControls } from '@/components/shared/CheerControls';
import { CombatCountdown } from '@/components/shared/CombatCountdown';
import { CombatObjectives } from '@/components/shared/CombatObjectives';
import { isInAudience, otherScene } from '@/lib/scenes';
import { StoryPanel } from './story-panel';
import { EdgeList, ProficiencySheet } from '@/components/shared/Proficiencies';
import { EdgeSource, missingTraits, pendingProficiencies } from '@/lib/proficiencies';
import { useCustomization } from '@/lib/customization';
import { CharacterBio, CharacterTitle } from '@/components/shared/CharacterBio';
import { ParticipantIcon, sideColor } from '@/components/shared/ParticipantIcon';
import { CharacterPortrait, PortraitIcon } from '@/components/shared/CharacterPortrait';
import { ChronicleTab } from './chronicle-tab';
import { useOpenShop } from '@/hooks/useOpenShop';
import { PlaceSites } from '@/components/shared/PlaceSites';
import { RetreatControl } from './retreat-control';
import { ShopPanel } from './shop-panel';
import { CraftingPanel } from './crafting-panel';
import { PartyPanel } from './party-panel';
import { GiveGold } from './give-gold';
import { ItemActions } from './item-actions';
import { CraftingUse } from '@/components/shared/CraftingUse';
import { BURDEN_TEXT, heavyWarning } from '@/lib/itemComparison';
import { useCatalog } from '@/hooks/useCatalog';
import { ItemStatsLine } from '@/components/shared/ItemStatsLine';
import { HideEnemyHp, useHealthText } from '@/hooks/useHealthText';
import { useNotes } from '@/hooks/useNotes';
import { NotesPanel } from '@/components/shared/NotesPanel';
import { NextTurn, TurnOrder } from '@/components/shared/TurnOrder';
import { useTurnAlert } from '@/hooks/useTurnAlert';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { PointsBadge, UnreadBadge } from '@/components/shared/UnreadBadge';
import { VoiceButton } from '@/components/shared/VoiceButton';
import { TurnSoundButton } from '@/components/shared/TurnSoundButton';
import { useAction } from '@/hooks/useAction';
import { useTutorial } from '@/hooks/useHelp';
import { HelpButtons, TutorialOffer } from '@/components/help/HelpButtons';
import { itemDefinition } from '@/lib/economy';
import { StatBar } from '@/components/shared/StatBar';
import { ActionTracker } from '@/components/shared/ActionTracker';
import { CombatNow } from '@/components/shared/CombatNow';
import { CombatFeed } from '@/components/shared/CombatFeed';
import { CombatOutcomeBanner } from '@/components/shared/CombatOutcomeBanner';
import { SkillTooltip } from '@/components/shared/SkillTooltip';
import { AuthGate } from '@/components/shared/AuthGate';
import { SessionButtons } from '@/components/shared/SessionButtons';
import { CampaignImage } from '@/components/shared/CampaignImage';
import { CampaignStatusNotice, ConnectionNotice, ErrorNotice, RoomUnavailable } from '@/components/shared/Notices';
import { AreaPreviewDialog } from '@/components/shared/AreaPreviewDialog';
import { TargetSelect, sortTargets } from '@/components/shared/TargetSelect';
import { describeTerrain } from '@/lib/terrain';
import { questReward } from '@/lib/quests';
import { Fold } from '@/components/shared/Fold';
import { SHORT_LIST, groupItems, itemGroup } from '@/lib/itemGroups';
import { GuardControls } from '@/components/shared/GuardControls';
import { FriendlyFire, FriendlyFireDialog } from '@/components/shared/FriendlyFireDialog';
import { LoadingText } from '@/components/shared/Working';
import { StatusList } from '@/components/shared/StatusList';
import { Character, CombatParticipant, CombatState } from '@/lib/types';
import { usePlaces } from '@/hooks/usePlaces';
import { uselessNow } from '@/lib/itemUse';
import { whereText } from '@/lib/world';
import { abilityModifier, formatModifier, cumulativeXpForLevel, localizeName } from '@/lib/stats';

// Lazy load componentes pesados que solo se usan condicionalmente
const CombatGrid = dynamic(() => import('@/components/shared/CombatGrid').then(mod => ({ default: mod.CombatGrid })), {
  loading: () => <LoadingText text="Cargando mapa…" />,
  ssr: false,
});

const WorldMap = dynamic(() => import('@/components/shared/WorldMap').then(mod => ({ default: mod.WorldMap })), {
  loading: () => <div className="min-h-[46vh]"><LoadingText text="Cargando el mapa del mundo…" /></div>, // con su alto: en el móvil se baja hasta él antes de que llegue
  ssr: false,
});

const SkillTree = dynamic(() => import('@/components/shared/SkillTree').then(mod => ({ default: mod.SkillTree })), {
  loading: () => <LoadingText text="Cargando habilidades…" />,
  ssr: false,
});

type Tab = 'personaje' | 'inventario' | 'tienda' | 'fabricar' | 'habilidades' | 'nivel' | 'misiones' | 'chat' | 'mapa' | 'mundo' | 'notas';

/**
 * Interfaz de Jugador (/player/[code])
 * ---------------------------------------------------------------------------
 * Ya no crea un personaje "de campaña": el jugador llega con sus personajes
 * del lobby (/lobby) y, si aún no es miembro de esta sala, se le ofrece
 * unirse aquí mismo. Mientras la campaña está en LOBBY se muestra la sala de
 * espera (jugadores conectados, elegir personaje, preparado, chat). En
 * cuanto el máster inicia la partida (status pasa a EXPLORATION/COMBAT), se
 * muestra la ficha de personaje completa.
 */
export default function PlayerPage({ params }: { params: { code: string } }) {
  const code = params.code.toUpperCase();
  const { token, setToken, expired } = useSession();
  const [campaign, setCampaign] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [myCharacters, setMyCharacters] = useState<Character[]>([]);
  const [itemTemplates, setItemTemplates] = useState<any[]>([]);
  const [skillTemplates, setSkillTemplates] = useState<any[]>([]);
  const [raceTemplates, setRaceTemplates] = useState<any[]>([]);
  const [classTemplates, setClassTemplates] = useState<any[]>([]);
  const [backgrounds, setBackgrounds] = useState<any[]>([]);

  // Hasta saber que la sala existe no se abre ningún socket
  const live = useNarration(campaign?.masterId);
  const socket = useCampaignSocket({ token: campaign ? token : null, campaignCode: code, live });
  const { lobby, gameStarted, campaignChangedAt, resourceUpdate, itemGranted, combatOutcome, syncCharacterHp, hydrateEvents, hydrateChat } = socket;

  const refreshCampaign = useCampaignRefresh(code, (c) => {
    setLoadError(null);
    setCampaign(c);
    syncCharacterHp(c.members);
  }, (error) => {
    if (error.status === 401) return; // la sesión ha caducado: useSession vuelve al inicio de sesión
    // Un corte pasajero no debe sacar a nadie de la partida; que la sala ya no exista, sí
    const isDeleted = error.status === 404 && campaign;
    if (error.status === 404) setCampaign(null);
    setLoadError(isDeleted ? 'El máster ha eliminado esta campaña.' : error.message);
  });

  useEffect(() => {
    if (!token) return;
    refreshCampaign(token);
    api.getContent('items').then(setItemTemplates as any);
    api.getContent('skills').then(setSkillTemplates as any);
    api.getContent('races').then(setRaceTemplates as any);
    api.getContent('classes').then(setClassTemplates as any);
    api.getContent('backgrounds').then(setBackgrounds as any);
  }, [code, token, refreshCampaign]);

  // Al acabar un combate cambian la experiencia, el nivel y el maná
  useEffect(() => {
    if (combatOutcome && token) refreshCampaign(token);
  }, [combatOutcome, token, refreshCampaign]);

  // `lobby_updated` trae los miembros al día; se vuelca en `campaign` para que
  // los refrescos posteriores (oro, XP, objetos) no queden tapados por él.
  useEffect(() => {
    if (!lobby) return;
    setCampaign((prev: any) => prev && { ...prev, status: lobby.status, members: lobby.members });
    if (token) refreshCampaign(token); // descarta lo que se hubiera pedido antes de este cambio
  }, [lobby, token, refreshCampaign]);

  // Solo quien ya es miembro puede leer lo hablado antes
  const campaignId = campaign?.id;
  const ownMembership = token ? campaign?.members?.find((m: any) => m.userId === decodeUserId(token)) : null;
  const isMember = !!ownMembership;
  const hasCharacter = !!ownMembership?.character;
  useEffect(() => {
    if (campaignId && isMember) hydrateChat(campaignId);
  }, [campaignId, isMember, hydrateChat]);

  // Los personajes propios solo hacen falta para unirse; se piden de nuevo si deja de participar
  useEffect(() => {
    if (token && campaignId && !hasCharacter) api.getMyCharacters(token).then(setMyCharacters as any).catch((error) => setLoadError(error.message));
  }, [token, campaignId, hasCharacter]);

  const pastEvents = campaign?.events;
  useEffect(() => {
    if (pastEvents) hydrateEvents(pastEvents);
  }, [pastEvents, hydrateEvents]);

  // Refresca la vista completa de campaña cuando el máster inicia la partida
  useEffect(() => {
    if (gameStarted && token) refreshCampaign(token);
  }, [gameStarted, token, refreshCampaign]);

  // Actualizar cuando el master da oro/XP (evento específico en tiempo real)
  useEffect(() => {
    if (resourceUpdate && token) {
      console.log('[PLAYER] Recurso actualizado:', resourceUpdate);
      refreshCampaign(token);
    }
  }, [resourceUpdate, token, refreshCampaign]);

  // Actualizar cuando el master da items (evento específico en tiempo real)
  useEffect(() => {
    if (itemGranted && token) {
      console.log('[PLAYER] Item otorgado:', itemGranted);
      refreshCampaign(token);
    }
  }, [itemGranted, token, refreshCampaign]);

  // Igual, pero para cambios sueltos que no tienen su propio evento en tiempo
  // real: el máster te da un objeto, ajusta tu oro/XP, o te cura/daña fuera
  // de combate desde su panel de "Jugadores".
  useEffect(() => {
    if (campaignChangedAt && token) refreshCampaign(token);
  }, [campaignChangedAt, token, refreshCampaign]);

  if (!token) return <AuthGate title={`Sala ${code}`} subtitle="Inicia sesión o crea una cuenta para unirte." expired={expired} onAuth={setToken} />;
  if (!campaign) {
    return loadError
      ? <RoomUnavailable message={loadError} onRetry={() => { setLoadError(null); refreshCampaign(token); }} />
      : <Loading text={`Cargando sala ${code}…`} />;
  }

  const membership = ownMembership;
  const status = campaign.status;

  if (campaign.wasKicked && !membership) {
    return <RoomUnavailable message="El máster te ha expulsado de esta campaña. Si es un error, pídele que te readmita." />;
  }

  if (campaign.masterId === decodeUserId(token)) {
    return (
      <main className="min-h-screen flex items-center justify-center px-4">
        <div className="panel w-full max-w-md p-8 space-y-4 text-center">
          <p className="text-parchment-300">Esta campaña la diriges tú: no puedes unirte como jugador.</p>
          <div className="flex gap-2 justify-center flex-wrap">
            <a href={`/master/${code}`} className="btn-primary">Ir al panel del máster</a>
            <a href="/lobby" className="btn-secondary">Volver al lobby</a>
          </div>
        </div>
      </main>
    );
  }

  // También quien ha borrado el personaje que llevaba: puede entrar con otro
  if (!membership?.character) {
    return <JoinPrompt code={code} isShared={campaign.sharedWorld} token={token} myCharacters={myCharacters} onJoined={() => refreshCampaign(token)} />;
  }

  const room = status === 'LOBBY'
    ? <WaitingRoom campaign={campaign} membership={membership} members={campaign.members} socket={socket} />
    : <PlayerGame key={membership.character.id} code={code} campaign={campaign} character={membership.character} socket={socket} token={token} itemTemplates={itemTemplates} skillTemplates={skillTemplates} raceTemplates={raceTemplates} classTemplates={classTemplates} backgrounds={backgrounds} onCharacterChanged={() => refreshCampaign(token)} />;

  return (
    <>
      <CharacterSwitchNotice code={code} userId={membership.userId} character={membership.character} />
      {room}
    </>
  );
}

function Loading({ text }: { text: string }) {
  return (
    <main className="min-h-screen flex items-center justify-center">
      <LoadingText text={text} className="font-display" />
    </main>
  );
}

function JoinPrompt({ code, isShared, token, myCharacters, onJoined }: any) {
  const [password, setPassword] = useState('');
  const [characterId, setCharacterId] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function join() {
    if (!characterId) {
      setError('Elige con qué personaje entrarás — no podrás cambiarlo después de unirte a esta campaña.');
      return;
    }
    setError(null);
    try {
      await api.joinCampaign(code, { password: password || undefined, characterId }, token);
      forgetPlayed(code);
      onJoined();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="panel w-full max-w-md p-8 space-y-4">
        <h1 className="text-2xl text-gold-500">Unirse a {code}</h1>
        <p className="text-sm text-parchment-500">{isShared ? 'Se juega en el mundo público: lo que haga vuestro grupo puede oírse en otras partidas.' : 'Se juega en un mundo privado: lo que pase se queda en esta partida.'}</p>
        {myCharacters.length > 0 ? (
          <div>
            <p className="text-sm text-parchment-500 mb-2">Elige el personaje que llevarás a esta campaña. No podrás cambiarlo después.</p>
            <select value={characterId} onChange={(e) => setCharacterId(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2">
              <option value="">Elige un personaje…</option>
              {myCharacters.map((c: Character) => <option key={c.id} value={c.id}>{c.name} (Nv.{c.level})</option>)}
            </select>
          </div>
        ) : (
          <p className="text-xs text-ember-400">No tienes personajes todavía. Créalos primero en <span className="font-mono">/lobby</span> y vuelve aquí con el código.</p>
        )}
        <input placeholder="Contraseña (si tiene)" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        {error && <p className="text-ember-400 text-sm">{error}</p>}
        <button onClick={join} disabled={!characterId} className="btn-primary w-full disabled:opacity-40">Entrar en la campaña</button>
        <SessionButtons />
      </div>
    </main>
  );
}

function WaitingRoom({ campaign, membership, members, socket }: any) {
  useTutorial('espera');
  const { setReadyLive, actionError, clearActionError, connectionLost, presence, messages, diceRolls, chatError, sendMessage, rollDice } = socket;

  return (
    <main className="min-h-screen flex flex-col p-4 max-w-3xl mx-auto">
      <header className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl text-gold-500">{campaign.name}</h1>
          <p className="text-xs font-mono text-parchment-700">Sala {campaign.code} · Esperando a que el Máster inicie la partida…</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <VoiceButton />
          <HelpButtons id="espera" />
          <SessionButtons />
        </div>
      </header>

      <ConnectionNotice lost={connectionLost} />
      <MasterTyping writing={socket.masterTyping} />
      <CampaignImage url={campaign.imageUrl} className="w-full h-40 mb-4" />
      <div className="mb-4 empty:hidden"><ErrorNotice message={actionError} onClose={clearActionError} /></div>
      <AbsentNotice campaign={campaign} presence={presence} className="mb-4" />

      <div data-tour="ready" className="panel p-4 mb-4">
        <p className="text-sm text-parchment-500 mb-1">Tu personaje en esta partida</p>
        <p className="text-parchment-100 font-display text-lg mb-3">{membership.character?.name ?? 'Sin personaje asignado'}</p>
        <button onClick={() => setReadyLive(campaign.id, !membership.isReady)} className={membership.isReady ? 'btn-secondary' : 'btn-primary'}>
          {membership.isReady ? 'Cancelar preparado' : 'Marcarme como preparado'}
        </button>
      </div>

      <div data-tour="waiting-players" className="panel p-4">
        <p className="text-sm text-parchment-500 mb-3">Jugadores en la sala</p>
        <ul className="space-y-1 text-sm font-mono">
          {members.map((m: any) => (
            <li key={m.id} className="flex justify-between">
              <span>{m.user?.displayName ?? 'Jugador'} {m.character && <>— <PortraitIcon character={m.character} className="inline w-4 h-4 align-text-bottom" /> {m.character.name}</>}</span>
              <span className={m.isReady ? 'text-arcane-400' : 'text-parchment-700'}>{m.isReady ? 'Preparado' : 'Esperando'}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="panel p-4 mt-4">
        <h2 className="text-sm text-parchment-500 mb-3">Chat</h2>
        <ChatPanel
          messages={messages}
          userId={membership.userId}
          rolls={diceRolls}
          channels={['GROUP', 'GLOBAL', 'MASTER_PRIVATE']}
          error={chatError}
          onLoadOlder={socket.hasOlderMessages ? () => socket.loadOlderMessages(campaign.id) : undefined}
          onSend={(channel, text) => sendMessage({ campaignId: campaign.id, channel, text, characterId: membership.character.id })}
          onRoll={(command) => rollDice(command, 'all')}
        />
      </div>
    </main>
  );
}

function PlayerGame({ code, campaign, character, socket, token, itemTemplates, skillTemplates, raceTemplates, classTemplates, backgrounds, onCharacterChanged }: { code: string; campaign: any; character: Character; socket: any; token: string; itemTemplates: any[]; skillTemplates: any[]; raceTemplates: any[]; classTemplates: any[]; backgrounds: any[]; onCharacterChanged: () => void }) {
  const [tab, setTab] = useState<Tab>('personaje');
  const [targetId, setTargetId] = useState(''); // aquí, para no perder el objetivo al ir al mapa y volver
  const [fullStats, setFullStats] = useState<{ base: any; bonus: any; effective: any; maxHp: number; maxMp: number; critChance: number; movement: number; isBurdened: boolean } | null>(null);
  const { events, messages, unreadMessages, markMessagesRead, diceRolls, sendMessage, rollDice, useSkill, basicAttack, guard, endTurn, combatError, clearCombatError, acting, characterHp, combatLog, combatSummary, clearCombatOutcome, chatError, connectionLost, itemGranted, presence } = socket;
  // Con el grupo separado, el combate de la otra escena no le afecta: es como si no lo hubiera
  const fightElsewhere = !!socket.combatState && isFightElsewhere(socket.combatState.participants, campaign.members, character.id);
  const combatState: CombatState | null = fightElsewhere ? null : socket.combatState;
  // En un monitor, el chat va siempre a la derecha, salvo que se pliegue: entonces vuelve a ser una pestaña
  const isWide = useMediaQuery('(min-width: 1280px)');
  const [chatFolded, setChatFolded] = useState(() => localStorage.getItem(CHAT_FOLDED_KEY) === '1');
  function foldChat(folded: boolean) {
    setChatFolded(folded);
    localStorage.setItem(CHAT_FOLDED_KEY, folded ? '1' : '0');
    if (folded) openTab('chat');
  }
  const chatAside = isWide && !chatFolded;
  const tabBar = useRef<HTMLElement>(null);
  const tabContent = useRef<HTMLDivElement>(null);
  /** En el móvil las pestañas están abajo y su contenido puede quedar fuera de la vista: hay que llevar hasta él */
  function openTab(next: Tab) {
    setTab(next);
    if (window.matchMedia('(max-width: 639px)').matches) requestAnimationFrame(() => tabContent.current?.scrollIntoView({ behavior: 'smooth' }));
  }
  useEffect(() => {
    const bar = tabBar.current;
    const current = bar?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (bar && current) bar.scrollTo({ left: current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2, behavior: 'smooth' });
  }, [tab]);
  useEffect(() => {
    if (tab === 'chat' || chatAside) markMessagesRead();
  }, [tab, chatAside, unreadMessages]);
  const wasElsewhere = useRef(false);
  if (socket.combatState) wasElsewhere.current = fightElsewhere;
  const combatOutcome = wasElsewhere.current ? null : socket.combatOutcome;
  const ownScene = campaign.members.find((m: any) => m.character?.id === character.id)?.scene ?? null;
  const splitScene = otherScene(campaign.members);
  const liveHp = characterHp[character.id]?.currentHp ?? character.currentHp;

  const myParticipant = combatState?.participants.find((p: any) => p.character?.id === character.id);
  const klass = classTemplates.find((c) => c.id === character.classId);
  const resourceName = klass?.resourceName ?? 'Recurso';
  const liveMp = myParticipant?.character?.currentMp ?? character.currentMp;

  // Lo que el máster tiene abierto ahora; en combate no se comercia ni se fabrica
  const openShop = useOpenShop(campaign, token);
  const notes = useNotes(campaign.id, token);
  const places = usePlaces(tab === 'mundo' ? campaign.id : undefined, token, campaign.placesKey);
  const canTrade = !combatState && (campaign.status === 'EXPLORATION' || fightElsewhere);
  const shopElsewhere = !isInAudience(campaign.members, ownScene, campaign.shopAudience);
  const shop = canTrade && !shopElsewhere ? openShop : undefined;
  const tabs: Tab[] = [
    // En combate, el mapa va primero: en el móvil la última pestaña queda fuera de la pantalla
    ...((combatState ? ['mapa', 'habilidades', 'personaje', 'inventario'] : ['personaje', 'inventario', 'habilidades']) as Tab[]),
    ...(shop ? ['tienda' as const] : []),
    ...(canTrade ? ['fabricar' as const] : []),
    'nivel', 'misiones',
    // Peleando no: ya hay un mapa, y las pestañas no caben
    ...((campaign.position || campaign.chronicleSize > 0) && !combatState ? ['mundo' as const] : []),
    'notas',
    ...(chatAside ? [] : ['chat' as const]),
  ];

  // Si la pestaña abierta desaparece (acaba el combate, cierra la tienda), se vuelve a la ficha
  const tabGone = !tabs.includes(tab);
  const [shopNotice, setShopNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!tabGone) return;
    if (tab === 'tienda') setShopNotice(combatState ? 'Empieza un combate: salís de la tienda.' : openShop && shopElsewhere ? 'La tienda se queda en la otra escena.' : 'El máster ha cerrado la tienda.');
    setTab('personaje');
  }, [tabGone]);
  useAutoClear(shopNotice, () => setShopNotice(null));

  // Al empezar un combate, o al volver en mitad de uno, lo primero es verlo
  const fightingIn = combatState && myParticipant ? combatState.id : null;
  useEffect(() => {
    if (!fightingIn) return;
    setTab('mapa');
    // En el móvil, el turno, la vida y el mapa pasan arriba: quien estuviera a media lista vería cualquier otra cosa
    if (window.matchMedia('(max-width: 639px)').matches) requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }, [fightingIn]);

  const [seenGift, setSeenGift] = useState<any>(null);
  const gift = itemGranted?.characterId === character.id && itemGranted !== seenGift ? itemGranted : null;
  useAutoClear(gift, () => setSeenGift(gift));

  // Al entrar, o al volver de un corte, se cuenta lo que ha cambiado mientras no se miraba
  const wasAway = useRef(true);
  const [awayNotice, setAwayNotice] = useState<string | null>(null);
  const [levelNotice, setLevelNotice] = useState<string | null>(null);
  useEffect(() => {
    if (connectionLost) wasAway.current = true;
  }, [connectionLost]);
  useEffect(() => {
    if (connectionLost || itemTemplates.length === 0) return; // sin catálogo no hay nombres de objetos
    const before = lastSeen(character.id);
    const now = characterSnapshot(character, itemTemplates);
    if (before && wasAway.current) {
      const changes = describeChanges(before, now);
      if (changes) setAwayNotice(`Mientras no estabas: ${changes}.`);
    } else if (before && now.level !== before.level) {
      setLevelNotice(now.level > before.level ? `¡Has subido al nivel ${now.level}! Mira tus puntos nuevos en las pestañas nivel y habilidades.` : `Has bajado al nivel ${now.level}. Pierdes los puntos de los niveles que dejas y lo que elegiste con ellos; los tendrás otra vez para repartir cuando vuelvas a subir.`);
    }
    wasAway.current = false;
    rememberSeen(character.id, now);
  }, [character, itemTemplates]); // no al volver la conexión, sino cuando llegan los datos nuevos

  useEffect(() => {
    api.getFullStats(character.id, token).then(setFullStats as any).catch((error) => console.error('No se pudieron cargar las estadísticas:', error));
  }, [character]);

  const myTurn = useMemo(() => {
    if (!combatState || socket.replay) return false; // lo que se está enseñando ya pasó: una tirada de salvación, un turno perdido
    const current = combatState.participants?.[combatState.turnIndex];
    return current?.character?.id === character.id;
  }, [combatState, character, socket.replay]);
  const { muted, toggleMuted } = useTurnAlert(myTurn);

  // En combate no se abre ninguno solo: taparía el turno
  const screen = tab === 'mapa' ? 'combate-mapa' : tab === 'habilidades' && myParticipant ? 'combate-acciones' : tab;
  useTutorial(screen, !!combatState || !!combatOutcome); // ni encima de cómo ha acabado

  // Luchando con el móvil, lo primero son los avisos, la vida y las pestañas: `UP_FRONT` pasa por delante de lo demás
  const front = myParticipant ? UP_FRONT : '';
  const lastEvent = events[0];

  // En pantallas anchas también sale junto al mapa: moverse y atacar sin cambiar de pestaña
  const skillsTab = (
    <SkillsTab
      resourceName={resourceName}
      presence={presence}
      myTurn={myTurn}
      acting={acting}
      combatState={combatState}
      character={character}
      skillTemplates={skillTemplates}
      klass={klass}
      masterId={campaign.masterId}
      targetId={targetId}
      onTargetChange={setTargetId}
      onUseSkill={(skillId: string, targetId: string) => {
        if (!combatState) return;
        const actor = combatState.participants.find((p: any) => p.character?.id === character.id);
        if (!actor) return;
        useSkill({ combatId: combatState.id, actorParticipantId: actor.id, skillId, targetParticipantId: targetId });
      }}
      onBasicAttack={(targetId: string) => {
        if (!combatState) return;
        const actor = combatState.participants.find((p: any) => p.character?.id === character.id);
        if (!actor) return;
        basicAttack({ combatId: combatState.id, actorParticipantId: actor.id, targetParticipantId: targetId });
      }}
      onGuard={(targetParticipantId?: string) => {
        if (combatState && myParticipant) guard({ combatId: combatState.id, actorParticipantId: myParticipant.id, targetParticipantId });
      }}
      onCheer={(targetParticipantId: string) => {
        if (combatState && myParticipant) socket.cheer({ combatId: combatState.id, actorParticipantId: myParticipant.id, targetParticipantId });
      }}
      healing={!myParticipant && !['PAUSED', 'FINISHED'].includes(campaign.status) && (
        <HealingPanel campaignId={campaign.id} character={character} members={campaign.members} npcs={campaign.npcs ?? []} characterHp={characterHp} skillTemplates={skillTemplates} klass={klass} token={token} onChanged={onCharacterChanged} />
      )}
      onEndTurn={() => combatState && endTurn(combatState)}
      token={token}
      onCharacterChanged={onCharacterChanged}
    />
  );

  const turnText = combatState && (myTurn ? '¡Tu turno!' : `Ronda ${combatState.round} · ${participantName(combatState.participants[combatState.turnIndex])}${isOffline(combatState.participants[combatState.turnIndex], presence, campaign.masterId) ? ' (sin conexión)' : ''}`);

  const chat = (
    <ChatPanel
      messages={messages}
      userId={decodeUserId(token)}
      rolls={diceRolls}
      channels={['GROUP', 'GLOBAL', 'COMBAT', 'MASTER_PRIVATE']}
      error={chatError}
      fill={chatAside}
      onLoadOlder={socket.hasOlderMessages ? () => socket.loadOlderMessages(campaign.id) : undefined}
      onSend={(channel, text) => sendMessage({ campaignId: campaign.id, channel, text, characterId: character.id })}
      onRoll={(command) => rollDice(command, 'all')}
    />
  );

  return (
    <HideEnemyHp.Provider value={!!campaign.hideEnemyHp}>
    <main className={`min-h-screen flex flex-col max-sm:pb-14 ${chatAside ? 'pr-80 2xl:pr-[26rem]' : ''}`}>
      {chatAside && (
        <aside aria-label="Chat" className="fixed inset-y-0 right-0 z-10 w-80 2xl:w-[26rem] flex flex-col p-4 bg-stone-900 border-l border-stone-700">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-lg text-gold-500">Chat</h2>
            <button type="button" onClick={() => foldChat(true)} className="btn-secondary px-2 py-1 text-xs">Pasar a pestaña</button>
          </div>
          {chat}
        </aside>
      )}
      {combatState && myParticipant && (
        <div className={`sm:hidden mx-4 my-3 space-y-2 ${front}`}>
          <p role="status" className={`px-3 py-2 rounded-sm text-sm font-mono ${myTurn ? 'bg-ember-500' : 'bg-stone-800 text-parchment-500'}`}>
            {myTurn ? '¡Tu turno!' : `Ronda ${combatState.round} · ${participantName(combatState.participants[combatState.turnIndex])}`}
          </p>
          {lastEvent && <a href="#historia" className="block truncate text-xs text-gold-500">📜 {lastEvent.resolution ? `${lastEvent.text} ${lastEvent.resolution}` : lastEvent.text}</a>}
        </div>
      )}
      {/* Luchando en el ordenador, en una sola fila y más bajo: lo que ocupe se lo quita al mapa */}
      <header className={`panel m-4 p-4 flex flex-wrap items-center justify-between gap-3 ${myParticipant ? 'lg:flex-nowrap lg:my-3 lg:py-2' : ''}`}>
        <div className="flex items-center gap-3 min-w-0">
          <CharacterPortrait character={character} className={`w-14 h-14 ${myParticipant ? 'lg:w-11 lg:h-11' : ''}`} />
          <div className="min-w-0">
            <h1 className={`text-2xl text-gold-500 break-words ${myParticipant ? 'lg:text-lg lg:leading-tight lg:truncate' : ''}`}>{character.name}</h1>
            {myParticipant && <p className={`hidden lg:block w-fit max-w-full truncate text-sm font-mono rounded-sm ${myTurn ? 'px-2 bg-ember-500' : 'text-parchment-500'}`}>{turnText}</p>}
            <div className={myParticipant ? 'lg:hidden' : ''}>
              <CharacterTitle character={character} />
              <MarkList marks={campaign?.marks} characterId={character.id} className="my-1" />
            </div>
            <p className={`text-xs font-mono text-parchment-700 ${myParticipant ? 'lg:hidden' : ''}`}>Nv.{character.level} · {localizeName(raceTemplates, character.raceId)} · {localizeName(classTemplates, character.classId)}{character.backgroundId && ` · ${localizeName(backgrounds, character.backgroundId)}`} · <span className="text-gold-500">{character.gold} oro</span></p>
          </div>
        </div>
        {/* En el móvil, una sola fila que se desliza: en tres se llevaban un tercio de la pantalla */}
        <div className={`flex flex-wrap items-center gap-3 max-sm:w-full max-sm:flex-nowrap max-sm:overflow-x-auto ${myParticipant ? 'lg:flex-nowrap lg:gap-2 lg:shrink-0' : ''}`}>
          {combatState && (
            <div className={`px-3 py-1 rounded-sm text-sm font-mono whitespace-nowrap ${myParticipant ? 'lg:hidden' : ''} ${myTurn ? 'bg-ember-500 shrink-0' : 'bg-stone-800 text-parchment-500'}`}>
              {turnText}
            </div>
          )}
          <VoiceButton />
          <TurnSoundButton muted={muted} onToggle={toggleMuted} />
          <HelpButtons id={screen} />
          <SessionButtons />
        </div>
      </header>

      <div className={front}><ConnectionNotice lost={connectionLost} /></div>
      <MasterTyping writing={socket.masterTyping} aboveTabs />
      <CampaignStatusNotice status={campaign.status} className="mx-4 mb-4" />
      <AbsentNotice campaign={campaign} presence={presence} className="mx-4 mb-4" />

      <CheckNotice className={front} checks={socket.checks} character={character} combatId={myParticipant && combatState?.id} error={socket.checkError} onClearError={socket.clearCheckError} onRoll={(checkId) => socket.sendCheck('roll_check', { checkId })} />

      <div className="contents lg:mx-4 lg:mb-4 lg:grid lg:grid-cols-3 lg:gap-3">
        <div data-tour="vitals" className={`mx-4 mb-4 grid grid-cols-2 gap-3 lg:m-0 lg:col-span-2 ${front}`}>
          {/* Al subir de nivel, la vida nueva llega antes que su máximo: nunca se enseña por encima */}
          <StatBar label="Vida" current={liveHp} max={Math.max(fullStats?.maxHp ?? 0, liveHp)} color="ember" />
          <StatBar label={resourceName} current={liveMp} max={Math.max(fullStats?.maxMp ?? 0, liveMp)} color="arcane" />
        </div>
        <div className="mx-4 mb-4 lg:m-0">
          {/* XP acumulada real (nunca se reinicia) frente al umbral del siguiente nivel — ver lib/stats.ts:cumulativeXpForLevel */}
          <StatBar
            label="Experiencia"
            current={character.experience}
            max={character.level >= 20 ? character.experience : cumulativeXpForLevel(character.level + 1)}
            color="gold"
          />
        </div>
      </div>

      {combatOutcome && !combatState && (
        <div className="mx-4 mb-4">
          <CombatOutcomeBanner outcome={combatOutcome} summary={combatSummary} entries={combatLog} participants={socket.lastParticipants} onClose={clearCombatOutcome} />
        </div>
      )}

      {shopNotice && <p role="status" className="mx-4 mb-4 text-sm text-parchment-300 bg-stone-900 border border-gold-500 rounded-sm px-3 py-2">{shopNotice}</p>}

      {combatState && !myParticipant && (
        <p role="status" className="mx-4 mb-4 text-sm text-gold-500 bg-gold-500/10 border border-gold-500 rounded-sm px-3 py-2">
          {character.name} no está en este combate. El máster puede meterte en él; si no, entrarás en el siguiente.
        </p>
      )}

      {gift && (
        <button role="status" onClick={() => setSeenGift(gift)} className="mx-4 mb-4 text-left text-sm text-arcane-400 bg-arcane-500/10 border border-arcane-500 rounded-sm px-3 py-2">
          🎁 {gift.from ? `${gift.from} te ha dado` : 'Has recibido'} {gift.itemName}{gift.quantity > 1 ? ` ×${gift.quantity}` : ''} (toca para cerrar)
        </button>
      )}

      {[[awayNotice, setAwayNotice] as const, [levelNotice, setLevelNotice] as const].map(([text, set], i) => text && (
        <button key={i} role="status" onClick={() => set(null)} className="mx-4 mb-4 text-left text-sm text-arcane-400 bg-arcane-500/10 border border-arcane-500 rounded-sm px-3 py-2">
          {text} (toca para cerrar)
        </button>
      ))}

      {shop && tab !== 'tienda' && (
        <div role="status" className="mx-4 mb-4 panel border-gold-500 p-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-parchment-300">Habéis llegado a una tienda: <span className="text-gold-500">{shop.name}</span></p>
          <button onClick={() => openTab('tienda')} className="btn-primary px-3 py-1 text-sm">Entrar</button>
        </div>
      )}

      {splitScene && (
        <p role="status" className="mx-4 mb-4 text-sm text-parchment-300 bg-stone-900 border border-stone-600 rounded-sm px-3 py-2">
          {ownScene ? `Os habéis separado: estás en «${ownScene}».` : `Os habéis separado: parte del grupo está en «${splitScene}».`} El canal del grupo solo llega a quienes están contigo.
          {fightElsewhere && ' Los demás están luchando; mientras, puedes seguir con lo tuyo.'}
        </p>
      )}

      {/* Luchando en el ordenador va al final, para que el mapa y los botones quepan sin bajar */}
      {myParticipant && lastEvent && <a href="#historia" className="hidden lg:block mx-4 mb-3 truncate text-sm text-gold-500">📜 {lastEvent.resolution ? `${lastEvent.text} ${lastEvent.resolution}` : lastEvent.text}</a>}
      <StoryPanel campaignId={campaign.id} campaignName={campaign.name} token={token} className={myParticipant ? 'lg:order-last' : ''} events={events} members={campaign.members} userId={decodeUserId(token)!} onVote={campaign.status === 'FINISHED' ? undefined : socket.voteEvent} onLoadOlder={socket.hasOlderEvents ? () => socket.loadOlderEvents(campaign.id) : undefined} />

      {/* En el móvil, en una fila fija abajo que se desliza: arriba quedaban lejos del pulgar y ocupaban tres */}
      <nav ref={tabBar} data-tour="player-tabs" aria-label="Secciones" className="mx-4 flex gap-1 border-b border-stone-700 text-sm font-mono flex-wrap max-sm:fixed max-sm:bottom-0 max-sm:inset-x-0 max-sm:z-30 max-sm:mx-0 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:bg-stone-950 max-sm:border-b-0 max-sm:border-t max-sm:pb-[env(safe-area-inset-bottom)]">
        {tabs.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => openTab(t)} className={`px-3 sm:px-4 py-2 max-sm:py-3 capitalize whitespace-nowrap ${tab === t ? 'text-gold-500 border-b-2 border-gold-500' : 'text-parchment-700'}`}>{t}{t === 'chat' && <UnreadBadge count={unreadMessages} />}{!combatState && t === 'nivel' && <PointsBadge count={character.unspentStatPoints + pendingProficiencies(character)} />}{!combatState && t === 'habilidades' && <PointsBadge count={character.skillPoints} />}</button>
        ))}
      </nav>

      <div ref={tabContent} className={`flex-1 m-4 scroll-mt-2 panel p-4 sm:p-6 flex flex-col ${combatState && tab === 'mapa' ? 'lg:mt-2 lg:p-4 lg:grid lg:grid-cols-2 lg:gap-x-6 lg:content-start lg:grid-rows-[auto_auto_auto_1fr]' : ''} ${front}`}>
        {combatState && (tab === 'habilidades' || tab === 'mapa') && (
          <div className={`min-w-0 space-y-3 mb-4 empty:hidden ${tab === 'mapa' ? 'lg:col-start-2 lg:-order-2' : ''}`}>
            {myParticipant && <TutorialOffer id={screen} />}
            {myParticipant && <TerrainChangeNotice key={combatState.id} combatState={combatState} />}
            {combatError && (
              <button onClick={clearCombatError} className="block w-full text-left text-sm text-ember-400 bg-ember-600/10 border border-ember-600 rounded-sm px-3 py-2">
                {combatError} (toca para cerrar)
              </button>
            )}
            {combatState.pvp && (
              <p className="text-sm text-gold-500 border border-gold-600 rounded-sm px-3 py-2">
                Combate entre jugadores{myParticipant?.team && combatState.pvp.mode === 'teams' ? ` · vas en el equipo ${myParticipant.team}` : ''}: {describePvp(combatState.pvp)}.
              </p>
            )}
          </div>
        )}
        {/* En tu turno, con el móvil, primero lo que puedes hacer y luego lo que ha pasado */}
        {combatState && (tab === 'habilidades' || tab === 'mapa') && (
          <div className={`min-w-0 space-y-3 mb-4 empty:hidden ${tab === 'mapa' ? 'lg:col-start-2' : myTurn ? `${LAST} max-sm:mt-4` : ''}`}>
            <CombatCountdown combatState={combatState} />
            <CombatNow entries={combatLog} participants={combatState.participants} current={combatState.participants[combatState.turnIndex]} me={myParticipant} replay={socket.replay} onSkip={socket.skipReplay} />
            {!myTurn && !socket.replay && <OfflineTurnNotice current={combatState.participants[combatState.turnIndex]} participants={combatState.participants} presence={presence} masterId={campaign.masterId} />}
          </div>
        )}
        {myParticipant && tab === 'mapa' && <div className={`hidden lg:block min-w-0 mb-4 lg:col-start-2 ${myTurn ? 'lg:-order-1' : ''}`}>{skillsTab}</div>}
        {combatState && (tab === 'habilidades' || tab === 'mapa') && (
          <fieldset disabled={acting} className={`min-w-0 space-y-3 mb-4 empty:hidden ${tab === 'mapa' ? `${LAST} max-sm:mt-4 max-sm:mb-0 lg:col-start-2` : myTurn ? LAST : ''}`}>
            {myTurn && myParticipant && !combatState.pvp && <RetreatControl me={myParticipant} participants={combatState.participants} onRetreat={() => socket.retreat({ combatId: combatState.id, participantId: myParticipant.id })} />}
            <CombatObjectives objectives={combatState.objectives} actor={myTurn ? myParticipant : null} onAttempt={(objectiveId) => socket.attemptObjective({ combatId: combatState.id, actorParticipantId: myParticipant!.id, objectiveId })} />
            <CombatFeed entries={combatLog} participants={combatState.participants} me={myParticipant} />
          </fieldset>
        )}
        {tab === 'personaje' && (
          <div className="space-y-6">
            <StatsTab character={character} fullStats={fullStats} background={backgrounds.find((b) => b.id === character.backgroundId)} />
            <PartyPanel members={campaign.members} marks={campaign.marks} ownCharacterId={character.id} characterHp={characterHp} presence={presence} classTemplates={classTemplates} />
          </div>
        )}
        {tab === 'inventario' && <InventoryTab campaignId={campaign.id} canTrade={canTrade} character={character} maxVitals={fullStats} characterHp={characterHp} token={token} itemTemplates={itemTemplates} combatState={combatState} members={campaign.members ?? []} npcs={campaign.npcs ?? []} onChanged={onCharacterChanged} />}
        {tab === 'tienda' && shop && <ShopPanel shop={shop} campaignId={campaign.id} character={character} itemTemplates={itemTemplates} token={token} onChanged={onCharacterChanged} />}
        {tab === 'fabricar' && canTrade && <CraftingPanel campaignId={campaign.id} character={character} itemTemplates={itemTemplates} token={token} onChanged={onCharacterChanged} />}
        {tab === 'habilidades' && skillsTab}
        {tab === 'nivel' && <LevelPanel character={character} inCombat={!!myParticipant} token={token} onChanged={onCharacterChanged} />}
        {tab === 'notas' && (
          <div className="grid lg:grid-cols-2 gap-6">
            <section>
              <h2 className="text-parchment-300 mb-3">Solo para ti</h2>
              <NotesPanel notes={notes} hint="Nombres, pistas, deudas, planes… Lo que no quieras olvidar de esta partida." />
            </section>
            <section>
              <h2 className="text-parchment-300 mb-3">Cuaderno del grupo</h2>
              <GroupNotes campaignId={campaign.id} userId={decodeUserId(token)} changedAt={socket.groupNotesChangedAt} token={token} />
            </section>
          </div>
        )}
        {tab === 'misiones' && (
          <QuestsTab quests={campaign.quests ?? []} itemTemplates={itemTemplates} />
        )}
        {tab === 'mundo' && (
          <div className="space-y-3">
            {campaign.position && <p className="text-parchment-300">Estáis <strong className="text-gold-500 font-normal">{whereText(campaign.position)}</strong>. <span className="text-parchment-500">Es el {campaign.date}.</span></p>}
            {campaign.position?.about && <p className="text-sm text-parchment-500">{campaign.position.about}</p>}
            {campaign.position?.placeId && <PlaceSites placeId={campaign.position.placeId} title="Qué hay aquí" />}
            {campaign.position && <WorldMap position={campaign.position} places={places} />}
            {campaign.position && <p className="text-xs text-parchment-700">Toca un lugar para saber qué hay.</p>}
            <ChronicleTab campaignId={campaign.id} asks={`${campaign.chronicleSize} ${campaign.branchId} ${campaign.position?.text}`} token={token} />
          </div>
        )}
        {tab === 'chat' && !chatAside && (
          <>
            {isWide && <button type="button" onClick={() => foldChat(false)} className="self-end mb-3 btn-secondary px-3 py-1 text-xs">Tenerlo siempre a la derecha</button>}
            {chat}
          </>
        )}
        {/* En pantallas anchas, el mapa a un lado y lo que pasa al otro: así se ven a la vez */}
        {tab === 'mapa' && combatState && (
          <div className="min-w-0 lg:col-start-1 lg:row-start-1 lg:row-span-4"><MapTab isMyTurn={myTurn} combatState={combatState} characterId={character.id} presence={presence} masterId={campaign.masterId} acting={acting} changes={socket.lastChanges} moveParticipant={socket.move} targetId={targetId} onTargetChange={setTargetId} /></div>
        )}
      </div>
    </main>
    </HideEnemyHp.Provider>
  );
}

const CHAT_FOLDED_KEY = 'rpg_chat_folded';

/** En el móvil, por delante de lo que no lo lleve */
const UP_FRONT = 'max-sm:-order-1';

/** En el móvil, por detrás */
const LAST = 'max-sm:order-last';

/** Quita un aviso pasado un rato, por si nadie lo toca */
function useAutoClear(notice: unknown, clear: () => void) {
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(clear, 15000);
    return () => clearTimeout(timer);
  }, [notice]);
}

function QuestsTab({ quests, itemTemplates }: { quests: any[]; itemTemplates: any[] }) {
  const pending = quests.filter((q) => !q.completed);
  const done = quests.filter((q) => q.completed);
  const list = (some: any[]) => (
    <ul className="space-y-2">
      {some.map((q) => (
        <li key={q.id} className="border border-stone-700 rounded-sm p-3">
          <p className={q.completed ? 'line-through text-parchment-700' : 'text-parchment-100'}>{q.title}</p>
          {q.description && <p className="text-xs text-parchment-700">{q.description}</p>}
          {questReward(q, itemTemplates) && <p className="text-xs text-arcane-400 mt-1">{questReward(q, itemTemplates)} {q.rewardGranted ? 'ya entregada' : 'al completar'}</p>}
        </li>
      ))}
    </ul>
  );
  return (
    <div data-tour="quests" className="space-y-3 text-sm text-parchment-500">
      {pending.length > 0 ? list(pending) : <p className="text-parchment-700">No tenéis misiones pendientes.</p>}
      {pending.some((q) => questReward(q, itemTemplates)) && <p className="text-xs text-parchment-700">La recompensa la recibe quien esté conectado al completarla, o se haya ido hace menos de un minuto.</p>}
      {done.length > 0 && <Fold title="Completadas" count={done.length}>{list(done)}</Fold>}
    </div>
  );
}

function itemTooltip(def: any, statusTemplates: any[]): string {
  if (!def) return '';
  return [def.name, def.description, formatItemStatsMultiline(def, statusTemplates)].filter(Boolean).join('\n');
}

function InventoryTab({ campaignId, canTrade, character, maxVitals, characterHp, token, itemTemplates, combatState, members, npcs, onChanged }: { campaignId: string; canTrade: boolean; character: any; maxVitals: { maxHp: number; maxMp: number } | null; characterHp: Record<string, { currentHp: number }>; token: string; itemTemplates: any[]; combatState: any; members: any[]; npcs: any[]; onChanged: () => void }) {
  const [statusTemplates, setStatusTemplates] = useState<any[]>([]);
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [openActions, setOpenActions] = useState<string | null>(null);
  const [detailed, setDetailed] = useState<string | null>(null);
  const { run, busy, notice } = useAction(onChanged);
  const klass = useCatalog('classes').find((c) => c.id === character.classId);
  // Con el grupo separado, solo quien está en la misma escena
  const scene = members.find((m: any) => m.character?.id === character.id)?.scene ?? null;
  const companions = members.filter((m: any) => m.character && m.character.id !== character.id && (m.scene ?? null) === scene).map((m: any) => m.character);
  const fighters = npcs.filter((npc) => npc.currentHp !== null); // también se les puede curar
  const items = character.inventory ?? [];

  // En combate, usar un objeto o cambiar de equipo es la acción secundaria del turno propio
  const me = combatState?.participants.find((p: any) => p.character?.id === character.id);
  const itemsBanned = !!me && combatState.pvp?.allowItems === false;
  const blocked = !me ? null
    : combatState.participants[combatState.turnIndex]?.id !== me.id ? 'Podrás usar objetos o cambiar de equipo cuando te toque.'
    : me.usedSecondaryAction ? 'Ya has usado tu acción secundaria en este turno.'
    : null;
  const equippedItems = items.filter((i: any) => i.equippedSlot !== null);
  const restItems = items.filter((i: any) => i.equippedSlot === null);

  useEffect(() => {
    api.getContent('status_effects').then(setStatusTemplates as any);
  }, []);

  const toggleEquip = (item: any, def: any) =>
    run(() => api.equipItem(character.id, item.id, item.equippedSlot ? null : slotFor(def.equipable.slot, items), token));
  const use = (item: any, targetId?: string) => run(() => api.useItem(character.id, item.id, token, targetId));

  /** Objetivos posibles de un consumible, o null si no hay que elegir. Con `far` sale, pero hay que acercarse */
  function targetOptions(def: any): { id: string; name: string; far?: boolean }[] | null {
    if (def?.usable?.target === 'enemy') {
      return (combatState?.participants ?? [])
        .filter((p: any) => me && !sameSide(me, p) && isStanding(p))
        .map((p: any) => ({ id: participantEntity(p)!.id, name: participantName(p) }));
    }
    if (def?.usable?.target === 'ally') {
      const allies = combatState && me
        ? combatState.participants
          .filter((p: any) => p.id !== me.id && sameSide(me, p) && isStanding(p) && (p.character || (p.npc && def.usable.effect !== 'restore_mana')))
          .map((p: any) => ({ id: participantEntity(p)!.id, name: participantName(p), far: distanceBetween(me, p) > 1 }))
        : [...companions, ...(def.usable.effect === 'restore_mana' ? [] : fighters)].filter((c: any) => c.currentHp > 0).map((c: any) => ({ id: c.id, name: c.name }));
      return allies.length > 0 ? [{ id: character.id, name: 'Para ti' }, ...allies] : null;
    }
    if (def?.usable?.target === 'fallen_ally') {
      const allies = combatState ? combatState.participants.filter((p: any) => me && sameSide(me, p)).map((p: any) => p.character ?? p.npc) : [...companions, ...fighters];
      return allies.filter((c: any) => c && c.id !== character.id && c.currentHp <= 0).map((c: any) => ({ id: c.id, name: c.name }));
    }
    return null;
  }

  /** Cómo está quien recibiría el objeto, con lo que se sabe en esta pantalla */
  function patientOf(id: string) {
    const fighter = combatState?.participants.find((p: any) => participantEntity(p)?.id === id);
    const now: any = fighter && participantEntity(fighter);
    const statusIds = fighter?.statuses?.map((s: any) => s.id);
    if (id === character.id) {
      return { name: null, hp: now?.currentHp ?? characterHp[id]?.currentHp ?? character.currentHp, mp: now?.currentMp ?? character.currentMp, maxHp: maxVitals?.maxHp, maxMp: maxVitals?.maxMp, statusIds: statusIds ?? character.statusEffects?.map((s: any) => s.statusId) };
    }
    const mate = members.find((m: any) => m.character?.id === id)?.character ?? npcs.find((npc) => npc.id === id);
    if (!mate) return null;
    return { name: mate.name, hp: now?.currentHp ?? characterHp[id]?.currentHp ?? mate.currentHp, mp: now?.currentMp ?? mate.currentMp, maxHp: mate.maxHp, maxMp: mate.maxMp, statusIds: statusIds ?? mate.statusEffects?.map((s: any) => s.statusId) };
  }

  function Row(item: any) {
    const def = itemDefinition(item, itemTemplates);
    const name = def?.name ?? item.itemId;
    const equipable = !!(def?.equipable);
    const usable = !!(def?.usable);
    const isEquipped = item.equippedSlot !== null;
    const showMore = detailed === item.id;
    const options = usable ? targetOptions(def) : null;
    const targetId = options?.find((o) => o.id === targets[item.id] && !o.far)?.id ?? options?.[0]?.id;
    const useless = usable ? uselessNow(def.usable, !!me, options ? patientOf(targetId ?? '') : patientOf(character.id), statusTemplates) : null;

    return (
      <li key={item.id} className="border border-stone-700 rounded-sm p-3" title={itemTooltip(def, statusTemplates)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex-1 basis-48">
            {isEquipped && <p className="text-xs text-gold-500">{slotName(item.equippedSlot)}</p>}
            <button type="button" onClick={() => setDetailed(showMore ? null : item.id)} aria-expanded={showMore} className="text-left text-parchment-100">
              {name} {item.quantity > 1 ? `×${item.quantity}` : ''} <span aria-hidden className="text-xs text-parchment-700">{showMore ? '▼' : '▶'}</span>
            </button>
            <ItemStatsLine def={def} statusTemplates={statusTemplates} />
            {heavyWarning(def, klass) && <p className="text-xs text-gold-500">⚠ {isEquipped || showMore ? heavyWarning(def, klass) : 'Pesa demasiado para tu clase'}</p>}
            {showMore && def?.description && <p className="text-xs text-parchment-700">{def.description}</p>}
            {showMore && !isEquipped && <CraftingUse itemId={item.itemId} itemTemplates={itemTemplates} />}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {equipable && (
              <button onClick={() => toggleEquip(item, def)} disabled={busy || !!blocked} className={`${isEquipped ? 'btn-secondary' : 'btn-primary'} px-2 py-1 disabled:opacity-40`}>
                {isEquipped ? 'Desequipar' : 'Equipar'}
              </button>
            )}
            {options && (
              <select
                aria-label={`Objetivo de ${name}`}
                value={targetId ?? ''}
                onChange={(e) => setTargets({ ...targets, [item.id]: e.target.value })}
                disabled={options.length === 0}
                className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1"
              >
                {options.length === 0 && <option value="">Sin objetivo</option>}
                {options.map((o) => <option key={o.id} value={o.id} disabled={o.far}>{o.name}{o.far && ' (acércate)'}</option>)}
              </select>
            )}
            {usable && (
              <button onClick={() => use(item, targetId)} disabled={busy || !!blocked || itemsBanned || !!useless || options?.length === 0} className="btn-secondary px-2 py-1 disabled:opacity-40">Usar</button>
            )}
            {canTrade && (
              <button onClick={() => setOpenActions(openActions === item.id ? null : item.id)} aria-expanded={openActions === item.id} aria-label={`Dar o tirar ${name}`} className="btn-secondary px-2 py-1">Dar / tirar</button>
            )}
          </div>
        </div>
        {useless && !blocked && !itemsBanned && <p className="mt-1 text-right text-xs text-parchment-700">{useless}</p>}
        {canTrade && openActions === item.id && (
          <ItemActions
            name={name}
            owned={item.quantity}
            isEquipped={isEquipped}
            companions={companions}
            busy={busy}
            onGive={(toCharacterId, quantity) => run(() => api.giveItem(campaignId, { inventoryItemId: item.id, toCharacterId, quantity }, token))}
            onDiscard={(quantity) => run(() => api.discardItem(character.id, item.id, quantity, token))}
          />
        )}
      </li>
    );
  }

  const usable = restItems.map((item: any) => itemDefinition(item, itemTemplates)).find((def: any) => def?.usable);
  const firstUsableGroup = usable && itemGroup(usable);
  const freeSlots = EQUIPMENT_SLOTS.filter((slot) => !items.some((i: any) => i.equippedSlot === slot.key));

  const equipment = (
    <div key="equipment" data-tour="equipment">
      <p className="text-sm text-parchment-500 mb-2">Equipamiento ({equippedItems.length}/{EQUIPMENT_SLOTS.length} huecos)</p>
      <ul className="grid gap-2 lg:grid-cols-2">
        {EQUIPMENT_SLOTS.map((slot) => equippedItems.find((i: any) => i.equippedSlot === slot.key)).filter(Boolean).map((item) => Row(item))}
      </ul>
      {freeSlots.length > 0 && <p className="text-xs text-parchment-700 mt-2">Libres: {freeSlots.map((slot) => slot.name).join(', ')}.</p>}
    </div>
  );

  // Con la mochila llena, solo queda abierto lo que se usa: lo demás se busca por su hueco
  const backpack = (
    <div key="backpack" data-tour="backpack">
      <p className="text-sm text-parchment-500 mb-2">Mochila ({restItems.length})</p>
      {restItems.length === 0 && <p className="text-xs text-parchment-700">Nada más en la mochila.</p>}
      <div className="space-y-2">
        {groupItems(restItems, (item: any) => itemDefinition(item, itemTemplates)).map(([group, entries]) => (
          <Fold key={group} title={group} count={entries.length} open={restItems.length <= SHORT_LIST || group === firstUsableGroup}>
            <ul className="grid gap-2 lg:grid-cols-2">{entries.map((item: any) => Row(item))}</ul>
          </Fold>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {notice}
      {me && (
        <p className="text-xs text-gold-500 border border-gold-500 rounded-sm px-3 py-2">
          {blocked ?? (itemsBanned ? 'En este combate no se pueden usar objetos. Cambiar de equipo gasta tu acción secundaria de este turno.' : 'Usar un objeto o cambiar de equipo gasta tu acción secundaria de este turno.')}
        </p>
      )}
      {canTrade && <GiveGold gold={character.gold} companions={companions} busy={busy} onGive={(toCharacterId, amount) => run(() => api.giveGold(campaignId, { toCharacterId, amount }, token))} />}
      {/* Luchando se viene a por una poción, no a mirar lo puesto */}
      {me ? [backpack, equipment] : [equipment, backpack]}
    </div>
  );
}

function LevelPanel({ character, inCombat, token, onChanged }: { character: any; inCombat: boolean; token: string; onChanged: () => void }) {
  const stats: [string, string][] = [
    ['str', 'FUE'], ['dex', 'DES'], ['con', 'CON'], ['int', 'INT'], ['wis', 'SAB'], ['cha', 'CAR'], ['spd', 'VEL'],
  ];

  const [error, setError] = useState<string | null>(null);
  const { run, busy, notice } = useAction(onChanged);

  function resetPoints() {
    if (!confirm('¿Reiniciar tus puntos? Tus atributos y habilidades vuelven a como estaban sin gastar ninguno, y podrás repartirlos otra vez.')) return;
    run(() => api.resetPoints(character.id, token));
  }

  async function allocate(stat: string) {
    setError(null);
    try {
      await api.allocateStat(character.id, stat, 1, token);
      onChanged();
    } catch (err: any) {
      setError(err.message || 'No se pudo repartir el punto.');
    }
  }

  return (
    <div className="space-y-6">
      <div data-tour="stat-points">
        <p className="text-parchment-300 mb-1">Nivel {character.level} <span className="text-parchment-700 text-sm">(máximo 20)</span></p>
        <p className="text-xs text-parchment-700 mb-3">
          {character.unspentStatPoints > 0
            ? `Tienes ${character.unspentStatPoints} ${character.unspentStatPoints === 1 ? 'punto' : 'puntos'} de atributo sin repartir${inCombat ? '. Podrás repartirlos cuando acabe el combate.' : ''}`
            : 'No tienes puntos de atributo pendientes ahora mismo — se ganan al subir de nivel.'}
        </p>
        {error && <p className="text-ember-400 text-sm mb-3">{error}</p>}
        <div className="grid grid-cols-4 gap-2">
          {stats.map(([key, label]) => (
            <div key={key} className="bg-stone-800 border border-stone-700 rounded-sm p-2 text-center">
              <p className="text-[10px] text-parchment-700">{label}</p>
              <p className="font-mono text-sm mb-1">{character[key]}</p>
              <button
                disabled={inCombat || character.unspentStatPoints <= 0}
                onClick={() => allocate(key)}
                className="w-6 h-6 rounded-sm border border-gold-500 text-gold-500 text-xs disabled:opacity-30"
              >+</button>
            </div>
          ))}
        </div>
      </div>

      <LearnProficiency character={character} token={token} onChanged={onChanged} />

      <div data-tour="point-history" className="bg-stone-800 border border-stone-700 rounded-sm p-4">
        <p className="text-parchment-300 mb-1">Qué elegiste en cada nivel</p>
        <p className="text-xs text-parchment-700 mb-3">Se gastan primero los puntos del nivel más bajo. Si bajas de nivel, pierdes solo lo de los niveles perdidos.</p>
        <PointHistory characterId={character.id} token={token} version={`${character.level}-${character.unspentStatPoints}-${character.skillPoints}`} />
        {character.level > 1 && (
          <div className="mt-4 space-y-2">
            <button onClick={resetPoints} disabled={inCombat || busy} className="btn-secondary text-sm disabled:opacity-40">Reiniciar mis puntos</button>
            <p className="text-xs text-parchment-700">Recuperas todos los puntos gastados para repartirlos de nuevo. Hace falta tener la vida y el recurso al máximo y estar fuera de combate.</p>
            {notice}
          </div>
        )}
      </div>
    </div>
  );
}

function StatsTab({ character, fullStats, background }: { character: Character; background?: EdgeSource & { description?: string }; fullStats: { base: any; bonus: any; effective: any; critChance?: number; movement?: number; isBurdened?: boolean } | null }) {
  const rows: [string, keyof typeof character][] = [
    ['FUE', 'str'], ['DES', 'dex'], ['CON', 'con'],
    ['INT', 'int'], ['SAB', 'wis'], ['CAR', 'cha'], ['VEL', 'spd'],
  ];

  const missing = missingTraits(useCustomization(), character.traitIds);

  return (
    <div className="space-y-4">
      {missing && <p className="text-sm text-gold-500 border border-gold-600 rounded-sm p-2">A {character.name} le falta elegir {missing}. Dan ventaja o desventaja en las tiradas: se eligen en el lobby, en «Personalizar».</p>}
      <CharacterBio character={character} />
      {background && <p className="text-sm text-parchment-500"><span className="text-gold-500">{background.name}.</span> {background.description} <EdgeList source={background} /></p>}
      <div data-tour="stats" className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-4 font-mono">
        {rows.map(([label, key]) => {
          const base = fullStats?.base?.[key] ?? (character as any)[key];
          const bonus = fullStats?.bonus?.[key] ?? 0;
          const effective = fullStats?.effective?.[key] ?? base;
          const mod = abilityModifier(effective);
          return (
            <div key={label} className="text-center bg-stone-800 rounded-sm py-3 border border-stone-700">
              <p className="text-parchment-700 text-xs">{label}</p>
              <p className="text-2xl text-parchment-100">
                {base}{bonus !== 0 && <span className="text-arcane-400 text-base"> {formatModifier(bonus)}</span>}
              </p>
              <p className="text-[10px] text-parchment-700">mod. {formatModifier(mod)}</p>
            </div>
          );
        })}
      </div>
      <section data-tour="proficiencies">
        <h3 className="text-parchment-300 mb-1">Pericias</h3>
        <p className="text-xs text-parchment-700 mb-2">Lo que sumas cuando el máster te pide una tirada. Con ventaja tiras dos dados y cuenta el mejor; con desventaja, el peor. Salen de tu trasfondo, de tus rasgos y de las que ganas a nivel 5, 10 y 15.</p>
        <ProficiencySheet character={character} stats={fullStats?.effective} />
      </section>
      {fullStats?.movement !== undefined && (
        <p className="text-sm text-parchment-500">
          Movimiento en combate: <span className="text-gold-500 font-mono">{fullStats.movement}</span> {fullStats.movement === 1 ? 'casilla' : 'casillas'} por turno, según tu Velocidad y tu clase.
          {fullStats.isBurdened && <span className="block text-gold-500">⚠ Llevas algo pesado y tu clase no está hecha a ello: {BURDEN_TEXT}. Ya está descontado.</span>}
        </p>
      )}
      {fullStats?.critChance !== undefined && (
        <p className="text-sm text-parchment-500">
          Golpe crítico: <span className="text-gold-500 font-mono">{fullStats.critChance.toLocaleString('es', { maximumFractionDigits: 1 })} %</span> de probabilidad al acertar, según tu Destreza. Un 20 natural siempre lo es. Un crítico hace un 50 % más de daño.
        </p>
      )}
    </div>
  );
}

function SkillsTab({ resourceName, presence, myTurn, acting, combatState, character, skillTemplates, klass, masterId, targetId, onTargetChange, onUseSkill, onBasicAttack, onGuard, onCheer, healing, onEndTurn, token, onCharacterChanged }: any) {
  const [statusTemplates, setStatusTemplates] = useState<any[]>([]);
  useEffect(() => {
    api.getContent('status_effects').then(setStatusTemplates as any).catch(() => {});
  }, []);

  const ground = useGround(combatState?.terrain, combatState?.floor);
  const [friendlyFire, setFriendlyFire] = useState<FriendlyFire | null>(null);
  const [areaPreview, setAreaPreview] = useState<{ skillId: string; targetId: string } | null>(null);
  const healthOf = useHealthText();
  // Si acaba el turno con la confirmación abierta, ya no hay nada que confirmar
  useEffect(() => {
    if (!myTurn) {
      setFriendlyFire(null);
      setAreaPreview(null);
    }
  }, [myTurn]);

  const skillTree = <SkillTree characterId={character.id} token={token} version={`${character.level}-${character.skillPoints}`} onSkillChosen={onCharacterChanged} />;

  if (!combatState) {
    return (
      <div className="space-y-4">
        <p className="text-parchment-500 text-sm text-center">Fuera de combate. Puedes revisar y mejorar tus habilidades.</p>
        {healing}
        {skillTree}
      </div>
    );
  }

  const myParticipant = combatState.participants.find((p: any) => p.character?.id === character.id);
  if (!myParticipant) {
    return (
      <div className="space-y-4">
        <p className="text-parchment-500 text-sm text-center">No estás en este combate. Mientras tanto, puedes revisar y mejorar tus habilidades.</p>
        {healing}
        {skillTree}
      </div>
    );
  }

  const actionAvailable = myTurn && myParticipant && !myParticipant.usedMainAction;

  // Aplicar rankBonuses a las habilidades aprendidas
  function applyRankBonuses(skill: any, rank: number) {
    return { ...skillAtRank(skill, rank), currentRank: rank, maxRank: skill.maxRank || 10 };
  }

  const learnedSkills = (character.learnedSkills ?? [])
    .map((ls: any) => {
      const template = skillTemplates.find((s: any) => s.id === ls.skillId);
      return template ? applyRankBonuses(template, ls.rank || 1) : null;
    })
    .filter(Boolean);

  // Mismo criterio que skillTarget() en el backend (combat.skills.ts)
  const targetOf = (s: any) => s.target ?? (s.damageSource ? 'enemy' : 'self');
  const attackSkills = learnedSkills.filter((s: any) => targetOf(s) === 'enemy');
  const allySkills = learnedSkills.filter((s: any) => targetOf(s) === 'ally');
  const selfSkills = learnedSkills.filter((s: any) => targetOf(s) === 'self');
  // Sobre un caído solo sirven las que reaniman, y esas no sirven con quien sigue en pie
  const revives = (s: any) => s.effects?.some((e: any) => e.type === 'revive') ?? false;
  const supportSkills = (p: any, skills: any[]) => skills.filter((s: any) => revives(s) !== isStanding(p));
  // Miedo y similares: quitan el ataque, no el turno
  const attackBlock = myParticipant?.statuses?.find((s: any) => statusTemplates.find((t) => t.id === s.id)?.numericEffect?.type === 'cannot_use_main_action');
  const ownSkills = supportSkills(myParticipant, [...selfSkills, ...allySkills]);
  // A un caído solo se le puede elegir para reanimarlo
  const targets = sortTargets(myParticipant, combatState.participants)
    .filter((p) => isStanding(p) || (p.character && sameSide(myParticipant, p) && supportSkills(p, allySkills).length > 0));
  // Si el elegido ha caído o aún no hay ninguno, el enemigo más cercano; nunca un aliado sin haberlo elegido
  const target = targets.find((p) => p.id === targetId) ?? targets.find((p) => !sameSide(myParticipant, p));

  const previewSkill = learnedSkills.find((s: any) => s.id === areaPreview?.skillId);
  const previewTarget = targets.find((p) => p.id === areaPreview?.targetId && isStanding(p)); // si cae mientras lo piensa, se cierra

  const guardian = guardianOf(myParticipant, combatState.participants);
  const isMate = !!target && sameSide(myParticipant, target);

  function attack(actionName: string, victim: CombatParticipant, act: () => void) {
    if (sameSide(myParticipant, victim)) setFriendlyFire({ targetName: participantName(victim), actionName, attack: act });
    else act();
  }

  function renderSkillButton(skill: any, target: CombatParticipant) {
    const affordable = (myParticipant?.character?.currentMp ?? character.currentMp) >= (skill.cost ?? 0);
    const requiredLevel = skillRequiredLevel(klass, skill.id);
    const locked = character.level < requiredLevel; // aprendida antes de bajar de nivel
    const rankDisplay = skill.currentRank > 1 ? ` Rango ${skill.currentRank}` : '';

    // Construir descripción detallada con stats
    let detailedDesc = (skill.description ?? 'Sin descripción.') + '\n\n';
    for (const [label, value] of rankStats(skill, skill.currentRank)) detailedDesc += `${label}: ${label === 'Coste' && skill.cost ? `${value} de ${resourceName}` : value}\n`;
    if (skill.currentRank && skill.maxRank) {
      detailedDesc += `\n[${skill.currentRank}/${skill.maxRank}]`;
    }

    const hasRadius = typeof skill.area === 'number';
    const others = hasRadius ? alsoStruck(myParticipant, target, skill.area, combatState.participants, ground) : [];

    return (
      <SkillTooltip key={skill.id} description={detailedDesc}>
        <button
          disabled={!actionAvailable || !affordable || locked}
          onClick={() => {
            const use = () => onUseSkill(skill.id, target.id);
            if (hasRadius) setAreaPreview({ skillId: skill.id, targetId: target.id });
            else if (targetOf(skill) === 'enemy') attack(skill.name, target, use);
            else use();
          }}
          className="btn-secondary text-xs disabled:opacity-40"
        >
          {locked && '🔒 '}{skill.name}{rankDisplay} {locked ? `(nivel ${requiredLevel})` : skill.cost !== undefined ? `(${skill.cost === 0 ? 'Gratis' : `${skill.cost} ${resourceName}`})` : ''}
          {skillWarnings(skill).map((w) => <span key={w} className={w.startsWith('−') ? 'text-ember-400' : 'text-arcane-400'}> · {w}</span>)}
          {hasRadius && <span className="text-arcane-400"> · {others.length > 0 ? `también a ${shortList(others.map(participantName))}` : 'a nadie más'}</span>}
        </button>
      </SkillTooltip>
    );
  }

  return (
    <div className="space-y-4">
      {myParticipant && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ActionTracker
            usedMainAction={myParticipant.usedMainAction}
            usedSecondaryAction={myParticipant.usedSecondaryAction}
            movementLeft={myParticipant.movementLeft}
          />
          {myTurn && <button data-tour="end-turn" disabled={acting} onClick={onEndTurn} className="btn-primary text-sm">Terminar turno</button>}
        </div>
      )}

      <p className="text-sm text-parchment-500">
        {myParticipant?.character.currentHp <= 0
          ? combatState.pvp?.mode === 'ffa' ? 'Has caído.' : `Has caído. Un aliado puede reanimarte. ${deathSaveText(myParticipant) ?? ''}`
          : !myTurn
          ? `Turno de ${participantName(combatState.participants[combatState.turnIndex])}${isOffline(combatState.participants[combatState.turnIndex], presence, masterId) ? ' (sin conexión)' : ''}. Espera al tuyo…`
          : attackBlock && myParticipant?.usedMainAction
          ? `${attackBlock.name}: este turno no puedes atacar ni usar habilidades, pero sí moverte y usar un objeto.`
          : myParticipant?.usedMainAction
          ? 'Ya has actuado este turno — termina el turno cuando quieras.'
          : `Elige un objetivo: ataque básico (gratis) o una habilidad${learnedSkills.some((s: any) => s.cost > 0) ? ` (gasta ${resourceName})` : ''}. Te acercas solo si te llega el movimiento. Un enemigo en diagonal está a 2 casillas.`}
      </p>
      {guardian && <p className="text-sm text-arcane-400">{participantName(guardian)} te protege mientras siga a tu lado.</p>}
      {/* Mientras el servidor contesta, apagado todo a la vez: lo pulsado ahora no se enviaría */}
      <fieldset disabled={acting} className="min-w-0 space-y-4">
        {isOut(myParticipant) && <CheerControls actor={myParticipant} participants={combatState.participants} round={combatState.round} onCheer={onCheer} />}
        <div data-tour="combat-target" className="space-y-4 empty:hidden">
          {targets.length > 0 && <TargetSelect actor={myParticipant} targets={targets} value={target?.id ?? ''} ground={ground} onChange={onTargetChange} />}
          {target && (
            <div className={`border rounded-sm p-3 space-y-3 ${isMate ? 'border-arcane-600' : 'border-stone-700'}`}>
              <p className="text-sm text-parchment-300">
                <ParticipantIcon participant={target} className={`inline w-6 h-6 mr-2 align-text-bottom ${sideColor(target)}`} />
                {participantName(target)}{isOffline(target, presence) && ' (sin conexión)'} ({healthOf(target)})
                <span className="text-parchment-700"> · a {distanceBetween(myParticipant, target)} {distanceBetween(myParticipant, target) === 1 ? 'casilla' : 'casillas'}{!canSee(ground, myParticipant, target) && ', con algo en medio que corta los disparos'}</span>
                <StatusList statuses={target.statuses} />
              </p>
              {isMate && supportSkills(target, allySkills).length > 0 && (
                <div className="flex flex-wrap gap-2">{supportSkills(target, allySkills).map((skill: any) => renderSkillButton(skill, target))}</div>
              )}
              {isStanding(target) && (
                <>
                  {isMate && <p className="text-xs text-ember-400">Atacarle, aunque es de tu bando (te pedirá confirmación):</p>}
                  <div className="flex flex-wrap gap-2">
                    <button disabled={!actionAvailable} onClick={() => attack('Ataque básico', target, () => onBasicAttack(target.id))} className="btn-secondary text-xs disabled:opacity-40">
                      Ataque básico
                    </button>
                    {attackSkills.map((skill: any) => renderSkillButton(skill, target))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        {ownSkills.length > 0 && (
          <div className="border border-arcane-600 rounded-sm p-3">
            <p className="text-sm text-parchment-300 mb-2">Sobre ti ({myParticipant.character.currentHp} HP)<StatusList statuses={myParticipant.statuses} /></p>
            <div className="flex flex-wrap gap-2">{ownSkills.map((skill: any) => renderSkillButton(skill, myParticipant))}</div>
          </div>
        )}
        {myTurn && isStanding(myParticipant) && <GuardControls actor={myParticipant} participants={combatState.participants} onGuard={onGuard} />}
      </fieldset>
      <FriendlyFireDialog pending={friendlyFire} onClose={() => setFriendlyFire(null)} />
      {previewSkill && previewTarget && (
        <AreaPreviewDialog
          actor={myParticipant}
          target={previewTarget}
          participants={combatState.participants}
          skillName={previewSkill.name}
          area={previewSkill.area}
          ground={ground}
          disabled={acting || !actionAvailable}
          onConfirm={() => onUseSkill(previewSkill.id, previewTarget.id)}
          onClose={() => setAreaPreview(null)}
        />
      )}
      {character.skillPoints > 0 && (
        <details className="border border-gold-600 rounded-sm p-3">
          <summary className="cursor-pointer text-sm text-gold-500">Tienes {character.skillPoints} {character.skillPoints === 1 ? 'punto' : 'puntos'} de habilidad: abrir el árbol</summary>
          <div className="mt-3">{skillTree}</div>
        </details>
      )}
    </div>
  );
}

function MapTab({ isMyTurn, combatState, characterId, presence, masterId, acting, changes, moveParticipant, targetId, onTargetChange }: { isMyTurn: boolean; combatState: CombatState; characterId: string; presence: { id: string }[]; masterId: string; acting: boolean; changes?: { beat: number; hp: Record<string, number> }; moveParticipant: (payload: { combatId: string; participantId: string; toX: number; toY: number }) => void; targetId: string; onTargetChange: (participantId: string) => void }) {
  const [movingTo, setMovingTo] = useState<{ x: number; y: number } | null>(null);
  const ground = useGround(combatState.terrain, combatState.floor);
  const currentParticipant = combatState.participants[combatState.turnIndex];
  const myParticipant = combatState.participants.find((p: any) => p.character?.id === characterId);

  const canMove = isMyTurn && !acting && !!myParticipant && myParticipant.movementLeft > 0;
  const reachable = canMove ? reachableCells(combatState.participants, myParticipant, ground) : undefined;
  const burns = movingTo ? reachable?.get(cellKey(movingTo.x, movingTo.y)) ?? 0 : 0;
  const provokes = !!movingTo && checkOpportunityAttack(movingTo.x, movingTo.y);
  // A quién apuntas: el elegido o, si no hay, el más cercano, igual que en `SkillsTab`
  const chosen = combatState.participants.find((p) => p.id === targetId);
  const nearest = myParticipant && sortTargets(myParticipant, combatState.participants).find((p) => isStanding(p) && !sameSide(myParticipant, p));
  const target = !myParticipant ? undefined : chosen && (isStanding(chosen) || sameSide(myParticipant, chosen)) ? chosen : nearest;
  const burning = ground.present.find((terrain) => terrain.damage);

  function checkOpportunityAttack(toX: number, toY: number) {
    if (!myParticipant) return false;
    const fromX = myParticipant.posX!;
    const fromY = myParticipant.posY!;

    // Buscar enemigos adyacentes a la posición actual
    const enemies = combatState.participants.filter((p) => !sameSide(myParticipant, p) && isStanding(p));
    const adjacentEnemies = enemies.filter((e: any) => {
      const dist = Math.abs(e.posX - fromX) + Math.abs(e.posY - fromY);
      return dist <= 1;
    });

    // Si hay enemigos adyacentes y nos movemos fuera de su alcance
    return adjacentEnemies.some((e: any) => {
      const newDist = Math.abs(e.posX - toX) + Math.abs(e.posY - toY);
      return newDist > 1; // Nos alejamos
    });
  }

  function handleCellClick(x: number, y: number) {
    if (!reachable?.has(cellKey(x, y))) return;

    if (checkOpportunityAttack(x, y) || reachable.get(cellKey(x, y))) {
      setMovingTo({ x, y });
    } else {
      moveToPosition(x, y);
    }
  }

  function moveToPosition(x: number, y: number) {
    if (!myParticipant) return;
    moveParticipant({
      combatId: combatState.id,
      participantId: myParticipant.id,
      toX: x,
      toY: y,
    });
    setMovingTo(null);
  }

  return (
    <div className="space-y-4">
      <div className="text-center space-y-1">
        <p className="text-sm text-parchment-500">
          Ronda {combatState.round} · Turno de{' '}
          <span className="text-gold-500">{participantName(currentParticipant)}</span>{isOffline(currentParticipant, presence, masterId) && ' (sin conexión)'}
          <NextTurn combatState={combatState} ownParticipantId={myParticipant?.id} />
        </p>
        <TurnOrder combatState={combatState} ownParticipantId={myParticipant?.id} />
        {myParticipant && (
          <p className="lg:hidden text-xs text-parchment-700">
            Tu posición: ({myParticipant.posX}, {myParticipant.posY}) · Movimiento: {myParticipant.movementLeft}
          </p>
        )}
        {canMove && (
          <p className="text-xs text-arcane-400">Toca una casilla iluminada para moverte o a alguien para apuntarle</p>
        )}
      </div>

      <CombatGrid
        participants={combatState.participants}
        currentTurnParticipantId={currentParticipant?.id}
        ownParticipantId={myParticipant?.id}
        objectives={combatState.objectives}
        changes={changes}
        reachable={reachable}
        ground={ground}
        onCellClick={canMove ? handleCellClick : undefined}
        target={target?.id}
        onPick={myParticipant && onTargetChange}
      />

      {movingTo && canMove && (burns > 0 || provokes) && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="panel w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg text-ember-500">⚠ {provokes ? 'Ataque de oportunidad' : `Vas a pisar ${burning?.name.toLowerCase()}`}</h3>
            {provokes && (
              <p className="text-sm text-parchment-300">
                Al moverte, te alejarás de un enemigo adyacente. Esto provocará un <strong>ataque de oportunidad</strong> contra ti.
              </p>
            )}
            {burns > 0 && burning && (
              <p className="text-sm text-parchment-300">
                Pisarás <strong>{burns === 1 ? 'una casilla' : `${burns} casillas`} de {burning.name.toLowerCase()}</strong>. {burning.name}: {describeTerrain(burning).join('; ')}.
              </p>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => setMovingTo(null)}
                className="flex-1 btn-secondary"
              >
                Cancelar
              </button>
              <button
                onClick={() => moveToPosition(movingTo.x, movingTo.y)}
                className="flex-1 px-3 py-2 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20"
              >
                Moverme igualmente
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="text-xs text-parchment-700 space-y-1 text-center">
        <p>{combatState.pvp ? '◆ Invocaciones · Sin símbolo: personajes · ✕ Caídos · En rojo, tus rivales' : '▲ Enemigos · ◆ NPC e invocaciones aliadas · Sin símbolo: personajes · ✕ Caídos'} · Tu casilla: el nombre subrayado o, en los mapas grandes del móvil, el borde blanco</p>
        <p className="text-gold-500">Borde dorado = turno actual</p>
      </div>
    </div>
  );
}
