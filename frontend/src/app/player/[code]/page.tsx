'use client';

import { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { useCampaignSocket } from '@/hooks/useCampaignSocket';
import { EQUIPMENT_SLOTS, slotFor, slotName } from '@/lib/equipment';
import { formatItemStatsMultiline, getItemStats } from '@/lib/itemStats';
import { StatBar } from '@/components/shared/StatBar';
import { ActionTracker } from '@/components/shared/ActionTracker';
import { SkillTooltip } from '@/components/shared/SkillTooltip';
import { StatusList } from '@/components/shared/StatusList';
import { Character } from '@/lib/types';
import { abilityModifier, formatModifier, cumulativeXpForLevel, localizeName } from '@/lib/stats';

// Lazy load componentes pesados que solo se usan condicionalmente
const CombatGrid = dynamic(() => import('@/components/shared/CombatGrid').then(mod => ({ default: mod.CombatGrid })), {
  loading: () => <div className="text-center text-parchment-500">Cargando mapa...</div>,
  ssr: false,
});

const SkillTree = dynamic(() => import('@/components/shared/SkillTree').then(mod => ({ default: mod.SkillTree })), {
  loading: () => <div className="text-center text-parchment-500">Cargando habilidades...</div>,
  ssr: false,
});

type Tab = 'personaje' | 'inventario' | 'habilidades' | 'nivel' | 'misiones' | 'chat' | 'mapa';

function decodeUserId(token: string): string {
  return JSON.parse(atob(token.split('.')[1])).sub;
}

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
  const [token, setToken] = useState<string | null>(null);
  const [campaign, setCampaign] = useState<any>(null);
  const [myCharacters, setMyCharacters] = useState<Character[]>([]);
  const [itemTemplates, setItemTemplates] = useState<any[]>([]);
  const [skillTemplates, setSkillTemplates] = useState<any[]>([]);
  const [raceTemplates, setRaceTemplates] = useState<any[]>([]);
  const [classTemplates, setClassTemplates] = useState<any[]>([]);

  useEffect(() => {
    setToken(typeof window !== 'undefined' ? localStorage.getItem('rpg_token') : null);
  }, []);

  const refreshCampaign = useCallback((t: string) => {
    api.getCampaign(code, t).then(setCampaign).catch((error: any) => {
      // Si el token es inválido, limpiar y volver al login
      if (error.message?.includes('401') || error.message?.includes('Unauthorized')) {
        console.warn('Token inválido detectado, limpiando localStorage...');
        localStorage.removeItem('rpg_token');
        setToken(null);
      } else {
        setCampaign(null);
      }
    });
  }, [code]);

  useEffect(() => {
    if (!token) return;
    refreshCampaign(token);
    api.getMyCharacters(token).then(setMyCharacters as any);
    api.getContent('items').then(setItemTemplates as any);
    api.getContent('skills').then(setSkillTemplates as any);
    api.getContent('races').then(setRaceTemplates as any);
    api.getContent('classes').then(setClassTemplates as any);
  }, [code, token, refreshCampaign]);

  const socket = useCampaignSocket({ token, campaignCode: code });
  const { lobby, gameStarted, campaignChangedAt, resourceUpdate, itemGranted } = socket;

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

  if (!token) return <AuthGate code={code} onAuth={setToken} />;
  if (!campaign) return <Loading text={`Cargando sala ${code}…`} />;

  const userId = decodeUserId(token);
  const membership = (lobby?.members ?? campaign.members)?.find((m: any) => m.userId === userId);
  const status = lobby?.status ?? campaign.status;

  if (!membership) {
    return <JoinPrompt code={code} token={token} myCharacters={myCharacters} onJoined={() => refreshCampaign(token)} />;
  }

  if (status === 'LOBBY') {
    return (
      <WaitingRoom
        campaign={campaign}
        membership={membership}
        members={lobby?.members ?? campaign.members}
        socket={socket}
      />
    );
  }

  if (!membership.character) {
    return <Loading text="Esperando a que se confirme tu personaje…" />;
  }

  return <PlayerGame code={code} campaign={campaign} character={membership.character} socket={socket} token={token} itemTemplates={itemTemplates} skillTemplates={skillTemplates} raceTemplates={raceTemplates} classTemplates={classTemplates} onCharacterChanged={() => refreshCampaign(token)} />;
}

function Loading({ text }: { text: string }) {
  return (
    <main className="min-h-screen flex items-center justify-center">
      <p className="text-parchment-500 font-display">{text}</p>
    </main>
  );
}

