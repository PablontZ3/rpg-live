'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { api } from '@/lib/api';
import { createNamespaceSocket } from '@/lib/socket';
import { ChatMessage, DiceRollResult, GameEvent, CombatState, CampaignMember, CampaignStatus } from '@/lib/types';

/** Une por id lo que ya había con lo que llega del historial, sin duplicar lo recibido mientras se cargaba */
function mergeById<T extends { id: string }>(history: T[], live: T[]): T[] {
  const liveIds = new Set(live.map((item) => item.id));
  return [...history.filter((item) => !liveIds.has(item.id)), ...live];
}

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
  const [combatState, setCombatState] = useState<CombatState | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [diceRolls, setDiceRolls] = useState<DiceRollResult[]>([]);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [presence, setPresence] = useState<{ displayName: string; role: string; event: string }[]>([]);
  const [lobby, setLobby] = useState<{ status: CampaignStatus; members: CampaignMember[] } | null>(null);
  const [gameStarted, setGameStarted] = useState<{ status: CampaignStatus } | null>(null);
  const [combatOutcome, setCombatOutcome] = useState<'victory' | 'defeat' | 'ended' | null>(null);
  const [characterHp, setCharacterHp] = useState<Record<string, { currentHp: number; isAlive: boolean }>>({});
  const [combatError, setCombatError] = useState<string | null>(null);
  const [diceError, setDiceError] = useState<string | null>(null);
  const [campaignChangedAt, setCampaignChangedAt] = useState<number>(0);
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

    rootSocket.current.on('connect', () => {
      rootSocket.current!.emit('join_campaign', { token, campaignCode });
      setConnected(true);
    });
    rootSocket.current.on('disconnect', () => setConnected(false));
    rootSocket.current.on('presence_update', (p) => setPresence((prev) => [...prev.slice(-19), p]));

    combatSocket.current.on('combat_started', setCombatState);
    combatSocket.current.on('turn_advanced', setCombatState);
    combatSocket.current.on('combat_state_updated', setCombatState);

    combatSocket.current.on('opportunity_attack', (attack: any) => {
      // Agregar el ataque de oportunidad al estado como última acción
      setCombatState((prev: any) => {
        if (!prev) return prev;
        return {
          ...prev,
          lastAction: {
            type: 'opportunity_attack',
            ...attack,
          },
        };
      });
    });

    combatSocket.current.on('skill_resolved', (result) => {
      setCombatState((prev: any) => {
        if (!prev) return prev;
        let next = { ...prev, lastAction: result };
        next = {
          ...next,
          participants: next.participants.map((p: any) => {
            let updated = p;
            if (!result.outOfRange && p.id === result.actor?.participantId) {
              updated = { ...updated, usedMainAction: true };
            }
            if (result.hit && p.id === result.target?.participantId) {
              if (updated.character) updated = { ...updated, character: { ...updated.character, currentHp: result.targetHpAfter } };
              if (updated.enemy) updated = { ...updated, enemy: { ...updated.enemy, currentHp: result.targetHpAfter } };
            }
            return updated;
          }),
        };
        return next;
      });

      // Si el objetivo dañado es un personaje de jugador, actualizamos
      // también el mapa general de vida (lo usa "Jugadores" en el máster).
      if (result.hit && result.target?.kind === 'character') {
        setCharacterHp((prev) => ({
          ...prev,
          [result.target.refId]: { currentHp: result.targetHpAfter, isAlive: result.targetHpAfter > 0 },
        }));
      }

      if (result.outOfRange) return; // no hubo tirada — nada que añadir al registro de dados

      // Las tiradas de ataque de los jugadores también deben verse en el
      // panel de dados del máster, no solo las que él mismo tira a mano.
      setDiceRolls((prev) => {
        const next = [...prev];
        next.push({
          expression: 'd20 (ataque)',
          sides: 20,
          result: `${result.attackRoll} + ${result.attackerModifier} (${result.attackStatAbbr}) = ${result.attackTotal} vs Armadura ${result.targetArmor}`,
          visibility: 'all',
          rolledBy: result.hit ? (result.isCritical ? 'Ataque ¡crítico!' : 'Ataque: impacto') : 'Ataque: fallo',
        } as any);
        if (result.hit) {
          if (result.isBasicAttack || result.damageSource === 'weapon') {
            const parts = [...(result.weaponRolls ?? []).map(String)];
            if (result.weaponStatModifier) parts.push(`${result.weaponStatModifier.value} (${result.weaponStatModifier.abbr})`);
            if (result.weaponFlatModifier) parts.push(String(result.weaponFlatModifier));
            if (result.bonusDamageRoll) parts.push(`${result.bonusDamageRoll} (bono d${result.bonusDamageDie})`);
            next.push({
              expression: `Arma (${result.weaponNotation})`,
              sides: 0,
              result: parts.join(' + '),
              visibility: 'all',
              rolledBy: `→ ${result.damage} de daño total`,
            } as any);
          } else {
            const parts = [String(result.damageRoll)];
            if (result.mainStatValue) parts.push(`${result.mainStatValue} (${result.mainStatAbbr})`);
            next.push({
              expression: `d${result.damageDie} (daño)`,
              sides: result.damageDie,
              result: parts.join(' + '),
              visibility: 'all',
              rolledBy: `→ ${result.damage} de daño total`,
            } as any);
          }
        }
        return next.slice(-49);
      });
    });
    combatSocket.current.on('exception', (err: any) => {
      setCombatError(typeof err === 'string' ? err : err?.message ?? 'No se pudo realizar esa acción.');
    });
    combatSocket.current.on('combat_finished', (payload: any) => {
      setCombatState(null);
      setCombatOutcome(payload?.outcome ?? 'ended');
    });
    combatSocket.current.on('hp_updated', (payload: any) => {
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
    });
    combatSocket.current.on('character_hp_updated', (payload: { characterId: string; currentHp: number; isAlive: boolean }) => {
      setCharacterHp((prev) => ({ ...prev, [payload.characterId]: { currentHp: payload.currentHp, isAlive: payload.isAlive } }));
    });

    chatSocket.current.on('new_message', (msg: ChatMessage) => setMessages((prev) => mergeById(prev, [msg]).slice(-100)));

    diceSocket.current.on('dice_result', (roll: DiceRollResult) => {
      setDiceError(null);
      setDiceRolls((prev) => [...prev.slice(-49), roll]);
    });
    diceSocket.current.on('exception', (err: any) => setDiceError(err?.message ?? 'No se pudo hacer la tirada.'));

    narrativeSocket.current.on('narrative_event', (event: GameEvent) => setEvents((prev) => [event, ...prev]));
    narrativeSocket.current.on('narrative_resolved', (event: GameEvent) =>
      setEvents((prev) => prev.map((e) => (e.id === event.id ? event : e))),
    );

    lobbySocket.current.on('lobby_updated', setLobby);
    lobbySocket.current.on('campaign_changed', () => setCampaignChangedAt(Date.now()));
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
    lobbySocket.current.on('character_resource_updated', (payload: any) => {
      setResourceUpdate(payload);
      setCampaignChangedAt(Date.now());
    });

    // Escuchar items otorgados desde el master
    lobbySocket.current.on('character_item_granted', (payload: any) => {
      setItemGranted(payload);
      setCampaignChangedAt(Date.now());
    });

    return () => {
      // Remover todos los listeners antes de desconectar (previene memory leaks)
      rootSocket.current?.off('connect');
      rootSocket.current?.off('disconnect');
      rootSocket.current?.off('presence_update');

      combatSocket.current?.off('combat_started');
      combatSocket.current?.off('turn_advanced');
      combatSocket.current?.off('combat_state_updated');
      combatSocket.current?.off('opportunity_attack');
      combatSocket.current?.off('skill_resolved');
      combatSocket.current?.off('combat_finished');
      combatSocket.current?.off('combat_error');

      chatSocket.current?.off('new_message');
      diceSocket.current?.off('dice_result');
      diceSocket.current?.off('exception');
      narrativeSocket.current?.off('event_created');
      lobbySocket.current?.off('lobby_updated');
      lobbySocket.current?.off('game_started');
      lobbySocket.current?.off('campaign_changed');
      lobbySocket.current?.off('character_hp_updated');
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

  const basicAttack = useCallback(
    (payload: { combatId: string; actorParticipantId: string; targetParticipantId: string }) => {
      combatSocket.current?.emit('basic_attack', payload);
    },
    [],
  );

  const move = useCallback(
    (payload: { combatId: string; participantId: string; toX: number; toY: number }) => {
      combatSocket.current?.emit('move', payload);
    },
    [],
  );

  const endTurn = useCallback((combatId: string) => {
    combatSocket.current?.emit('end_turn', { combatId });
  }, []);

  const startCombat = useCallback(
    (payload: { campaignId: string; characterIds: string[]; enemyInstanceIds: string[]; npcIds?: string[]; initiativeModifiers?: Record<string, number>; initialPositions?: Record<string, { x: number; y: number }> }) => {
      combatSocket.current?.emit('start_combat', payload);
    },
    [],
  );

  const dmAdjustHp = useCallback(
    (participantId: string, combatId: string, delta: number) => {
      combatSocket.current?.emit('dm_adjust_hp', { participantId, combatId, delta, campaignCode });
    },
    [campaignCode],
  );

  /** Rehidrata el combate activo tras una recarga de página (ver api.getActiveCombat) */
  const hydrateCombat = useCallback((state: any) => {
    setCombatState(state);
  }, []);

  /** Recupera lo narrado antes de entrar o recargar (del más nuevo al más antiguo) */
  const hydrateEvents = useCallback((pastEvents: GameEvent[]) => {
    setEvents((prev) =>
      [...prev.filter((e) => !pastEvents.some((past) => past.id === e.id)), ...pastEvents].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  }, []);

  /** Recupera lo hablado antes de entrar o recargar */
  const hydrateChat = useCallback((campaignId: string) => {
    if (!token) return;
    api.getChatHistory(campaignId, token)
      .then((history) => setMessages((prev) => mergeById(history, prev)))
      .catch((error) => console.error('No se pudo cargar el chat:', error));
  }, [token]);

  const forceEndCombat = useCallback(
    (combatId: string) => {
      combatSocket.current?.emit('force_end_combat', { combatId, campaignCode });
    },
    [campaignCode],
  );

  const dmAdjustCharacterHp = useCallback(
    (characterId: string, delta: number) => {
      combatSocket.current?.emit('dm_adjust_character_hp', { characterId, delta, campaignCode });
    },
    [campaignCode],
  );

  const raiseEvent = useCallback(
    (payload: { campaignId: string; type: GameEvent['type']; text: string; options?: any[] }) => {
      narrativeSocket.current?.emit('raise_event', { ...payload, campaignCode });
    },
    [campaignCode],
  );

  const resolveEventLive = useCallback(
    (eventId: string, resolution: string) => {
      narrativeSocket.current?.emit('resolve_event', { eventId, campaignCode, resolution });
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
      console.log('[FRONTEND] Emitiendo start_game:', {
        campaignId,
        campaignCode,
        socketConnected: lobbySocket.current?.connected
      });
      lobbySocket.current?.emit('start_game', { campaignId, campaignCode });
    },
    [campaignCode],
  );

  const notifyCampaignChanged = useCallback(() => {
    lobbySocket.current?.emit('notify_campaign_changed', { campaignCode });
  }, [campaignCode]);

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
    basicAttack,
    move,
    endTurn,
    startCombat,
    dmAdjustHp,
    forceEndCombat,
    hydrateCombat,
    hydrateEvents,
    hydrateChat,
    diceError,
    dmAdjustCharacterHp,
    characterHp,
    combatError,
    clearCombatError: () => setCombatError(null),
    campaignChangedAt,
    notifyCampaignChanged,
    raiseEvent,
    resolveEventLive,
    setReadyLive,
    kickPlayerLive,
    startGameLive,
    resourceUpdate,
    itemGranted,
  };
}
