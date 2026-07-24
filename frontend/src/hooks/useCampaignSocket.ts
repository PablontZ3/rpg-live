'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { createNamespaceSocket } from '@/lib/socket';
import { ChatMessage, DiceRollResult, GameEvent } from '@/lib/types';

interface UseCampaignSocketOptions {
  token: string | null; // JWT de jugador/máster, o token de espectador para la Pantalla General
  campaignCode: string;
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
export function useCampaignSocket({ token, campaignCode }: UseCampaignSocketOptions) {
  const rootSocket = useRef<Socket | null>(null);
  const combatSocket = useRef<Socket | null>(null);
  const chatSocket = useRef<Socket | null>(null);
  const diceSocket = useRef<Socket | null>(null);
  const narrativeSocket = useRef<Socket | null>(null);
  const lobbySocket = useRef<Socket | null>(null);

  const [connected, setConnected] = useState(false);
  const [combatState, setCombatState] = useState<any>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [diceRolls, setDiceRolls] = useState<DiceRollResult[]>([]);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [presence, setPresence] = useState<{ displayName: string; role: string; event: string }[]>([]);
  const [lobby, setLobby] = useState<{ status: string; members: any[] } | null>(null);
  const [gameStarted, setGameStarted] = useState<any>(null);
  const [combatOutcome, setCombatOutcome] = useState<'victory' | 'defeat' | 'ended' | null>(null);

  useEffect(() => {
    if (!token || !campaignCode) return;

    rootSocket.current = createNamespaceSocket('', token, campaignCode);
    combatSocket.current = createNamespaceSocket('/combat', token, campaignCode);
    chatSocket.current = createNamespaceSocket('/chat', token, campaignCode);
    diceSocket.current = createNamespaceSocket('/dice', token, campaignCode);
    narrativeSocket.current = createNamespaceSocket('/narrative', token, campaignCode);
    lobbySocket.current = createNamespaceSocket('/lobby', token, campaignCode);

    rootSocket.current.on('connect', () => {
      rootSocket.current!.emit('join_campaign', { token, campaignCode });
      setConnected(true);
    });
    rootSocket.current.on('disconnect', () => setConnected(false));
    rootSocket.current.on('presence_update', (p) => setPresence((prev) => [...prev.slice(-19), p]));

    combatSocket.current.on('combat_started', setCombatState);
    combatSocket.current.on('turn_advanced', setCombatState);
    combatSocket.current.on('skill_resolved', (result) => {
      // el estado detallado se pide de nuevo por REST si hace falta; aquí solo
      // mantenemos un log ligero para animaciones/toasts
      setCombatState((prev: any) => (prev ? { ...prev, lastAction: result } : prev));
    });
    combatSocket.current.on('combat_finished', (payload: any) => {
      setCombatState(null);
      setCombatOutcome(payload?.outcome ?? 'ended');
    });

    chatSocket.current.on('new_message', (msg: ChatMessage) => setMessages((prev) => [...prev.slice(-99), msg]));

    diceSocket.current.on('dice_result', (roll: DiceRollResult) => setDiceRolls((prev) => [...prev.slice(-49), roll]));

    narrativeSocket.current.on('narrative_event', (event: GameEvent) => setEvents((prev) => [event, ...prev]));
    narrativeSocket.current.on('narrative_resolved', (event: GameEvent) =>
      setEvents((prev) => prev.map((e) => (e.id === event.id ? event : e))),
    );

    lobbySocket.current.on('lobby_updated', setLobby);
    lobbySocket.current.on('game_started', (campaign) => {
      setGameStarted(campaign);
      // El estado de campaña que guardamos en `lobby` (de los últimos
      // lobby_updated) tiene prioridad al renderizar (ver player/[code] y
      // master/[code]: `lobby?.status ?? campaign.status`). Si no lo
      // actualizamos aquí también, se queda marcado como LOBBY hasta que se
      // recarga la página a mano, aunque la partida ya haya empezado.
      setLobby((prev) => (prev ? { ...prev, status: campaign.status } : prev));
    });

    return () => {
      rootSocket.current?.disconnect();
      combatSocket.current?.disconnect();
      chatSocket.current?.disconnect();
      diceSocket.current?.disconnect();
      narrativeSocket.current?.disconnect();
      lobbySocket.current?.disconnect();
    };
  }, [token, campaignCode]);

  const sendMessage = useCallback(
    (payload: { campaignId: string; channel: ChatMessage['channel']; text: string; characterId?: string }) => {
      chatSocket.current?.emit('send_message', { ...payload, campaignCode });
    },
    [campaignCode],
  );

  const rollDice = useCallback(
    (command: string, visibility: DiceRollResult['visibility'] = 'all') => {
      diceSocket.current?.emit('roll', { campaignCode, command, visibility });
    },
    [campaignCode],
  );

  const useSkill = useCallback(
    (payload: { combatId: string; actorParticipantId: string; skillId: string; targetParticipantId: string }) => {
      combatSocket.current?.emit('use_skill', payload);
    },
    [],
  );

  const endTurn = useCallback((combatId: string) => {
    combatSocket.current?.emit('end_turn', { combatId });
  }, []);

  const startCombat = useCallback(
    (payload: { campaignId: string; characterIds: string[]; enemyInstanceIds: string[] }) => {
      combatSocket.current?.emit('start_combat', payload);
    },
    [],
  );

  const dmSetHp = useCallback(
    (participantId: string, combatId: string, hp: number) => {
      combatSocket.current?.emit('dm_set_hp', { participantId, combatId, hp, campaignCode });
    },
    [campaignCode],
  );

  const forceEndCombat = useCallback(
    (combatId: string) => {
      combatSocket.current?.emit('force_end_combat', { combatId, campaignCode });
    },
    [campaignCode],
  );

  const raiseEvent = useCallback(
    (payload: { campaignId: string; type: GameEvent['type']; text: string; options?: string[] }) => {
      narrativeSocket.current?.emit('raise_event', { ...payload, campaignCode });
    },
    [campaignCode],
  );

  const setReadyLive = useCallback(
    (campaignId: string, isReady: boolean) => {
      lobbySocket.current?.emit('set_ready', { campaignId, campaignCode, isReady });
    },
    [campaignCode],
  );

  const kickPlayerLive = useCallback(
    (campaignId: string, userId: string) => {
      lobbySocket.current?.emit('kick_player', { campaignId, campaignCode, userId });
    },
    [campaignCode],
  );

  const startGameLive = useCallback(
    (campaignId: string) => {
      lobbySocket.current?.emit('start_game', { campaignId, campaignCode });
    },
    [campaignCode],
  );

  return {
    connected,
    combatState,
    messages,
    diceRolls,
    events,
    presence,
    lobby,
    gameStarted,
    combatOutcome,
    sendMessage,
    rollDice,
    useSkill,
    endTurn,
    startCombat,
    dmSetHp,
    forceEndCombat,
    raiseEvent,
    setReadyLive,
    kickPlayerLive,
    startGameLive,
  };
}