function AuthGate({ code, onAuth }: { code: string; onAuth: (t: string) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const result: any =
        mode === 'login' ? await api.login({ email, password }) : await api.register({ email, password, displayName });
      localStorage.setItem('rpg_token', result.accessToken);
      onAuth(result.accessToken);
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <form onSubmit={submit} className="panel w-full max-w-sm p-8 space-y-4">
        <h1 className="text-2xl text-gold-500">Sala {code}</h1>
        <p className="text-sm text-parchment-600">Inicia sesión o crea una cuenta para unirte.</p>

        {/* Selector de modo más visible */}
        <div className="flex gap-2 border-b border-stone-700 pb-3">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 py-2 text-sm font-medium transition-colors ${mode === 'login' ? 'text-gold-500 border-b-2 border-gold-500' : 'text-parchment-700 hover:text-parchment-500'}`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`flex-1 py-2 text-sm font-medium transition-colors ${mode === 'register' ? 'text-gold-500 border-b-2 border-gold-500' : 'text-parchment-700 hover:text-parchment-500'}`}
          >
            Crear cuenta
          </button>
        </div>

        {mode === 'register' && (
          <input placeholder="Nombre" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" required />
        )}
        <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" type="email" required />
        <input placeholder="Contraseña" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" minLength={8} required />
        {error && <p className="text-ember-400 text-sm">{error}</p>}
        <button className="btn-primary w-full">{mode === 'login' ? 'Entrar' : 'Crear cuenta'}</button>
      </form>
    </main>
  );
}

function JoinPrompt({ code, token, myCharacters, onJoined }: any) {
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
      onJoined();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="panel w-full max-w-md p-8 space-y-4">
        <h1 className="text-2xl text-gold-500">Unirse a {code}</h1>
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
        <input placeholder="Contraseña de la campaña (si tiene)" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        {error && <p className="text-ember-400 text-sm">{error}</p>}
        <button onClick={join} disabled={!characterId} className="btn-primary w-full disabled:opacity-40">Entrar a la sala de espera</button>
      </div>
    </main>
  );
}

function WaitingRoom({ campaign, membership, members, socket }: any) {
  const { setReadyLive } = socket;
  const router = useRouter();

  function handleLogout() {
    if (confirm('¿Salir de la sala de espera?')) {
      localStorage.removeItem('rpg_token');
      router.push('/lobby');
    }
  }

  return (
    <main className="min-h-screen flex flex-col p-4 max-w-3xl mx-auto">
      <header className="panel p-4 mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl text-gold-500">{campaign.name}</h1>
          <p className="text-xs font-mono text-parchment-700">Sala {campaign.code} · Esperando a que el Máster inicie la partida…</p>
        </div>
        <button
          onClick={handleLogout}
          className="text-xs text-parchment-700 hover:text-ember-400 transition-colors px-3 py-1 border border-stone-700 rounded-sm hover:border-ember-600"
          title="Salir"
        >
          Salir
        </button>
      </header>

      <div className="panel p-4 mb-4">
        <p className="text-sm text-parchment-500 mb-1">Tu personaje en esta partida</p>
        <p className="text-parchment-100 font-display text-lg mb-3">{membership.character?.name ?? 'Sin personaje asignado'}</p>
        <button onClick={() => setReadyLive(campaign.id, !membership.isReady)} className={membership.isReady ? 'btn-secondary' : 'btn-primary'}>
          {membership.isReady ? 'Cancelar preparado' : 'Marcarme como preparado'}
        </button>
      </div>

      <div className="panel p-4">
        <p className="text-sm text-parchment-500 mb-3">Jugadores en la sala</p>
        <ul className="space-y-1 text-sm font-mono">
          {members.map((m: any) => (
            <li key={m.id} className="flex justify-between">
              <span>{m.user?.displayName ?? 'Jugador'} {m.character ? `— ${m.character.name}` : ''}</span>
              <span className={m.isReady ? 'text-arcane-400' : 'text-parchment-700'}>{m.isReady ? 'Preparado' : 'Esperando'}</span>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}

function PlayerGame({ code, campaign, character, socket, token, itemTemplates, skillTemplates, raceTemplates, classTemplates, onCharacterChanged }: { code: string; campaign: any; character: Character; socket: any; token: string; itemTemplates: any[]; skillTemplates: any[]; raceTemplates: any[]; classTemplates: any[]; onCharacterChanged: () => void }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('personaje');
  const [chatDraft, setChatDraft] = useState('');
  const [fullStats, setFullStats] = useState<{ base: any; bonus: any; effective: any; maxHp: number; maxMp: number } | null>(null);
  const { combatState, events, messages, diceRolls, sendMessage, rollDice, useSkill, basicAttack, endTurn, combatError, clearCombatError, characterHp } = socket;
  const liveHp = characterHp[character.id]?.currentHp ?? character.currentHp;

  useEffect(() => {
    api.getFullStats(character.id, token).then(setFullStats as any);
  }, [character]);

  const myTurn = useMemo(() => {
    if (!combatState) return false;
    const current = combatState.participants?.[combatState.turnIndex];
    return current?.character?.id === character.id;
  }, [combatState, character]);

  function handleLogout() {
    if (confirm('¿Salir de la partida? Cualquier cambio no guardado se perderá.')) {
      localStorage.removeItem('rpg_token');
      router.push('/lobby');
    }
  }

  return (
    <main className="min-h-screen flex flex-col">
      <header className="panel m-4 p-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl text-gold-500">{character.name}</h1>
          <p className="text-xs font-mono text-parchment-700">Nv.{character.level} · {localizeName(raceTemplates, character.raceId)} · {localizeName(classTemplates, character.classId)} · <span className="text-gold-500">{character.gold} oro</span></p>
        </div>
        <div className="flex items-center gap-3">
          {combatState && (
            <div className={`px-3 py-1 rounded-sm text-sm font-mono ${myTurn ? 'bg-ember-500' : 'bg-stone-800 text-parchment-500'}`}>
              {myTurn ? '¡Tu turno!' : `Ronda ${combatState.round}`}
            </div>
          )}
          <button
            onClick={handleLogout}
            className="text-xs text-parchment-700 hover:text-ember-400 transition-colors px-3 py-1 border border-stone-700 rounded-sm hover:border-ember-600"
            title="Salir de la partida"
          >
            Salir
          </button>
        </div>
      </header>

      <div className="mx-4 mb-4 grid grid-cols-2 gap-3">
        <StatBar label="Vida" current={liveHp} max={fullStats?.maxHp ?? liveHp} color="ember" />
        <StatBar label="Recurso" current={character.currentMp} max={fullStats?.maxMp ?? character.currentMp} color="arcane" />
      </div>
      <div className="mx-4 mb-4">
        {/* XP acumulada real (nunca se reinicia) frente al umbral del siguiente nivel — ver lib/stats.ts:cumulativeXpForLevel */}
        <StatBar
          label="Experiencia"
          current={character.experience}
          max={character.level >= 20 ? character.experience : cumulativeXpForLevel(character.level + 1)}
          color="gold"
        />
      </div>

      <nav className="mx-4 flex gap-1 border-b border-stone-700 text-sm font-mono overflow-x-auto">
        {(['personaje', 'inventario', 'habilidades', 'nivel', 'misiones', 'chat', ...(combatState ? ['mapa'] : [])] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 capitalize whitespace-nowrap ${tab === t ? 'text-gold-500 border-b-2 border-gold-500' : 'text-parchment-700'}`}>{t}</button>
        ))}
      </nav>

      <div className="flex-1 m-4 panel p-6">
        {tab === 'personaje' && <StatsTab character={character} fullStats={fullStats} />}
        {tab === 'inventario' && <InventoryTab character={character} token={token} itemTemplates={itemTemplates} combatState={combatState} members={campaign.members ?? []} onChanged={onCharacterChanged} />}
        {tab === 'habilidades' && (
          <SkillsTab
            myTurn={myTurn}
            combatState={combatState}
            character={character}
            skillTemplates={skillTemplates}
            combatError={combatError}
            clearCombatError={clearCombatError}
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
            onEndTurn={() => combatState && endTurn(combatState.id)}
            token={token}
            onCharacterChanged={onCharacterChanged}
          />
        )}
        {tab === 'nivel' && <LevelPanel character={character} token={token} onChanged={onCharacterChanged} />}
        {tab === 'misiones' && (
          <ul className="space-y-2 text-sm text-parchment-500">
            {campaign.quests?.length ? campaign.quests.map((q: any) => (
              <li key={q.id} className="border border-stone-700 rounded-sm p-3">
                <p className={q.completed ? 'line-through text-stone-600' : 'text-parchment-100'}>{q.title}</p>
                {q.description && <p className="text-xs text-parchment-700">{q.description}</p>}
                {q.xpReward && <p className="text-xs text-arcane-400 mt-1">{q.xpReward} XP {q.rewardGranted ? 'ya entregada' : 'al completar'}</p>}
              </li>
            )) : <li className="text-stone-600">Sin misiones activas todavía.</li>}
          </ul>
        )}
        {tab === 'chat' && (
          <ChatTab
            messages={messages}
            draft={chatDraft}
            setDraft={setChatDraft}
            onSend={(channel: string) => { if (!chatDraft.trim()) return; sendMessage({ campaignId: campaign.id, channel, text: chatDraft, characterId: character.id }); setChatDraft(''); }}
            onRoll={(cmd: string) => rollDice(cmd, 'all')}
            rolls={diceRolls}
          />
        )}
        {tab === 'mapa' && combatState && (
          <MapTab combatState={combatState} characterId={character.id} moveParticipant={socket.move} />
        )}
      </div>

      {events[0] && <DecisionBanner event={events[0]} />}
    </main>
  );
}

