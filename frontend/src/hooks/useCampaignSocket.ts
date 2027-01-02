'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { startActivity } from '@/lib/activity';
import { HISTORY_PAGE, api } from '@/lib/api';
import { createNamespaceSocket } from '@/lib/socket';
import { reportExpiredSession } from '@/lib/session';
import { decodeUserId } from '@/lib/token';
import { CombatEvent, CombatLogEntry, actionToDiceRolls, describeEvent, flattenAction, readingTime, splitTurns } from '@/lib/combatLog';
import { Playback, fitHolds } from '@/lib/combatPace';
import { TYPING_EXPIRES_MS, TypingSignal, TypingTo } from '@/lib/masterTyping';
import type { LiveListener } from './useNarration';
import { combatAt, hpChanges } from '@/lib/combat';
import { Audience } from '@/lib/scenes';
import { AbilityCheck, ChatMessage, CheckRequest, DiceRollResult, GameEvent, CombatState, CampaignMember, CampaignStatus, CombatObjective, CombatOutcome, PvpRules, TurnStep } from '@/lib/types';

/** Une por id lo que ya había con lo que llega del historial, sin duplicar lo recibido mientras se cargaba y en su orden */
function mergeById<T extends { id: string; createdAt: string }>(history: T[], live: T[]): T[] {
  const liveIds = new Set(live.map((item) => item.id));
  return [...history.filter((item) => !liveIds.has(item.id)), ...live].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Las tiradas a mano llevan id; las de combate se rehacen a partir de su registro */
function mergeRolls(...lists: DiceRollResult[][]): DiceRollResult[] {
  const seen = new Set<string>();
  return lists.flat()
    .filter((r) => !r.id || (!seen.has(r.id) && !!seen.add(r.id)))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(-MAX_ROLLS);
}

/** Combate que se estaba viendo: si acaba mientras no se está, al volver se cuenta cómo terminó */
const watchedCombat = {
  key: (code: string) => `rpg_watched_combat_${code}`,
  get: (code: string) => localStorage.getItem(watchedCombat.key(code)),
  set: (code: string, id: string) => localStorage.setItem(watchedCombat.key(code), id),
  clear: (code: string) => localStorage.removeItem(watchedCombat.key(code)),
};

/** Lo que un doble clic contaría o pediría dos veces a los jugadores. Repetirlo a propósito, más tarde, sí vale */
const TOLD_ONCE = ['raise_event', 'request_check'];
const DOUBLE_CLICK_MS = 700;
let lastTold = { sent: '', at: 0 };

/**
 * Envía solo si hay conexión. Socket.IO guardaría lo enviado durante un corte y
 * lo soltaría al volver, cuando el combate ya puede ir por otro turno.
 */
function send(socket: Socket | null, event: string, payload: unknown, onError: (message: string) => void): boolean {
  if (!socket?.connected) {
    onError('Sin conexión con el servidor: no se ha enviado. Inténtalo cuando vuelva.');
    return false;
  }
  if (TOLD_ONCE.includes(event)) {
    const sent = `${event} ${JSON.stringify(payload)}`;
    if (sent === lastTold.sent && Date.now() - lastTold.at < DOUBLE_CLICK_MS) return true;
    lastTold = { sent, at: Date.now() };
  }
  socket.emit(event, payload);
  return true;
}

/** Lo que se espera a la respuesta de una acción de combate antes de darla por perdida y dejar enviar otra */
const ACTION_TIMEOUT_MS = 20_000;
const COMBAT_LABELS = {
  start_combat: 'Preparando el combate…',
  basic_attack: 'Atacando…',
  use_skill: 'Usando la habilidad…',
  guard: 'Preparando la defensa…',
  attempt_objective: 'Intentándolo…',
  cheer: 'Animando…',
  retreat: 'Retirándote…',
  move: 'Moviendo…',
  end_turn: 'Pasando el turno…',
};
const MAX_ROLLS = 100;
const MAX_LOG = 400;
const RECENT_EVENTS = 20; // los que trae la campaña (campaigns.service.ts:findByCode)

interface UseCampaignSocketOptions {
  token: string | null; // JWT de jugador/máster, o token de espectador para la Pantalla General
  campaignCode: string;
  /** Lo que acaba de llegar, para leerlo en voz alta */
  live?: LiveListener;
}

/**
 * useCampaignSocket
 * ---------------------------------------------------------------------------
 * Abre los namespaces necesarios (raíz para presencia, /combat, /chat, /dice,
 * /narrative), emite `join_campaign` en cuanto hay token, y expone el estado
 * agregado más reciente de cada canal. Cada página (screen/player/master)
 * consume este hook y decide qué renderizar según su rol — el hook en sí no
 * conoce el rol, solo retransmite lo que llega por el socket.
 */
export function useCampaignSocket({ token, campaignCode, live }: UseCampaignSocketOptions) {
  const listener = useRef(live);
  listener.current = live;
  const rootSocket = useRef<Socket | null>(null);
  const combatSocket = useRef<Socket | null>(null);
  const chatSocket = useRef<Socket | null>(null);
  const diceSocket = useRef<Socket | null>(null);
  const narrativeSocket = useRef<Socket | null>(null);
  const lobbySocket = useRef<Socket | null>(null);

  const [connectionLost, setConnectionLost] = useState(false); // la había y se ha cortado
  const [actionError, setActionError] = useState<string | null>(null); // sala de espera, partida y narración
  const [combatState, setCombatState] = useState<CombatState | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadMessages, setUnreadMessages] = useState(0); // de otros, llegados desde la última vez que se miró el chat
  const [masterTyping, setMasterTyping] = useState(false);
  const typing = useRef(new TypingSignal((payload) => {
    if (chatSocket.current?.connected) chatSocket.current.emit('master_typing', payload); // en un corte no pasa nada: se renueva
  }));
  const [diceRolls, setDiceRolls] = useState<DiceRollResult[]>([]);
  const [checks, setChecks] = useState<AbilityCheck[]>([]);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [presence, setPresence] = useState<{ id: string; displayName: string }[]>([]);
  const [lobby, setLobby] = useState<{ status: CampaignStatus; members: CampaignMember[] } | null>(null);
  const [gameStarted, setGameStarted] = useState<{ status: CampaignStatus } | null>(null);
  const [combatOutcome, setCombatOutcome] = useState<CombatOutcome | null>(null);
  const [combatSummary, setCombatSummary] = useState<string | null>(null); // quién recibe la experiencia
  const [combatLog, setCombatLog] = useState<CombatLogEntry[]>([]);
  const logId = useRef(0);
  const beat = useRef(0); // cada cosa que se enseña de una vez
  const playback = useRef(new Playback()); // los turnos que llegan juntos se enseñan de uno en uno
  const [replay, setReplay] = useState<{ turn: number; of: number } | null>(null);
  const unseen = useRef(0); // estados del combate que han llegado y aún no se enseñan; legible antes de pintar de nuevo
  const [isBehind, setIsBehind] = useState(false);
  const shown = useRef<CombatState | null>(null); // lo último enseñado, para saber qué cambia
  const [lastChanges, setLastChanges] = useState<{ beat: number; hp: Record<string, number> }>({ beat: 0, hp: {} });
  const acting = useRef(false); // hay una acción de combate esperando respuesta; legible antes de pintar de nuevo
  const [waitingFor, setWaitingFor] = useState<string | null>(null); // lo mismo, y los ajustes del máster: qué decir mientras
  const [isActing, setIsActing] = useState(false);
  const [turnsResolving, setTurnsResolving] = useState(false); // alguien ha pasado el turno y juegan los enemigos
  const [rejoinedAt, setRejoinedAt] = useState(0); // al volver de un corte
  const inCombat = useRef(false); // legible desde los listeners
  const [characterHp, setCharacterHp] = useState<Record<string, { currentHp: number; isAlive: boolean }>>({});
  const [combatError, setCombatError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [campaignChangedAt, setCampaignChangedAt] = useState<number>(0);
  const [groupNotesChangedAt, setGroupNotesChangedAt] = useState<number>(0);
  const [resourceUpdate, setResourceUpdate] = useState<any>(null);
  const [itemGranted, setItemGranted] = useState<any>(null);

  useEffect(() => {
    if (!token || !campaignCode) return;

    rootSocket.current = createNamespaceSocket('', token, campaignCode);
    combatSocket.current = createNamespaceSocket('/combat', token, campaignCode);
    chatSocket.current = createNamespaceSocket('/chat', token, campaignCode);
    diceSocket.current = createNamespaceSocket('/dice', token, campaignCode);
    narrativeSocket.current = createNamespaceSocket('/narrative', token, campaignCode);
    lobbySocket.current = createNamespaceSocket('/lobby', token, campaignCode);

    // El servidor corta los sockets de una sesión caducada y no vuelven solos. La Pantalla General no tiene sesión
    const onExpired = () => { if (decodeUserId(token)) reportExpiredSession(token); };
    const sockets = [rootSocket, combatSocket, chatSocket, diceSocket, narrativeSocket, lobbySocket];
    for (const socket of sockets) socket.current!.on('session_expired', onExpired);

    // Quien lo enciende lo renueva: si deja de hacerlo sin despedirse, se quita solo
    let typingTimer: ReturnType<typeof setTimeout> | undefined;
    const showMasterTyping = (writing: boolean) => {
      clearTimeout(typingTimer);
      setMasterTyping(writing);
      if (writing) typingTimer = setTimeout(() => setMasterTyping(false), TYPING_EXPIRES_MS);
    };
    chatSocket.current.on('master_typing', ({ writing }: { writing: boolean }) => showMasterTyping(writing));
    chatSocket.current.on('disconnect', () => showMasterTyping(false));

    let lost = false;
    rootSocket.current.on('connect', () => {
      const wasLost = lost;
      lost = false;
      setConnectionLost(false);
      rootSocket.current!.emit('join_campaign', { token, campaignCode }, () => {
        // Lo ocurrido antes de entrar o durante un corte (oro, objetos, narración, tienda) no llegó por ningún evento
        setCampaignChangedAt(Date.now());
        if (!wasLost) return;
        setRejoinedAt(Date.now());
        for (const clear of [setCombatError, setActionError, setChatError]) clear(null); // avisaban del corte
      });
    });
    rootSocket.current.on('disconnect', () => {
      playback.current.skip();
      lost = true;
      setConnectionLost(true);
      settle();
      setTurnsResolving(false);
    });
    rootSocket.current.on('presence_update', (p) => setPresence(p.connected));

    /** El servidor ha contestado, o ya no va a hacerlo */
    const settle = () => {
      acting.current = false;
      setIsActing(false);
      setWaitingFor(null);
    };
    const toLog = (events: CombatEvent[], beat = 0) => events.flatMap(describeEvent).map((e) => ({ ...e, beat, id: ++logId.current }));
    // Las tiradas de combate también se ven en el panel de dados
    const toRolls = (events: CombatEvent[]) => events.flatMap((e) => actionToDiceRolls(e.lastAction, e.at));
    const record = (event: CombatEvent) => {
      const entries = toLog([event], beat.current + 1); // fuera de la actualización: en desarrollo se ejecuta dos veces
      if (entries.length > 0) beat.current++;
      setCombatLog((prev) => [...prev, ...entries].slice(-MAX_LOG));
      const rolls = toRolls([event]);
      if (rolls.length > 0) setDiceRolls((prev) => mergeRolls(prev, rolls));
    };
    const showCombat = (state: any) => {
      inCombat.current = true;
      watchedCombat.set(campaignCode, state.id);
      const hp = hpChanges(shown.current, state);
      setLastChanges((prev) => ({ beat: prev.beat + 1, hp }));
      shown.current = state;
      setCombatState(state);
      setCombatOutcome(null); // el del anterior: si este acaba igual, también tiene que notarse
    };
    /** Lo que ha pasado, turno a turno. `state` es cómo queda al final */
    const tell = ({ steps = [], ...state }: any) => {
      unseen.current++;
      setIsBehind(true);
      const parts = splitTurns(state, steps);
      const last = parts.pop()!;
      const holds = fitHolds(parts.map((part) => readingTime(describeEvent(part))));
      steps.forEach((step: TurnStep, i: number) => {
        playback.current.add(() => {
          const then = combatAt(state, step);
          setReplay({ turn: i + 1, of: steps.length });
          showCombat(then);
          record(parts[i]);
          setCharacterHp((prev) => ({ ...prev, ...hpOf(then) }));
        }, holds[i]);
      });
      // Un golpe se queda un momento a la vista aunque enseguida juegue otro
      const action = describeEvent({ lastAction: state.lastAction });
      playback.current.add(() => {
        unseen.current--;
        setIsBehind(unseen.current > 0);
        setReplay(null);
        showCombat({ ...state, lastAction: flattenAction(state.lastAction) });
        record({ ...state, ...last });
      }, action.some((e) => e.badge) ? readingTime(action) : 0);
    };
    const hpOf = (state: CombatState) => Object.fromEntries(state.participants.flatMap(({ character: c }) => (c ? [[c.id, { currentHp: c.currentHp, isAlive: c.currentHp > 0 }]] : [])));
    const showOutcome = (outcome: CombatOutcome | null | undefined, summary?: string | null) => {
      setTurnsResolving(false);
      setReplay(null);
      inCombat.current = false;
      setCombatState(null);
      setCombatSummary(summary || null);
      setCombatOutcome(outcome ?? 'ended');
      settle();
      setCombatError(null); // era de una acción de este combate
    };

    combatSocket.current.on('combat_started', (state: any) => {
      settle();
      setCombatError(null);
      playback.current.skip(); // lo que quedara por ver era del anterior
      setCombatOutcome(null);
      setCombatLog([]);
      tell({ ...state, lastAction: undefined });
    });
    combatSocket.current.on('combat_state_updated', (state: any) => {
      settle();
      tell(state);
    });
    combatSocket.current.on('turns_resolving', setTurnsResolving);
    // Llega al conectar (recarga o corte de red): estado actual, sin acción nueva que contar
    combatSocket.current.on('combat_sync', (state: any | null) => {
      playback.current.skip();
      if (state) {
        setCombatOutcome(null);
        showCombat(state);
      } else if (inCombat.current) {
        showOutcome(null); // terminó durante el corte; `combat_log` dirá cómo
      }
    });
    // Justo después de `combat_sync`: el registro del combate en curso o, si no hay, del último
    combatSocket.current.on('combat_log', (past: { id: string; status: string; outcome: CombatOutcome | null; summary: string | null; events: CombatEvent[] } | null) => {
      if (!past) return;
      setCombatLog(toLog(past.events).slice(-MAX_LOG));
      setDiceRolls((prev) => mergeRolls(prev.filter((r) => r.id), toRolls(past.events)));
      if (past.status === 'FINISHED' && watchedCombat.get(campaignCode) === past.id) {
        watchedCombat.clear(campaignCode);
        showOutcome(past.outcome, past.summary);
      }
    });

    combatSocket.current.on('opportunity_attack', (attack: any) => {
      const event = { lastAction: attack, at: attack.at, round: attack.round };
      playback.current.add(() => {
        setCombatState((prev: any) => (prev ? { ...prev, lastAction: { type: 'opportunity_attack', ...attack } } : prev));
        record(event);
      }, readingTime(describeEvent(event)));
    });
    combatSocket.current.on('exception', (err: any) => {
      settle();
      setCombatError(typeof err === 'string' ? err : err?.message ?? 'No se pudo realizar esa acción.');
    });
    combatSocket.current.on('combat_finished', (payload: any) => {
      watchedCombat.clear(campaignCode);
      playback.current.add(() => showOutcome(payload?.outcome, payload?.summary));
    });
    combatSocket.current.on('hp_updated', (payload: any) => playback.current.add(() => {
      setCombatState((prev: any) => {
        if (!prev) return prev;
        return {
          ...prev,
          participants: prev.participants.map((p: any) => {
            if (p.id !== payload.participantId) return p;
            if (p.character) return { ...p, character: { ...p.character, currentHp: payload.entity.currentHp } };
            if (p.enemy) return { ...p, enemy: { ...p.enemy, currentHp: payload.entity.currentHp } };
            if (p.npc) return { ...p, npc: { ...p.npc, currentHp: payload.entity.currentHp } };
            return p;
          }),
        };
      });
      // Si el combatiente dañado/curado es un personaje de jugador, también
      // actualizamos el mapa general de vida (lo usa el apartado "Jugadores"
      // del máster, esté o no en combate en ese momento).
      if (payload.entity?.raceId) {
        setCharacterHp((prev) => ({ ...prev, [payload.entity.id]: { currentHp: payload.entity.currentHp, isAlive: payload.entity.isAlive } }));
      }
    }));
    combatSocket.current.on('character_hp_updated', (payload: { characterId: string; currentHp: number; currentMp?: number; isAlive: boolean }) => {
      if (!acting.current) setWaitingFor(null); // el máster ajusta la vida fuera de combate: es la única respuesta
      playback.current.add(() => showCharacterHp(payload)); // si se están enseñando turnos, a su tiempo
    });
    const showCharacterHp = (payload: { characterId: string; currentHp: number; currentMp?: number; isAlive: boolean }) => {
      setCharacterHp((prev) => ({ ...prev, [payload.characterId]: { currentHp: payload.currentHp, isAlive: payload.isAlive } }));
      // El máster también puede ajustar la vida desde "Jugadores" en pleno combate
      setCombatState((prev: any) => prev && {
        ...prev,
        participants: prev.participants.map((p: any) =>
          p.character?.id === payload.characterId
            ? { ...p, character: { ...p.character, currentHp: payload.currentHp, currentMp: payload.currentMp ?? p.character.currentMp, isAlive: payload.isAlive } }
            : p,
        ),
      });
    };

    chatSocket.current.on('exception', (err: any) => setChatError(err?.message ?? 'No se pudo enviar el mensaje.'));
    chatSocket.current.on('new_message', (msg: ChatMessage) => {
      setMessages((prev) => mergeById(prev, [msg]));
      listener.current?.onMessage(msg);
      if (msg.authorId !== decodeUserId(token)) setUnreadMessages((count) => count + 1);
    });

    diceSocket.current.on('dice_result', (roll: DiceRollResult) => {
      setChatError(null);
      setDiceRolls((prev) => mergeRolls(prev, [roll]));
    });
    diceSocket.current.on('checks', setChecks);
    diceSocket.current.on('check_updated', (check: AbilityCheck) => {
      setCheckError(null);
      setChecks((prev) => (prev.some((c) => c.id === check.id) ? prev.map((c) => (c.id === check.id ? check : c)) : [...prev, check].slice(-20)));
    });
    diceSocket.current.on('exception', (err: any) => {
      const message = err?.message ?? 'No se pudo hacer la tirada.';
      setChatError(message);
      setCheckError(message);
    });

    narrativeSocket.current.on('narrative_event', (event: GameEvent) => {
      setEvents((prev) => [event, ...prev.filter((e) => e.id !== event.id)]); // la campaña, pedida por otro aviso, ha podido traerla antes
      listener.current?.onNarrative(event);
    });
    narrativeSocket.current.on('narrative_voted', ({ id, votes }: Pick<GameEvent, 'id' | 'votes'>) =>
      setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, votes } : e))),
    );
    const replaceEvent = (event: GameEvent) => setEvents((prev) => prev.map((e) => (e.id === event.id ? event : e)));
    narrativeSocket.current.on('narrative_resolved', replaceEvent);
    narrativeSocket.current.on('narrative_updated', replaceEvent); // cancelada, o con una opción más

    const onActionError = (err: any) => setActionError(err?.message ?? 'No se pudo realizar esa acción.');
    narrativeSocket.current.on('exception', onActionError);
    lobbySocket.current.on('exception', onActionError);

    // La experiencia y el nivel llegan antes de que se haya enseñado el golpe final: a su tiempo
    lobbySocket.current.on('lobby_updated', (l: any) => playback.current.add(() => setLobby(l)));
    // Al volver a pedir la campaña, cada pantalla descubre si la han expulsado o si ya no existe
    lobbySocket.current.on('player_kicked', () => setCampaignChangedAt(Date.now()));
    lobbySocket.current.on('campaign_deleted', () => setCampaignChangedAt(Date.now()));
    lobbySocket.current.on('campaign_changed', () => setCampaignChangedAt(Date.now()));
    lobbySocket.current.on('group_notes_changed', () => setGroupNotesChangedAt(Date.now()));
    lobbySocket.current.on('game_started', (campaign) => {
      setGameStarted(campaign);
      // El estado de campaña que guardamos en `lobby` (de los últimos
      // lobby_updated) tiene prioridad al renderizar (ver player/[code] y
      // master/[code]: `lobby?.status ?? campaign.status`). Si no lo
      // actualizamos aquí también, se queda marcado como LOBBY hasta que se
      // recarga la página a mano, aunque la partida ya haya empezado.
      setLobby((prev) => (prev ? { ...prev, status: campaign.status } : prev));
    });

    // Escuchar actualizaciones de recursos (oro, XP) desde el master
    lobbySocket.current.on('character_resource_updated', (payload: any) => playback.current.add(() => {
      setResourceUpdate(payload);
      setCampaignChangedAt(Date.now());
    }));

    // Escuchar items otorgados desde el master
    lobbySocket.current.on('character_item_granted', (payload: any) => {
      setItemGranted(payload);
      setCampaignChangedAt(Date.now());
    });

    // Quien vuelve a la pestaña tiene el registro: no se le enseñan turnos de hace rato
    const onVisibility = () => { if (document.hidden) playback.current.skip(); };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      playback.current.stop();
      typing.current.stop();
      showMasterTyping(false);
      playback.current = new Playback();
      unseen.current = 0;
      setIsBehind(false);
      // Remover todos los listeners antes de desconectar (previene memory leaks)
      rootSocket.current?.off('connect');
      rootSocket.current?.off('disconnect');
      rootSocket.current?.off('presence_update');

      for (const socket of sockets) socket.current?.off('session_expired');
      combatSocket.current?.off('combat_started');
      combatSocket.current?.off('combat_state_updated');
      combatSocket.current?.off('turns_resolving');
      combatSocket.current?.off('opportunity_attack');
      combatSocket.current?.off('combat_sync');
      combatSocket.current?.off('combat_log');
      combatSocket.current?.off('exception');
      combatSocket.current?.off('hp_updated');
      combatSocket.current?.off('character_hp_updated');
      combatSocket.current?.off('combat_finished');

      chatSocket.current?.off('new_message');
      chatSocket.current?.off('master_typing');
      chatSocket.current?.off('disconnect');
      chatSocket.current?.off('exception');
      diceSocket.current?.off('dice_result');
      diceSocket.current?.off('checks');
      diceSocket.current?.off('check_updated');
      diceSocket.current?.off('exception');
      narrativeSocket.current?.off('narrative_event');
      narrativeSocket.current?.off('narrative_voted');
      narrativeSocket.current?.off('narrative_resolved');
      narrativeSocket.current?.off('narrative_updated');
      narrativeSocket.current?.off('exception');
      lobbySocket.current?.off('exception');
      lobbySocket.current?.off('player_kicked');
      lobbySocket.current?.off('campaign_deleted');
      lobbySocket.current?.off('lobby_updated');
      lobbySocket.current?.off('game_started');
      lobbySocket.current?.off('campaign_changed');
      lobbySocket.current?.off('group_notes_changed');
      lobbySocket.current?.off('character_resource_updated');
      lobbySocket.current?.off('character_item_granted');

      // Desconectar sockets
      rootSocket.current?.disconnect();
      combatSocket.current?.disconnect();
      chatSocket.current?.disconnect();
      diceSocket.current?.disconnect();
      narrativeSocket.current?.disconnect();
      lobbySocket.current?.disconnect();
    };
  }, [token, campaignCode]);

  const sendMessage = useCallback(
    (payload: { campaignId: string; channel: ChatMessage['channel']; text: string; characterId?: string; recipientId?: string; speaker?: string; audience?: Audience }) => {
      setChatError(null);
      const sent = send(chatSocket.current, 'send_message', { ...payload, campaignCode }, setChatError);
      if (sent) typing.current.stop();
      return sent;
    },
    [campaignCode],
  );

  /** El máster está escribiendo algo que verán los jugadores. Con `false`, lo ha borrado o lo ha dejado */
  const setTyping = useCallback((writing: boolean, to?: TypingTo) => (writing ? typing.current.type(to) : typing.current.stop()), []);

  const rollDice = useCallback(
    (command: string, visibility: DiceRollResult['visibility'] = 'all', targetUserId?: string) => {
      setChatError(null);
      return send(diceSocket.current, 'roll', { campaignCode, command, visibility, targetUserId }, setChatError);
    },
    [campaignCode],
  );

  const sendCheck = useCallback(
    (event: 'request_check' | 'roll_check' | 'close_check', payload: CheckRequest | { checkId: string }) => {
      setCheckError(null);
      return send(diceSocket.current, event, { ...payload, campaignCode }, setCheckError);
    },
    [campaignCode],
  );

  /** Una acción de combate cada vez, y sobre lo último: un doble toque no ataca ni termina el turno dos veces */
  const act = useCallback((event: keyof typeof COMBAT_LABELS, payload: unknown) => {
    if (acting.current || unseen.current > 0) return;
    setCombatError(null);
    if (!send(combatSocket.current, event, payload, setCombatError)) return;
    acting.current = true;
    setIsActing(true);
    setWaitingFor(COMBAT_LABELS[event]);
  }, []);

  /** Un ajuste del máster: se dice que está en marcha, pero no impide hacer otra cosa */
  const adjust = useCallback((event: string, payload: unknown) => {
    setCombatError(null);
    if (send(combatSocket.current, event, payload, setCombatError)) setWaitingFor((current) => current ?? 'Un momento…');
  }, []);

  // Sin respuesta no se queda esperando para siempre
  useEffect(() => {
    if (!waitingFor) return;
    const timer = setTimeout(() => {
      acting.current = false;
      setIsActing(false);
      setWaitingFor(null);
      setCombatError('El servidor no ha contestado. Mira en el registro si ha llegado a hacerse antes de repetirlo.');
    }, ACTION_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [waitingFor]);

  const working = turnsResolving ? 'Resolviendo los turnos…' : waitingFor;
  useEffect(() => (working ? startActivity(working) : undefined), [working]);

  const useSkill = useCallback(
    (payload: { combatId: string; actorParticipantId: string; skillId: string; targetParticipantId: string }) => {
      act('use_skill', payload);
    },
    [act],
  );

  const basicAttack = useCallback(
    (payload: { combatId: string; actorParticipantId: string; targetParticipantId: string }) => {
      act('basic_attack', payload);
    },
    [act],
  );

  /** Sin objetivo se defiende; con un aliado, lo protege */
  const guard = useCallback(
    (payload: { combatId: string; actorParticipantId: string; targetParticipantId?: string }) => {
      act('guard', payload);
    },
    [act],
  );

  /** Gasta la acción principal en un objetivo del combate */
  const attemptObjective = useCallback(
    (payload: { combatId: string; actorParticipantId: string; objectiveId: string }) => act('attempt_objective', payload),
    [act],
  );

  /** Salir del combate en el turno propio, con la vida que se tiene */
  const retreat = useCallback((payload: { combatId: string; participantId: string }) => act('retreat', payload), [act]);

  /** Un caído que ya no tira para levantarse anima a un compañero */
  const cheer = useCallback(
    (payload: { combatId: string; actorParticipantId: string; targetParticipantId: string }) => act('cheer', payload),
    [act],
  );

  const move = useCallback(
    (payload: { combatId: string; participantId: string; toX: number; toY: number }) => {
      act('move', payload);
    },
    [act],
  );

  /** Se dice qué turno se termina: si mientras tanto ya pasó, el servidor no se salta el siguiente */
  const endTurn = useCallback((combat: CombatState) => {
    act('end_turn', { combatId: combat.id, participantId: combat.participants[combat.turnIndex]?.id, round: combat.round });
  }, [act]);

  const startCombat = useCallback(
    (payload: { campaignId: string; characterIds: string[]; enemyInstanceIds: string[]; npcIds?: string[]; initiativeModifiers?: Record<string, number>; initialPositions?: Record<string, { x: number; y: number }>; terrain?: string[]; floor?: string; site?: { zone: string; place: string }; pvp?: PvpRules & { teams: Record<string, number> } }) => {
      act('start_combat', payload);
    },
    [act],
  );

  /** Mete en el combate en curso a quien llega cuando ya ha empezado: un personaje, NPC o enemigos ya colocados */
  const addToCombat = useCallback((combatId: string, arrivals: { characterId?: string; npcIds?: string[]; enemyInstanceIds?: string[] }) => {
    adjust('add_to_combat', { combatId, ...arrivals });
  }, [adjust]);

  const dmAdjustHp = useCallback(
    (participantId: string, combatId: string, delta: number) => {
      adjust('dm_adjust_hp', { participantId, combatId, delta, campaignCode });
    },
    [adjust, campaignCode],
  );

  /** Pone un estado a un combatiente, o se lo quita con 0 turnos */
  const dmSetStatus = useCallback((participantId: string, statusId: string, duration: number) => {
    adjust('dm_set_status', { participantId, statusId, duration });
  }, [adjust]);

  /** El máster coloca a cualquiera en otra casilla, sea de quien sea el turno */
  const dmMove = useCallback((participantId: string, toX: number, toY: number) => adjust('dm_move', { participantId, toX, toY }), [adjust]);

  /** Un suceso cambia el terreno en mitad del combate; `null` lo quita todo. `event` lo leen los jugadores */
  const dmSetTerrain = useCallback((combatId: string, terrain: string[] | null, event: string) => adjust('dm_set_terrain', { combatId, terrain, event }), [adjust]);

  /** Un enemigo se rinde o huye */
  const dmEnemyLeaves = useCallback((participantId: string, how: 'surrendered' | 'fled') => adjust('dm_enemy_leaves', { participantId, how }), [adjust]);

  /** El máster saca del combate a un personaje o a un NPC */
  const dmRetreat = useCallback((combatId: string, participantId: string) => adjust('retreat', { combatId, participantId }), [adjust]);
  const dmSetCountdown = useCallback((combatId: string, event: string, rounds: number) => adjust('dm_set_countdown', { combatId, event, rounds }), [adjust]);
  const dmClearCountdown = useCallback((combatId: string) => adjust('dm_clear_countdown', { combatId }), [adjust]);
  const dmAddObjective = useCallback(
    (combatId: string, objective: Omit<CombatObjective, 'id' | 'done'>) => adjust('dm_add_objective', { combatId, ...objective }),
    [adjust],
  );
  const dmRemoveObjective = useCallback((combatId: string, objectiveId: string) => adjust('dm_remove_objective', { combatId, objectiveId }), [adjust]);

  /** La vida recién leída de la API manda sobre la que llegó antes por eventos (subir de nivel, pociones...) */
  const syncCharacterHp = useCallback((members: CampaignMember[]) => {
    setCharacterHp((prev) => {
      const next = { ...prev };
      for (const { character } of members) {
        if (character) next[character.id] = { currentHp: character.currentHp, isAlive: character.isAlive };
      }
      return next;
    });
  }, []);

  /** Recupera lo narrado antes de entrar o recargar (del más nuevo al más antiguo) */
  const hydrateEvents = useCallback((pastEvents: GameEvent[]) => {
    setEvents((prev) =>
      [...prev.filter((e) => !pastEvents.some((past) => past.id === e.id)), ...pastEvents].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  }, []);

  /** Recupera lo hablado y lo tirado antes de entrar o recargar */
  const hydrateChat = useCallback((campaignId: string) => {
    if (!token) return;
    api.getChatHistory(campaignId, token)
      .then((history) => setMessages((prev) => mergeById(history, prev)))
      .catch((error) => console.error('No se pudo cargar el chat:', error));
    api.getDiceHistory(campaignId, token)
      .then((history) => setDiceRolls((prev) => mergeRolls(history, prev)))
      .catch((error) => console.error('No se pudieron cargar las tiradas:', error));
  }, [token, rejoinedAt]); // al volver de un corte cambia, y las páginas lo piden otra vez

  // Lo anterior a lo que ya se ve. Con menos de una tanda, o al llegar al principio, no hay más que pedir
  const markMessagesRead = useCallback(() => setUnreadMessages(0), []);

  const [reachedStart, setReachedStart] = useState({ events: false, messages: false });
  const loadOlderEvents = useCallback(async (campaignId: string) => {
    if (!token) return;
    const older = await api.getEventHistory(campaignId, token, events[events.length - 1].id);
    hydrateEvents(older);
    if (older.length < HISTORY_PAGE) setReachedStart((prev) => ({ ...prev, events: true }));
  }, [token, events, hydrateEvents]);
  const loadOlderMessages = useCallback(async (campaignId: string) => {
    if (!token) return;
    const older = await api.getChatHistory(campaignId, token, messages[0].id);
    setMessages((prev) => mergeById(older, prev));
    if (older.length < HISTORY_PAGE) setReachedStart((prev) => ({ ...prev, messages: true }));
  }, [token, messages]);

  const forceEndCombat = useCallback(
    (combatId: string) => {
      adjust('force_end_combat', { combatId, campaignCode });
    },
    [adjust, campaignCode],
  );

  const dmAdjustCharacterHp = useCallback(
    (characterId: string, delta: number) => {
      adjust('dm_adjust_character_hp', { characterId, delta, campaignCode });
    },
    [adjust, campaignCode],
  );

  const raiseEvent = useCallback(
    (payload: { campaignId: string; type: GameEvent['type']; text: string; options?: any[]; audience?: Audience }) => {
      setActionError(null);
      return send(narrativeSocket.current, 'raise_event', { ...payload, campaignCode }, setActionError);
    },
    [campaignCode],
  );

  const voteEvent = useCallback((eventId: string, option: string) => {
    setActionError(null);
    send(narrativeSocket.current, 'vote_event', { eventId, option }, setActionError);
  }, []);

  const resolveEventLive = useCallback(
    (eventId: string, resolution: string) => {
      setActionError(null);
      send(narrativeSocket.current, 'resolve_event', { eventId, campaignCode, resolution }, setActionError);
    },
    [campaignCode],
  );

  /** Retira una decisión sin elegir nada */
  const cancelEvent = useCallback((eventId: string) => {
    setActionError(null);
    send(narrativeSocket.current, 'cancel_event', { eventId }, setActionError);
  }, []);

  const addEventOption = useCallback((eventId: string, option: string) => {
    setActionError(null);
    return send(narrativeSocket.current, 'add_event_option', { eventId, option }, setActionError);
  }, []);

  const setReadyLive = useCallback(
    (campaignId: string, isReady: boolean) => {
      setActionError(null);
      send(lobbySocket.current, 'set_ready', { campaignId, campaignCode, isReady }, setActionError);
    },
    [campaignCode],
  );

  const kickPlayerLive = useCallback(
    (campaignId: string, userId: string) => {
      setActionError(null);
      send(lobbySocket.current, 'kick_player', { campaignId, campaignCode, userId }, setActionError);
    },
    [campaignCode],
  );

  const startGameLive = useCallback(
    (campaignId: string) => {
      setActionError(null);
      send(lobbySocket.current, 'start_game', { campaignId, campaignCode }, setActionError);
    },
    [campaignCode],
  );

  const notifyCampaignChanged = useCallback(() => {
    lobbySocket.current?.emit('notify_campaign_changed', { campaignCode });
  }, [campaignCode]);

  return {
    connectionLost,
    actionError,
    clearActionError: () => setActionError(null),
    combatState,
    messages,
    unreadMessages,
    markMessagesRead,
    diceRolls,
    checks,
    checkError,
    clearCheckError: () => setCheckError(null),
    sendCheck,
    events,
    presence,
    lobby,
    gameStarted,
    combatOutcome,
    combatSummary,
    clearCombatOutcome: () => setCombatOutcome(null),
    combatLog,
    sendMessage,
    /** El máster está escribiendo algo que me va a llegar */
    masterTyping,
    setTyping,
    rollDice,
    useSkill,
    guard,
    basicAttack,
    attemptObjective,
    retreat,
    cheer,
    move,
    endTurn,
    startCombat,
    addToCombat,
    dmAdjustHp,
    dmSetStatus,
    dmEnemyLeaves,
    dmMove,
    dmSetTerrain,
    dmRetreat,
    dmSetCountdown,
    dmClearCountdown,
    dmAddObjective,
    dmRemoveObjective,
    forceEndCombat,
    syncCharacterHp,
    hydrateEvents,
    hydrateChat,
    hasOlderEvents: !reachedStart.events && events.length >= RECENT_EVENTS,
    hasOlderMessages: !reachedStart.messages && messages.length >= HISTORY_PAGE,
    loadOlderEvents,
    loadOlderMessages,
    chatError,
    dmAdjustCharacterHp,
    characterHp,
    combatError,
    clearCombatError: () => setCombatError(null),
    /** Una acción de combate espera respuesta, o se están jugando los turnos de los enemigos: todavía no se puede hacer otra */
    acting: isActing || turnsResolving || isBehind || !!replay,
    /** Se están enseñando de uno en uno turnos que ya han pasado */
    replay,
    skipReplay: () => playback.current.skip(),
    lastChanges,
    /** Quiénes luchaban, para leer el registro cuando ya ha acabado */
    lastParticipants: shown.current?.participants,
    campaignChangedAt,
    groupNotesChangedAt: Math.max(groupNotesChangedAt, rejoinedAt), // también al volver de un corte
    notifyCampaignChanged,
    raiseEvent,
    cancelEvent,
    addEventOption,
    voteEvent,
    resolveEventLive,
    setReadyLive,
    kickPlayerLive,
    startGameLive,
    resourceUpdate,
    itemGranted,
  };
}