function itemTooltip(def: any, statusTemplates: any[]): string {
  if (!def) return '';
  return [def.name, def.description, formatItemStatsMultiline(def, statusTemplates)].filter(Boolean).join('\n');
}

function InventoryTab({ character, token, itemTemplates, combatState, members, onChanged }: { character: any; token: string; itemTemplates: any[]; combatState: any; members: any[]; onChanged: () => void }) {
  const [statusTemplates, setStatusTemplates] = useState<any[]>([]);
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);
  const items = character.inventory ?? [];
  const equippedItems = items.filter((i: any) => i.equippedSlot !== null);
  const restItems = items.filter((i: any) => i.equippedSlot === null);

  useEffect(() => {
    api.getContent('status_effects').then(setStatusTemplates as any);
  }, []);

  async function run(action: () => Promise<any>) {
    setNotice(null);
    try {
      const result = await action();
      if (result?.message) setNotice({ text: result.message, isError: false });
      onChanged();
    } catch (err: any) {
      setNotice({ text: err.message || 'No se pudo hacer eso con el objeto.', isError: true });
    }
  }

  const toggleEquip = (item: any, def: any) =>
    run(() => api.equipItem(character.id, item.id, item.equippedSlot ? null : slotFor(def.equipable.slot, items), token));
  const use = (item: any, targetId?: string) => run(() => api.useItem(character.id, item.id, token, targetId));

  /** Objetivos posibles de un consumible, o null si no hay que elegir */
  function targetOptions(def: any): { id: string; name: string }[] | null {
    if (def?.usable?.target === 'enemy') {
      return (combatState?.participants ?? [])
        .filter((p: any) => p.enemy && !p.isAlly && p.enemy.currentHp > 0)
        .map((p: any) => ({ id: p.enemy.id, name: p.enemy.displayName ?? 'Enemigo' }));
    }
    if (def?.usable?.target === 'fallen_ally') {
      const allies = combatState ? combatState.participants.map((p: any) => p.character) : members.map((m: any) => m.character);
      return allies.filter((c: any) => c && c.id !== character.id && c.currentHp <= 0).map((c: any) => ({ id: c.id, name: c.name }));
    }
    return null;
  }

  function resolveDef(item: any) {
    return item.itemId ? itemTemplates.find((t: any) => t.id === item.itemId) : item.definition;
  }

  function Row(item: any) {
    const def = resolveDef(item);
    const name = def?.name ?? item.itemId;
    const equipable = !!(def?.equipable);
    const usable = !!(def?.usable);
    const isEquipped = item.equippedSlot !== null;
    const stats = def ? getItemStats(def, statusTemplates) : [];
    const options = usable ? targetOptions(def) : null;
    const targetId = options?.find((o) => o.id === targets[item.id])?.id ?? options?.[0]?.id;

    return (
      <li key={item.id} className="border border-stone-700 rounded-sm p-3" title={itemTooltip(def, statusTemplates)}>
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <p className="text-parchment-100">{name} {item.quantity > 1 ? `×${item.quantity}` : ''}</p>
            {def?.description && <p className="text-xs text-parchment-700 mb-1">{def.description}</p>}
            {stats.length > 0 && (
              <p className="text-xs text-arcane-400 font-mono">
                {stats.map((s, i) => (
                  <span key={i}>
                    {i > 0 && ' · '}
                    {s.label}: {s.value}
                  </span>
                ))}
              </p>
            )}
            {isEquipped && <p className="text-xs text-gold-500 mt-1">Equipado en: {slotName(item.equippedSlot)}</p>}
          </div>
          <div className="flex gap-2 text-xs shrink-0">
            {equipable && (
              <button onClick={() => toggleEquip(item, def)} className={isEquipped ? 'btn-secondary px-2 py-1' : 'btn-primary px-2 py-1'}>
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
                {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            )}
            {usable && (
              <button onClick={() => use(item, targetId)} disabled={options?.length === 0} className="btn-secondary px-2 py-1 disabled:opacity-40">Usar</button>
            )}
          </div>
        </div>
      </li>
    );
  }

  // Función para renderizar un slot (equipado o vacío)
  function EquipmentSlot(slot: typeof EQUIPMENT_SLOTS[0]) {
    const equippedItem = items.find((i: any) => i.equippedSlot === slot.key);

    if (equippedItem) {
      return Row(equippedItem);
    }

    // Slot vacío
    return (
      <li key={slot.key} className="border border-stone-800 border-dashed rounded-sm p-3 bg-stone-900/30">
        <div className="flex items-center gap-3 opacity-50">
          <span className="text-2xl">{slot.icon}</span>
          <div>
            <p className="text-xs text-parchment-600 font-mono">{slot.name}</p>
            <p className="text-xs text-stone-700">Vacío</p>
          </div>
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <p role="status" onClick={() => setNotice(null)} className={`text-sm rounded-sm px-3 py-2 border cursor-pointer ${notice.isError ? 'text-ember-400 bg-ember-600/10 border-ember-600' : 'text-arcane-400 bg-arcane-500/10 border-arcane-500'}`}>
          {notice.text}
        </p>
      )}
      <div>
        <p className="text-sm text-parchment-500 mb-2">Equipamiento ({equippedItems.length}/9 slots)</p>
        <ul className="space-y-2">
          {EQUIPMENT_SLOTS.map(slot => EquipmentSlot(slot))}
        </ul>
      </div>
      <div>
        <p className="text-sm text-parchment-500 mb-2">Resto del inventario</p>
        {restItems.length > 0 ? (
          <ul className="space-y-2">{restItems.map((item: any) => Row(item))}</ul>
        ) : (
          <p className="text-xs text-stone-600">Nada más en la mochila.</p>
        )}
      </div>
    </div>
  );
}

function LevelPanel({ character, token, onChanged }: { character: any; token: string; onChanged: () => void }) {
  const stats: [string, string][] = [
    ['str', 'FUE'], ['dex', 'DES'], ['con', 'CON'], ['int', 'INT'], ['wis', 'SAB'], ['cha', 'CAR'], ['spd', 'VEL'],
  ];

  const [error, setError] = useState<string | null>(null);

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
      <div>
        <p className="text-parchment-300 mb-1">Nivel {character.level} <span className="text-parchment-700 text-sm">(máximo 20)</span></p>
        <p className="text-xs text-parchment-700 mb-3">
          {character.unspentStatPoints > 0
            ? `Tienes ${character.unspentStatPoints} punto(s) de atributo sin repartir`
            : 'No tienes puntos de atributo pendientes ahora mismo — se ganan al subir de nivel.'}
        </p>
        {error && <p className="text-ember-400 text-sm mb-3">{error}</p>}
        <div className="grid grid-cols-4 gap-2">
          {stats.map(([key, label]) => (
            <div key={key} className="bg-stone-800 border border-stone-700 rounded-sm p-2 text-center">
              <p className="text-[10px] text-parchment-700">{label}</p>
              <p className="font-mono text-sm mb-1">{character[key]}</p>
              <button
                disabled={character.unspentStatPoints <= 0}
                onClick={() => allocate(key)}
                className="w-6 h-6 rounded-sm border border-gold-500 text-gold-500 text-xs disabled:opacity-30"
              >+</button>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-stone-800 border border-stone-700 rounded-sm p-4">
        <p className="text-parchment-300 mb-2">Árbol de Habilidades</p>
        <p className="text-xs text-parchment-600 mb-3">
          Las habilidades se gestionan desde la pestaña <strong className="text-gold-500">"Habilidades"</strong>.
          Allí encontrarás el árbol completo con todas las opciones disponibles para tu clase.
        </p>
        <p className="text-xs text-parchment-700">
          💡 Ganas 1 punto de habilidad cada 2 niveles. Nivel 20 máximo = 10 puntos totales.
        </p>
      </div>
    </div>
  );
}

function StatsTab({ character, fullStats }: { character: Character; fullStats: { base: any; bonus: any; effective: any; maxHp?: number } | null }) {
  const rows: [string, keyof typeof character][] = [
    ['FUE', 'str'], ['DES', 'dex'], ['CON', 'con'],
    ['INT', 'int'], ['SAB', 'wis'], ['CAR', 'cha'], ['VEL', 'spd'],
  ];

  return (
    <div className="grid grid-cols-4 gap-4 font-mono">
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
            <p className="text-[10px] text-parchment-700">modificador {formatModifier(mod)}</p>
          </div>
        );
      })}
    </div>
  );
}

function SkillsTab({ myTurn, combatState, character, skillTemplates, combatError, clearCombatError, onUseSkill, onBasicAttack, onEndTurn, token, onCharacterChanged }: any) {
  if (!combatState) {
    return (
      <div className="space-y-4">
        <p className="text-parchment-500 text-sm text-center">Fuera de combate. Puedes revisar y mejorar tus habilidades.</p>
        <SkillTree characterId={character.id} token={token} onSkillChosen={onCharacterChanged} />
      </div>
    );
  }

  const enemies = combatState.participants.filter((p: any) => p.enemy && !p.isAlly);
  const myParticipant = combatState.participants.find((p: any) => p.character?.id === character.id);
  const actionAvailable = myTurn && myParticipant && !myParticipant.usedMainAction;

  // Aplicar rankBonuses a las habilidades aprendidas
  function applyRankBonuses(skill: any, rank: number) {
    if (!skill.rankBonuses || rank <= 1) return skill;

    // Encontrar el rango más alto disponible que no exceda el rank actual
    const availableRanks = Object.keys(skill.rankBonuses)
      .map(Number)
      .filter(r => r <= rank)
      .sort((a, b) => b - a); // Ordenar descendente

    const applicableRank = availableRanks[0] || 1;
    const bonuses = skill.rankBonuses[applicableRank];

    if (!bonuses) return skill;

    // Aplicar los bonuses al skill
    return {
      ...skill,
      cost: bonuses.cost !== undefined ? bonuses.cost : skill.cost,
      damageDie: bonuses.damageDie || skill.damageDie,
      bonusDamageDie: bonuses.bonusDamageDie || skill.bonusDamageDie,
      damageMultiplier: bonuses.damageMultiplier || skill.damageMultiplier,
      accuracyBonus: bonuses.accuracyBonus || skill.accuracyBonus,
      critBonus: bonuses.critBonus || skill.critBonus,
      effects: bonuses.effects || skill.effects,
      currentRank: rank,
      maxRank: skill.maxRank || 10,
    };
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
  const allies = combatState.participants.filter((p: any) => p.character || (p.isAlly && p.enemy.currentHp > 0));

  function renderSkillButton(skill: any, targetId: string) {
    const affordable = (myParticipant?.character?.currentMp ?? character.currentMp) >= (skill.cost ?? 0);
    const rankDisplay = skill.currentRank > 1 ? ` Rango ${skill.currentRank}` : '';

    // Construir descripción detallada con stats
    let detailedDesc = (skill.description ?? 'Sin descripción.') + '\n\n';
    if (skill.cost) detailedDesc += `Coste: ${skill.cost} MP\n`;
    if (skill.damageDie) detailedDesc += `Daño base: ${skill.damageDie}\n`;
    if (skill.bonusDamageDie) detailedDesc += `Daño extra: ${skill.bonusDamageDie}\n`;
    if (skill.damageMultiplier && skill.damageMultiplier !== 1.0) {
      detailedDesc += `Multiplicador: ${skill.damageMultiplier}x\n`;
    }
    if (skill.accuracyBonus) detailedDesc += `Precisión: +${skill.accuracyBonus}\n`;
    if (skill.critBonus) detailedDesc += `Crítico: +${skill.critBonus}%\n`;
    if (skill.currentRank && skill.maxRank) {
      detailedDesc += `\n[${skill.currentRank}/${skill.maxRank}]`;
    }

    return (
      <SkillTooltip key={skill.id} description={detailedDesc}>
        <button
          disabled={!actionAvailable || !affordable}
          onClick={() => onUseSkill(skill.id, targetId)}
          className="btn-secondary text-xs disabled:opacity-40"
        >
          {skill.name}{rankDisplay} {skill.cost !== undefined ? `(${skill.cost === 0 ? 'Gratis' : skill.cost + ' MP'})` : ''}
        </button>
      </SkillTooltip>
    );
  }

  const last = combatState.lastAction;
  const lastWasMine = last && last.actor?.refId === character.id;

  return (
    <div className="space-y-4">
      {combatError && (
        <p className="text-sm text-ember-400 bg-ember-600/10 border border-ember-600 rounded-sm px-3 py-2 cursor-pointer" onClick={clearCombatError}>
          {combatError} (toca para cerrar)
        </p>
      )}

      {myParticipant && (
        <ActionTracker
          usedMainAction={myParticipant.usedMainAction}
          usedSecondaryAction={myParticipant.usedSecondaryAction}
          movementLeft={myParticipant.movementLeft}
        />
      )}

      {lastWasMine && (
        <p className={`text-sm px-3 py-2 rounded-sm border ${last.hit ? (last.isCritical ? 'border-gold-500 bg-gold-500/10 text-gold-500' : 'border-arcane-500 bg-arcane-500/10 text-arcane-400') : 'border-stone-600 bg-stone-800 text-parchment-500'}`}>
          {last.hit
            ? (last.isCritical ? `¡Crítico! ${last.damage} de daño.` : `Impacto: ${last.damage} de daño.`)
            : last.outOfRange
            ? `Fuera de alcance — te has movido ${last.moved} casilla(s) pero no llegas. Tu turno no se ha gastado.`
            : `Has fallado el ataque${last.moved ? ` (te acercaste ${last.moved} casilla(s))` : ''} — tu turno se ha usado, pero no ha impactado.`}
        </p>
      )}

      <p className="text-sm text-parchment-500">
        {!myTurn
          ? 'Espera tu turno…'
          : myParticipant?.usedMainAction
          ? 'Ya has actuado este turno — termina el turno cuando quieras.'
          : 'Elige un objetivo: ataque básico (gratis) o una habilidad (gasta maná). El sistema te acerca solo si puedes llegar.'}
      </p>
      <div className="space-y-3">
        {enemies.map((p: any) => (
          <div key={p.id} className="border border-stone-700 rounded-sm p-3">
            <p className="text-sm text-parchment-300 mb-2">{p.enemy.displayName ?? 'Enemigo'} ({p.enemy.currentHp} HP)<StatusList statuses={p.statuses} /></p>
            <div className="flex flex-wrap gap-2">
              <button disabled={!actionAvailable} onClick={() => onBasicAttack(p.id)} className="btn-secondary text-xs disabled:opacity-40">
                Ataque básico
              </button>
              {attackSkills.map((skill: any) => renderSkillButton(skill, p.id))}
            </div>
          </div>
        ))}
        {enemies.length === 0 && <p className="text-stone-600 text-sm">No hay enemigos en este combate.</p>}
        {allies.map((p: any) => {
          const isMe = p.character?.id === character.id;
          const skills = isMe ? [...selfSkills, ...allySkills] : allySkills;
          if (skills.length === 0) return null;
          return (
            <div key={p.id} className="border border-arcane-600 rounded-sm p-3">
              <p className="text-sm text-parchment-300 mb-2">{isMe ? 'Tú' : p.character?.name ?? p.enemy?.displayName} ({(p.character ?? p.enemy).currentHp} HP)<StatusList statuses={p.statuses} /></p>
              <div className="flex flex-wrap gap-2">{skills.map((skill: any) => renderSkillButton(skill, p.id))}</div>
            </div>
          );
        })}
      </div>
      {myTurn && <button onClick={onEndTurn} className="btn-primary text-sm">Terminar turno</button>}
    </div>
  );
}

function ChatTab({ messages, draft, setDraft, onSend, onRoll, rolls }: any) {
  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto space-y-2 mb-3 max-h-72">
        {messages.map((m: any) => <p key={m.id} className="text-sm text-parchment-300"><span className="text-parchment-700">[{m.channel}]</span> {m.text}</p>)}
        {rolls.map((r: any, i: number) => (
          <p key={i} className="text-sm text-gold-500 font-mono">
            🎲 {r.expression}: {r.result} {r.rolledBy ? (String(r.rolledBy).startsWith('→') ? r.rolledBy : `(${r.rolledBy})`) : ''}
          </p>
        ))}
      </div>
      <div className="flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Mensaje o /d20…" className="flex-1 bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm" />
        <button onClick={() => (draft.startsWith('/') ? onRoll(draft) : onSend('GROUP'))} className="btn-secondary text-sm">Enviar</button>
      </div>
    </div>
  );
}

function DecisionBanner({ event }: { event: any }) {
  if (event.type !== 'DECISION' || event.resolution) return null;
  const options: any[] = Array.isArray(event.options) ? event.options : [];
  return (
    <div className="panel m-4 p-4 border-gold-500">
      <p className="text-parchment-100 mb-2">{event.text}</p>
      <div className="flex gap-2 flex-wrap">
        {options.map((opt: any, i: number) => (
          <span key={i} className="px-3 py-1 bg-stone-800 rounded-sm text-sm text-parchment-500">
            {typeof opt === 'string' ? opt : opt.label}
          </span>
        ))}
      </div>
      <p className="text-xs text-stone-600 mt-2">El resultado lo decide el Máster.</p>
    </div>
  );
}

function MapTab({ combatState, characterId, moveParticipant }: { combatState: any; characterId: string; moveParticipant: (payload: { combatId: string; participantId: string; toX: number; toY: number }) => void }) {
  const [movingTo, setMovingTo] = useState<{ x: number; y: number } | null>(null);
  const [showOpportunityWarning, setShowOpportunityWarning] = useState(false);
  const currentParticipant = combatState.participants[combatState.turnIndex];
  const myParticipant = combatState.participants.find((p: any) => p.character?.id === characterId);
  const isMyTurn = currentParticipant?.character?.id === characterId;

  function checkOpportunityAttack(toX: number, toY: number) {
    if (!myParticipant) return false;
    const fromX = myParticipant.posX;
    const fromY = myParticipant.posY;

    // Buscar enemigos adyacentes a la posición actual
    const enemies = combatState.participants.filter((p: any) => p.enemy && !p.isAlly && p.enemy.currentHp > 0);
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
    if (!isMyTurn || !myParticipant) return;

    const occupied = combatState.participants.find((p: any) => p.posX === x && p.posY === y);
    if (occupied) return; // Celda ocupada

    const distance = Math.abs(x - myParticipant.posX) + Math.abs(y - myParticipant.posY);
    if (distance > myParticipant.movementLeft) {
      alert(`No tienes suficiente movimiento. Distancia: ${distance}, disponible: ${myParticipant.movementLeft}`);
      return;
    }

    if (checkOpportunityAttack(x, y)) {
      setMovingTo({ x, y });
      setShowOpportunityWarning(true);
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
    setShowOpportunityWarning(false);
  }

  return (
    <div className="space-y-4">
      <div className="text-center space-y-1">
        <p className="text-sm text-parchment-500">
          Ronda {combatState.round} · Turno de{' '}
          <span className="text-gold-500">{currentParticipant?.character?.name || currentParticipant?.enemy?.displayName}</span>
        </p>
        {myParticipant && (
          <p className="text-xs text-parchment-700">
            Tu posición: ({myParticipant.posX}, {myParticipant.posY}) · Movimiento: {myParticipant.movementLeft}
          </p>
        )}
        {isMyTurn && myParticipant && myParticipant.movementLeft > 0 && (
          <p className="text-xs text-arcane-400">Haz clic en una celda para moverte</p>
        )}
      </div>

      {combatState.lastAction?.isOpportunityAttack && (
        <div className="panel p-3 border-ember-600 bg-ember-900/20 text-sm">
          <p className="text-ember-400 font-bold">⚔ Ataque de Oportunidad</p>
          <p className="text-parchment-300 text-xs mt-1">
            <strong>{combatState.lastAction.enemyName || combatState.lastAction.actor?.enemy?.displayName || 'Enemigo'}</strong> ataca a <strong>{combatState.lastAction.targetName || 'objetivo'}</strong>
            {combatState.lastAction.hit ? (
              <>
                {' — '}Impacta por <span className="text-ember-500">{combatState.lastAction.damage}</span> de daño
                {combatState.lastAction.isCritical && ' (¡Crítico!)'}
              </>
            ) : (
              ' — ¡Falla!'
            )}
          </p>
        </div>
      )}

      {combatState.turnLog && combatState.turnLog.length > 0 && (
        <div className="panel p-3 border-purple-600 bg-purple-900/20 text-sm space-y-2">
          <p className="text-purple-400 font-bold">⚔ Turnos de Enemigos</p>
          {combatState.turnLog.map((action: any, idx: number) => (
            <p key={idx} className="text-parchment-300 text-xs">
              <strong>{action.actorName}</strong>
              {action.isSupport ? ` usa ${action.skillName}` : <> ataca a <strong>{action.targetName}</strong>{action.skillName ? ` con ${action.skillName}` : ''}</>}
              {action.isSupport ? null : action.hit ? (
                <>
                  {' — '}Impacta por <span className="text-ember-500">{action.damage}</span> de daño
                  {action.isCritical && ' (¡Crítico!)'}
                </>
              ) : (
                ' — ¡Falla!'
              )}
              {action.effects?.length > 0 && <span className="text-arcane-400">{' · '}{action.effects.join(' · ')}</span>}
            </p>
          ))}
        </div>
      )}

      <CombatGrid
        participants={combatState.participants}
        currentTurnParticipantId={currentParticipant?.id}
        ownParticipantId={myParticipant?.id}
        onCellClick={isMyTurn && myParticipant && myParticipant.movementLeft > 0 ? handleCellClick : undefined}
      />

      {showOpportunityWarning && movingTo && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="panel w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg text-ember-500">⚠ Ataque de oportunidad</h3>
            <p className="text-sm text-parchment-300">
              Al moverte, te alejarás de un enemigo adyacente. Esto provocará un <strong>ataque de oportunidad</strong> contra ti.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setShowOpportunityWarning(false);
                  setMovingTo(null);
                }}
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
        <p>● Personajes · ◆ Invocaciones aliadas · ▲ Enemigos · ✕ Caídos · Tu nombre va subrayado</p>
        <p className="text-gold-500">Borde dorado = turno actual</p>
      </div>
    </div>
  );
}
