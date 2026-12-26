'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { useCampaignSocket } from '@/hooks/useCampaignSocket';
import { localizeName } from '@/lib/stats';
import { participantEntity, participantName } from '@/lib/combat';
import { ChatPanel } from '@/components/shared/ChatPanel';
import { NpcPanel, NpcTurnControls } from './npc-panel';
import { getItemStats } from '@/lib/itemStats';

// Lazy load componentes de combate (solo se usan durante combate)
const TacticalGrid = dynamic(() => import('./tactical-grid').then(mod => ({ default: mod.TacticalGrid })), {
  loading: () => <div className="text-center text-parchment-500">Cargando grid táctico...</div>,
  ssr: false,
});

const CombatGrid = dynamic(() => import('@/components/shared/CombatGrid').then(mod => ({ default: mod.CombatGrid })), {
  loading: () => <div className="text-center text-parchment-500">Cargando mapa...</div>,
  ssr: false,
});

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
  const router = useRouter();
  const code = params.code.toUpperCase();
  const [token, setToken] = useState<string | null>(null);
  const [campaign, setCampaign] = useState<any>(null);
  const [enemyTemplates, setEnemyTemplates] = useState<any[]>([]);
  const [itemTemplates, setItemTemplates] = useState<any[]>([]);
  const [raceTemplates, setRaceTemplates] = useState<any[]>([]);
  const [classTemplates, setClassTemplates] = useState<any[]>([]);
  const [skillTemplates, setSkillTemplates] = useState<any[]>([]);
  const [showEncounterModal, setShowEncounterModal] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [showNarrativeModal, setShowNarrativeModal] = useState(false);

  useEffect(() => {
    setToken(typeof window !== 'undefined' ? localStorage.getItem('rpg_token') : null);
  }, []);

  const socket = useCampaignSocket({ token, campaignCode: code });
  const {
    combatState, events, presence, diceRolls, lobby, gameStarted, combatOutcome,
    startCombat, dmAdjustHp, forceEndCombat, endTurn, raiseEvent, resolveEventLive, rollDice,
    setReadyLive, kickPlayerLive, startGameLive, hydrateCombat, notifyCampaignChanged,
    dmAdjustCharacterHp, characterHp, campaignChangedAt, basicAttack, move, combatError, clearCombatError,
    messages, sendMessage, diceError, hydrateHistory,
  } = socket;

  const refresh = useCallback((t: string) => {
    api.getCampaign(code, t).then((c: any) => {
      setCampaign(c);
      if (c.status === 'COMBAT') {
        api.getActiveCombat(c.id, t).then((combat: any) => {
          if (combat) hydrateCombat(combat);
        });
      }
    }).catch((error: any) => {
      // Si el token es inválido, limpiar y volver al login
      if (error.message?.includes('401') || error.message?.includes('Unauthorized')) {
        console.warn('Token inválido detectado, limpiando localStorage...');
        localStorage.removeItem('rpg_token');
        setToken(null);
      }
    });
  }, [code, hydrateCombat]);

  useEffect(() => {
    if (!token) return;
    refresh(token);
    api.getContent('enemies').then(setEnemyTemplates as any);
    api.getContent('items').then(setItemTemplates as any);
    api.getContent('races').then(setRaceTemplates as any);
    api.getContent('classes').then(setClassTemplates as any);
    api.getContent('skills').then(setSkillTemplates as any);
  }, [code, token, refresh]);

  // `lobby_updated` trae los miembros al día; se vuelca en `campaign` para que
  // los refrescos posteriores (oro, XP, objetos) no queden tapados por él.
  useEffect(() => {
    if (lobby) setCampaign((prev: any) => prev && { ...prev, status: lobby.status, members: lobby.members });
  }, [lobby]);

  const campaignId = campaign?.id;
  useEffect(() => {
    if (campaignId) hydrateHistory(campaignId, campaign.events ?? []);
    // solo al cargar la campaña: a partir de ahí todo llega por socket
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, hydrateHistory]);

  useEffect(() => {
    if (gameStarted && token) refresh(token);
  }, [gameStarted, token, refresh]);

  useEffect(() => {
    if (campaignChangedAt && token) refresh(token);
  }, [campaignChangedAt, token, refresh]);

  if (!token) return <MasterLogin code={code} onAuth={setToken} />;
  if (!campaign) return <main className="min-h-screen flex items-center justify-center"><p className="text-parchment-500">Cargando…</p></main>;

  const { status, members } = campaign;

  function handleLogout() {
    if (confirm('¿Salir del panel de máster? Cualquier cambio no guardado se perderá.')) {
      localStorage.removeItem('rpg_token');
      router.push('/lobby');
    }
  }

  if (status === 'LOBBY') {
    return (
      <WaitingRoomMaster
        campaign={campaign}
        members={members}
        onKick={(userId: string) => kickPlayerLive(campaign.id, userId)}
        onStart={() => startGameLive(campaign.id)}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <main className="min-h-screen p-4 grid grid-cols-3 gap-4">
      <header className="col-span-3 panel p-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl text-gold-500">{campaign.name}</h1>
          <p className="font-mono text-xs text-parchment-700">Sala {code}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-mono text-parchment-500">
            {presence.slice(-5).map((p, i) => (
              <span key={i} className="px-2 py-1 bg-stone-800 rounded-sm">{p.displayName} {p.event === 'joined' ? '↩' : '↪'}</span>
            ))}
          </div>
          <button
            onClick={handleLogout}
            className="text-xs text-parchment-700 hover:text-ember-400 transition-colors px-3 py-1 border border-stone-700 rounded-sm hover:border-ember-600"
            title="Salir"
          >
            Salir
          </button>
        </div>
      </header>

      <section className="panel p-4">
        <h2 className="text-parchment-300 mb-3">Encuentro</h2>
        <p className="text-sm text-parchment-500 mb-3">
          Una campaña vive muchos combates a lo largo de la historia. Abre el constructor de encuentros para elegir quién participa, añadir enemigos nuevos del catálogo y aplicar modificadores antes de tirar iniciativa.
        </p>
        <button onClick={() => setShowEncounterModal(true)} className="btn-primary" disabled={!!combatState}>
          {combatState ? 'Ya hay un combate en curso' : 'Nuevo encuentro'}
        </button>
      </section>

      <section className="panel p-4">
        <h2 className="text-parchment-300 mb-3">Combate activo</h2>
        {combatOutcome && !combatState && (
          <p className={`text-sm mb-3 ${combatOutcome === 'victory' ? 'text-arcane-400' : combatOutcome === 'defeat' ? 'text-ember-400' : 'text-parchment-500'}`}>
            {combatOutcome === 'victory' ? '⚔ Victoria — todos los enemigos han caído.' : combatOutcome === 'defeat' ? '💀 Derrota — todos los personajes han caído.' : 'Combate finalizado.'}
          </p>
        )}
        {combatState ? (
          <CombatControl
            combatState={combatState}
            onAdjustHp={(participantId: string, delta: number) => dmAdjustHp(participantId, combatState.id, delta)}
            onEndTurn={() => endTurn(combatState.id)}
            onFinish={() => forceEndCombat(combatState.id)}
            error={combatError}
            onNpcAttack={(actorParticipantId: string, targetParticipantId: string) => {
              clearCombatError();
              basicAttack({ combatId: combatState.id, actorParticipantId, targetParticipantId });
            }}
            onNpcMove={(participantId: string, toX: number, toY: number) => {
              clearCombatError();
              move({ combatId: combatState.id, participantId, toX, toY });
            }}
          />
        ) : (
          <p className="text-stone-600 text-sm">Ningún combate en curso.</p>
        )}
      </section>

      <section className="panel p-4">
        <h2 className="text-parchment-300 mb-3">Dados</h2>
        <DicePanel onRoll={rollDice} rolls={diceRolls} />
      </section>

      <section className="col-span-2 panel p-4">
        <h2 className="text-parchment-300 mb-3">Narrativa</h2>
        <button onClick={() => setShowNarrativeModal(true)} className="btn-primary mb-4">Nuevo evento narrativo</button>
        <EventLog events={events} members={members} itemTemplates={itemTemplates} token={token} onResolve={resolveEventLive} onItemGranted={() => { refresh(token); notifyCampaignChanged(); }} />
      </section>

      <section className="panel p-4">
        <h2 className="text-parchment-300 mb-3">Jugadores</h2>
        <ul className="space-y-2 text-sm font-mono">
          {members.filter((m: any) => m.character).map((m: any) => {
            const live = characterHp[m.character.id];
            const hp = live?.currentHp ?? m.character.currentHp;
            const alive = live?.isAlive ?? m.character.isAlive;
            return (
              <li key={m.id}>
                <button onClick={() => setSelectedMemberId(m.id)} className="w-full flex justify-between hover:text-gold-500 text-left">
                  <span className={alive ? '' : 'text-stone-600 line-through'}>{m.character.name}</span>
                  <span className={hp <= 0 ? 'text-ember-500' : 'text-parchment-500'}>{hp} HP</span>
                </button>
              </li>
            );
          })}
          {members.filter((m: any) => m.character).length === 0 && <li className="text-stone-600">Nadie con personaje asignado todavía.</li>}
        </ul>
      </section>

      <section className="col-span-2 panel p-4">
        <h2 className="text-parchment-300 mb-3">NPC</h2>
        <NpcPanel
          campaignId={campaign.id}
          npcs={campaign.npcs ?? []}
          combatState={combatState}
          token={token}
          onChanged={() => { refresh(token); notifyCampaignChanged(); }}
        />
      </section>

      <section className="panel p-4">
        <h2 className="text-parchment-300 mb-3">Chat</h2>
        <ChatPanel
          messages={messages}
          channels={['GROUP', 'GLOBAL', 'COMBAT']}
          error={diceError}
          onSend={(channel, text) => sendMessage({ campaignId: campaign.id, channel, text })}
          onRoll={(command) => rollDice(command, 'all')}
        />
      </section>

      <section className="panel p-4 col-span-3">
        <h2 className="text-parchment-300 mb-3">Misiones</h2>
        <QuestsPanel campaign={campaign} token={token} onChanged={() => { refresh(token); notifyCampaignChanged(); }} />
      </section>

      {showEncounterModal && (
        <EncounterModal
          campaign={campaign}
          members={members}
          enemyTemplates={enemyTemplates}
          skillTemplates={skillTemplates}
          token={token}
          onClose={() => setShowEncounterModal(false)}
          onCampaignChanged={() => { refresh(token); notifyCampaignChanged(); }}
          onStart={(characterIds: string[], enemyInstanceIds: string[], npcIds: string[], initiativeModifiers: Record<string, number>, initialPositions: Record<string, { x: number; y: number }>) => {
            startCombat({ campaignId: campaign.id, characterIds, enemyInstanceIds, npcIds, initiativeModifiers, initialPositions });
            setShowEncounterModal(false);
          }}
        />
      )}

      {selectedMemberId && (
        <PlayerDetailModal
          member={members.find((m: any) => m.id === selectedMemberId)}
          characterHp={characterHp}
          token={token}
          itemTemplates={itemTemplates}
          raceTemplates={raceTemplates}
          classTemplates={classTemplates}
          onClose={() => setSelectedMemberId(null)}
          onAdjustHp={(characterId: string, delta: number) => dmAdjustCharacterHp(characterId, delta)}
          onItemGranted={() => { refresh(token); notifyCampaignChanged(); }}
        />
      )}

      {showNarrativeModal && (
        <NarrativeModal
          campaignId={campaign.id}
          itemTemplates={itemTemplates}
          onClose={() => setShowNarrativeModal(false)}
          onRaise={(payload: any) => {
            raiseEvent(payload);
            setShowNarrativeModal(false);
          }}
        />
      )}
    </main>
  );
}

function MasterLogin({ code, onAuth }: { code: string; onAuth: (t: string) => void }) {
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
        <h1 className="text-2xl text-gold-500">Panel de Máster · {code}</h1>
        <p className="text-sm text-parchment-600">Inicia sesión para dirigir esta campaña.</p>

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

function WaitingRoomMaster({ campaign, members, onKick, onStart, onLogout }: any) {
  const allReady = members.length > 0 && members.every((m: any) => m.isReady && m.character);
  return (
    <main className="min-h-screen p-4 max-w-3xl mx-auto">
      <header className="panel p-4 mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl text-gold-500">{campaign.name}</h1>
          <p className="text-xs font-mono text-parchment-700">Sala {campaign.code} · Sala de espera</p>
        </div>
        <button
          onClick={onLogout}
          className="text-xs text-parchment-700 hover:text-ember-400 transition-colors px-3 py-1 border border-stone-700 rounded-sm hover:border-ember-600"
          title="Salir"
        >
          Salir
        </button>
      </header>

      <div className="panel p-4 mb-4">
        <p className="text-sm text-parchment-500 mb-3">Jugadores conectados</p>
        <ul className="space-y-2 text-sm font-mono">
          {members.map((m: any) => (
            <li key={m.id} className="flex items-center justify-between">
              <span>{m.user?.displayName ?? 'Jugador'} {m.character ? `— ${m.character.name}` : '(sin personaje elegido)'}</span>
              <span className="flex items-center gap-3">
                <span className={m.isReady ? 'text-arcane-400' : 'text-parchment-700'}>{m.isReady ? 'Preparado' : 'Esperando'}</span>
                <button onClick={() => onKick(m.userId)} className="text-ember-400 hover:underline text-xs">Expulsar</button>
              </span>
            </li>
          ))}
          {members.length === 0 && <li className="text-stone-600">Todavía no se ha unido nadie. Comparte el código {campaign.code}.</li>}
        </ul>
      </div>

      <button onClick={onStart} disabled={!allReady} className="btn-primary disabled:opacity-40">
        {allReady ? 'Iniciar partida' : 'Esperando a que todos estén preparados con personaje elegido'}
      </button>
    </main>
  );
}

function EncounterModal({ campaign, members, enemyTemplates, skillTemplates, token, onClose, onCampaignChanged, onStart }: any) {
  const [selectedChars, setSelectedChars] = useState<string[]>([]);
  const [selectedEnemies, setSelectedEnemies] = useState<string[]>([]);
  const [selectedNpcs, setSelectedNpcs] = useState<string[]>([]);
  const [modifiers, setModifiers] = useState<Record<string, number>>({});
  const [addingEnemyId, setAddingEnemyId] = useState('');
  const [showPositioning, setShowPositioning] = useState(false);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const playerCharacters = members.filter((m: any) => m.character).map((m: any) => m.character);

  const availableNpcs = (campaign.npcs ?? []).filter((n: any) => n.currentHp > 0);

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

  async function addEnemyFromCatalog() {
    if (!addingEnemyId) return;
    await api.addEnemy(campaign.id, { enemyId: addingEnemyId }, token);
    setAddingEnemyId('');
    onCampaignChanged();
  }

  async function removeEnemyInstance(enemyInstanceId: string) {
    await api.removeEnemy(campaign.id, enemyInstanceId, token);
    setSelectedEnemies((prev) => prev.filter((id) => id !== enemyInstanceId));
    onCampaignChanged();
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-3xl max-h-[90vh] overflow-y-auto p-8 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl text-gold-500">Nuevo encuentro</h2>
          <button onClick={onClose} className="text-parchment-700 hover:text-parchment-300 text-xl leading-none">×</button>
        </div>

        <div>
          <p className="text-parchment-300 mb-2">Jugadores (vida actual)</p>
          <div className="grid grid-cols-2 gap-2">
            {playerCharacters.map((c: any) => (
              <label key={c.id} className={`flex items-center justify-between px-3 py-2 rounded-sm border cursor-pointer ${selectedChars.includes(c.id) ? 'border-gold-500 bg-stone-800' : 'border-stone-700'}`}>
                <span className="flex items-center gap-2">
                  <input type="checkbox" checked={selectedChars.includes(c.id)} onChange={() => toggle(selectedChars, setSelectedChars, c.id)} />
                  <span className="text-sm">{c.name} <span className="text-parchment-700">(Nv.{c.level})</span></span>
                </span>
                <span className="text-xs font-mono text-parchment-500">{c.currentHp} HP</span>
              </label>
            ))}
            {playerCharacters.length === 0 && <p className="text-stone-600 text-sm col-span-2">Nadie tiene personaje asignado todavía.</p>}
          </div>
          {selectedChars.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {selectedChars.map((id) => {
                const c = playerCharacters.find((x: any) => x.id === id);
                return (
                  <button key={id} onClick={() => toggleModifier(id, 10)} className={`text-xs px-2 py-1 rounded-sm border ${modifiers[id] === 10 ? 'border-gold-500 bg-stone-800 text-gold-500' : 'border-stone-700 text-parchment-700'}`}>
                    {c?.name}: Ventaja de iniciativa (+10) {modifiers[id] === 10 ? '✓' : ''}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {availableNpcs.length > 0 && (
          <div>
            <p className="text-parchment-300 mb-2">NPC que luchan junto al grupo (opcional)</p>
            <div className="grid grid-cols-2 gap-2">
              {availableNpcs.map((n: any) => (
                <label key={n.id} className={`flex items-center justify-between px-3 py-2 rounded-sm border cursor-pointer ${selectedNpcs.includes(n.id) ? 'border-parchment-500 bg-stone-800' : 'border-stone-700'}`}>
                  <span className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={selectedNpcs.includes(n.id)} onChange={() => toggle(selectedNpcs, setSelectedNpcs, n.id)} />
                    {n.name}
                  </span>
                  <span className="text-xs font-mono text-parchment-500">{n.currentHp} HP</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="text-parchment-300 mb-2">Enemigos ya colocados en la campaña</p>
          <div className="grid grid-cols-2 gap-2 mb-3">
            {campaign.enemies?.map((e: any) => (
              <div key={e.id} className={`flex items-center justify-between px-3 py-2 rounded-sm border ${selectedEnemies.includes(e.id) ? 'border-ember-500 bg-stone-800' : 'border-stone-700'}`}>
                <label className="flex items-center gap-2 cursor-pointer flex-1">
                  <input type="checkbox" checked={selectedEnemies.includes(e.id)} onChange={() => toggle(selectedEnemies, setSelectedEnemies, e.id)} />
                  <span className="text-sm">{e.displayName} <span className="text-parchment-700 text-xs">({e.currentHp} HP)</span></span>
                </label>
                <button onClick={() => removeEnemyInstance(e.id)} className="text-ember-400 hover:underline text-xs ml-2">Quitar</button>
              </div>
            ))}
            {(!campaign.enemies || campaign.enemies.length === 0) && <p className="text-stone-600 text-sm col-span-2">Ningún enemigo colocado todavía — añade uno del catálogo abajo.</p>}
          </div>
          {selectedEnemies.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {selectedEnemies.map((id) => {
                const e = campaign.enemies.find((x: any) => x.id === id);
                return (
                  <button key={id} onClick={() => toggleModifier(id, 10)} className={`text-xs px-2 py-1 rounded-sm border ${modifiers[id] === 10 ? 'border-ember-500 bg-stone-800 text-ember-400' : 'border-stone-700 text-parchment-700'}`}>
                    {e?.displayName}: Ventaja de iniciativa (+10) {modifiers[id] === 10 ? '✓' : ''}
                  </button>
                );
              })}
            </div>
          )}

          <p className="text-parchment-300 mb-2 text-sm">Catálogo de enemigos</p>
          <EnemyCatalog enemyTemplates={enemyTemplates} skillTemplates={skillTemplates} selectedId={addingEnemyId} onSelect={setAddingEnemyId} />
          <button onClick={addEnemyFromCatalog} disabled={!addingEnemyId} className="btn-secondary text-sm disabled:opacity-40">Añadir a la campaña</button>
        </div>

        <div className="border-t border-stone-700 pt-4 mt-4">
          <button
            type="button"
            onClick={() => setShowPositioning(!showPositioning)}
            disabled={!selectedChars.length || !selectedEnemies.length}
            className="text-sm text-parchment-700 hover:text-parchment-500 disabled:opacity-40 mb-3"
          >
            {showPositioning ? '▼' : '▶'} Posicionamiento táctico (opcional)
          </button>

          {showPositioning && selectedChars.length > 0 && selectedEnemies.length > 0 && (
            <TacticalGrid
              characters={playerCharacters.filter((c: any) => selectedChars.includes(c.id))}
              npcs={availableNpcs.filter((n: any) => selectedNpcs.includes(n.id))}
              enemies={campaign.enemies.filter((e: any) => selectedEnemies.includes(e.id))}
              positions={positions}
              onPositionChange={setPositions}
            />
          )}
        </div>

        <div className="flex gap-2 justify-end pt-2 border-t border-stone-700 mt-4">
          <button onClick={onClose} className="btn-secondary">Cancelar</button>
          <button
            onClick={() => onStart(selectedChars, selectedEnemies, selectedNpcs, modifiers, positions)}
            disabled={!selectedChars.length || !selectedEnemies.length}
            className="btn-primary disabled:opacity-40"
          >
            Iniciar combate
          </button>
        </div>
      </div>
    </div>
  );
}

function GoldXpAdjuster({ characterId, token, onChanged }: any) {
  const [goldAmount, setGoldAmount] = useState('10');
  const [xpAmount, setXpAmount] = useState('10');
  const [error, setError] = useState<string | null>(null);

  async function adjustGold(sign: 1 | -1) {
    setError(null);
    try {
      const n = Math.max(0, parseInt(goldAmount, 10) || 0);
      await api.adjustGold(characterId, sign * n, token);
      onChanged();
    } catch (err: any) {
      setError(err.message || 'Error al ajustar oro');
    }
  }
  async function adjustXp(sign: 1 | -1) {
    setError(null);
    try {
      const n = Math.max(0, parseInt(xpAmount, 10) || 0);
      await api.adjustXp(characterId, sign * n, token);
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
            <input type="number" min={0} value={goldAmount} onChange={(e) => setGoldAmount(e.target.value)} className="w-16 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm text-center" />
            <button onClick={() => adjustGold(-1)} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-xs">−</button>
            <button onClick={() => adjustGold(1)} className="px-2 py-1 rounded-sm border border-gold-500 text-gold-500 hover:bg-gold-500/20 text-xs">+</button>
          </div>
        </div>
        <div>
          <p className="text-sm text-parchment-500 mb-2">Experiencia</p>
          <div className="flex items-center gap-1">
            <input type="number" min={0} value={xpAmount} onChange={(e) => setXpAmount(e.target.value)} className="w-16 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm text-center" />
            <button onClick={() => adjustXp(-1)} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-xs">−</button>
            <button onClick={() => adjustXp(1)} className="px-2 py-1 rounded-sm border border-arcane-500 text-arcane-400 hover:bg-arcane-600/20 text-xs">+</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function PlayerDetailModal({ member, characterHp, token, itemTemplates, raceTemplates, classTemplates, onClose, onAdjustHp, onItemGranted }: any) {
  const [amount, setAmount] = useState('10');
  const [itemId, setItemId] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!member?.character) return null;
  const c = member.character;
  const live = characterHp[c.id];
  const hp = live?.currentHp ?? c.currentHp;
  const n = Math.max(0, parseInt(amount, 10) || 0);

  async function grant() {
    if (!itemId) return;
    setError(null);
    try {
      await api.grantItem(c.id, { itemId }, token);
      setItemId('');
      onItemGranted();
    } catch (err: any) {
      setError(err.message || 'Error al dar objeto');
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-lg max-h-[90vh] overflow-y-auto p-8 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl text-gold-500">{c.name}</h2>
            <p className="text-xs font-mono text-parchment-700">{member.user?.displayName} · {localizeName(raceTemplates, c.raceId)} · {localizeName(classTemplates, c.classId)}</p>
          </div>
          <button onClick={onClose} className="text-parchment-700 hover:text-parchment-300 text-xl leading-none">×</button>
        </div>

        <div className="grid grid-cols-4 gap-2 font-mono text-center text-sm">
          <div className="bg-stone-800 rounded-sm py-2"><p className="text-parchment-700 text-xs">Nivel</p><p>{c.level}</p></div>
          <div className="bg-stone-800 rounded-sm py-2"><p className="text-parchment-700 text-xs">XP</p><p>{c.experience}</p></div>
          <div className="bg-stone-800 rounded-sm py-2"><p className="text-parchment-700 text-xs">Oro</p><p>{c.gold}</p></div>
          <div className="bg-stone-800 rounded-sm py-2"><p className="text-parchment-700 text-xs">Vida</p><p className={hp <= 0 ? 'text-ember-500' : ''}>{hp}</p></div>
        </div>

        <div>
          <p className="text-sm text-parchment-500 mb-2">Daño / curación narrativa (sin necesidad de combate)</p>
          <div className="flex items-center gap-2">
            <input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className="w-20 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm text-center" />
            <button onClick={() => onAdjustHp(c.id, -n)} className="px-3 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-sm">Dañar</button>
            <button onClick={() => onAdjustHp(c.id, n)} className="px-3 py-1 rounded-sm border border-arcane-500 text-arcane-400 hover:bg-arcane-600/20 text-sm">Curar</button>
          </div>
        </div>

        <GoldXpAdjuster characterId={c.id} token={token} onChanged={onItemGranted} />

        <div>
          <p className="text-sm text-parchment-500 mb-2">Inventario</p>
          <ul className="text-sm font-mono space-y-1 mb-3">
            {c.inventory?.length ? c.inventory.map((it: any) => {
              const def = it.itemId ? itemTemplates.find((t: any) => t.id === it.itemId) : it.definition;
              return (
                <li key={it.id} className="text-parchment-300 flex items-center gap-1">
                  <span>{def?.name ?? it.itemId}{it.quantity > 1 ? ` ×${it.quantity}` : ''}</span>
                  {it.equippedSlot && <span className="text-[10px] text-arcane-400 border border-arcane-500 rounded-sm px-1">{it.equippedSlot}</span>}
                </li>
              );
            }) : <li className="text-stone-600">Sin objetos todavía.</li>}
          </ul>

          <p className="text-xs text-stone-600 mb-2">Catálogo de objetos:</p>
          <ItemCatalog itemTemplates={itemTemplates} selectedId={itemId} onSelect={setItemId} />
          {error && <p className="text-ember-400 text-xs mb-2">{error}</p>}
          <button onClick={grant} disabled={!itemId} className="btn-secondary text-sm disabled:opacity-40">Dar objeto</button>
        </div>
      </div>
    </div>
  );
}

function QuestsPanel({ campaign, token, onChanged }: any) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [xpReward, setXpReward] = useState('');
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const quests = campaign.quests ?? [];
  const playerCharacters = campaign.members?.filter((m: any) => m.character).map((m: any) => m.character) ?? [];

  async function create() {
    if (!title.trim()) return;
    const data: any = { title, description };
    if (xpReward && parseInt(xpReward, 10) > 0) {
      data.xpReward = parseInt(xpReward, 10);
      data.selectedPlayers = selectedPlayers;
    }
    await api.createQuest(campaign.id, data, token);
    setTitle('');
    setDescription('');
    setXpReward('');
    setSelectedPlayers([]);
    setShowAdvanced(false);
    onChanged();
  }
  async function toggle(quest: any) {
    await api.setQuestCompleted(campaign.id, quest.id, !quest.completed, token);
    onChanged();
  }
  async function remove(quest: any) {
    await api.removeQuest(campaign.id, quest.id, token);
    onChanged();
  }

  function togglePlayer(characterId: string) {
    setSelectedPlayers(prev =>
      prev.includes(characterId) ? prev.filter(id => id !== characterId) : [...prev, characterId]
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex gap-2 flex-wrap">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título de la misión" className="flex-1 min-w-[160px] bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm" />
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descripción (opcional)" className="flex-1 min-w-[200px] bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm" />
        </div>

        <button type="button" onClick={() => setShowAdvanced(!showAdvanced)} className="text-xs text-parchment-700 hover:text-parchment-500">
          {showAdvanced ? '▼' : '▶'} Recompensa de XP (opcional)
        </button>

        {showAdvanced && (
          <div className="border border-stone-700 rounded-sm p-3 space-y-2">
            <div className="flex items-center gap-2">
              <label className="text-xs text-parchment-500">Experiencia al completar:</label>
              <input type="number" min={0} value={xpReward} onChange={(e) => setXpReward(e.target.value)} placeholder="0" className="w-24 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm" />
            </div>
            {xpReward && parseInt(xpReward, 10) > 0 && (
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

        <button onClick={create} className="btn-primary text-sm">Añadir misión</button>
      </div>

      <ul className="space-y-2 text-sm">
        {quests.map((q: any) => (
          <li key={q.id} className="flex items-center justify-between border border-stone-700 rounded-sm p-2">
            <div className="flex-1">
              <p className={q.completed ? 'line-through text-stone-600' : 'text-parchment-100'}>{q.title}</p>
              {q.description && <p className="text-xs text-parchment-700">{q.description}</p>}
              {q.xpReward && <p className="text-xs text-arcane-400 mt-1">🎯 {q.xpReward} XP al completar{q.selectedPlayers?.length > 0 ? ` (${q.selectedPlayers.length} jugadores)` : ' (todos)'}</p>}
            </div>
            <div className="flex gap-2 text-xs shrink-0">
              <button onClick={() => toggle(q)} className="btn-secondary px-2 py-1">{q.completed ? 'Reabrir' : 'Completar'}</button>
              <button onClick={() => remove(q)} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Eliminar</button>
            </div>
          </li>
        ))}
        {quests.length === 0 && <li className="text-stone-600">Todavía no hay misiones.</li>}
      </ul>
    </div>
  );
}

function CombatControl({ combatState, onAdjustHp, onEndTurn, onFinish, error, onNpcAttack, onNpcMove }: any) {
  const [showMap, setShowMap] = useState(false);
  const last = combatState.lastAction;
  const currentParticipant = combatState.participants[combatState.turnIndex];
  const npcTurn = currentParticipant?.npc?.controlledByMaster && currentParticipant.npc.currentHp > 0 ? currentParticipant : null;

  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <p className="text-parchment-500">Ronda {combatState.round} · Turno de {participantName(currentParticipant)}</p>
        <button
          onClick={() => setShowMap(!showMap)}
          className="text-xs px-2 py-1 rounded-sm border border-stone-600 hover:border-gold-500 text-parchment-500 hover:text-gold-500"
        >
          {showMap ? '▼ Ocultar' : '▶ Ver'} Mapa
        </button>
      </div>

      {npcTurn && (
        <NpcTurnControls
          combatState={combatState}
          participant={npcTurn}
          error={error}
          onAttack={(targetId) => onNpcAttack(npcTurn.id, targetId)}
          onEndTurn={onEndTurn}
        />
      )}

      {showMap && (
        <div className="border border-stone-700 rounded-sm p-3 bg-stone-900">
          <MapTab combatState={combatState} characterId={null} onCellClick={npcTurn?.movementLeft > 0 ? (x, y) => onNpcMove(npcTurn.id, x, y) : undefined} />
        </div>
      )}

      {last && (
        <div className="bg-stone-800 border border-stone-700 rounded-sm p-2 font-mono text-xs text-parchment-500">
          {last.outOfRange ? (
            <p>📏 Fuera de alcance — se movió {last.moved} casilla(s) pero no llegó. No ha gastado el turno.</p>
          ) : (
            <p>🎲 {last.isBasicAttack ? 'Ataque básico' : 'Habilidad'} (d20): {last.attackRoll} + {last.attackerModifier} ({last.attackStatAbbr}) = {last.attackTotal} vs Armadura {last.targetArmor}{last.moved ? ` (se movió ${last.moved})` : ''} → {last.hit ? (last.isCritical ? '¡Crítico!' : 'Impacto') : 'Fallo'}</p>
          )}
          {last.hit && (last.isBasicAttack || last.damageSource === 'weapon') && (
            <p>🎲 Arma ({last.weaponNotation}): {last.weaponRolls?.join(' + ')}{last.weaponStatModifier ? ` + ${last.weaponStatModifier.value} (${last.weaponStatModifier.abbr})` : ''}{last.weaponFlatModifier ? ` + ${last.weaponFlatModifier}` : ''}{last.bonusDamageRoll ? ` + ${last.bonusDamageRoll} (bono d${last.bonusDamageDie})` : ''} → {last.damage} de daño total</p>
          )}
          {last.hit && !last.isBasicAttack && last.damageSource !== 'weapon' && (
            <p>🎲 Daño (d{last.damageDie}): {last.damageRoll}{last.mainStatValue ? ` + ${last.mainStatValue} (${last.mainStatAbbr})` : ''} → {last.damage} de daño total</p>
          )}
        </div>
      )}

      {combatState.turnLog && combatState.turnLog.length > 0 && (
        <div className="bg-purple-900/20 border border-purple-600 rounded-sm p-2 text-xs space-y-1">
          <p className="text-purple-400 font-bold">⚔ Turnos de enemigos y NPC:</p>
          {combatState.turnLog.map((action: any, idx: number) => (
            <p key={idx} className="font-mono text-parchment-400">
              <strong>{action.actorName}</strong> → <strong>{action.targetName}</strong>{action.skillName ? ` (${action.skillName})` : ''}
              {action.hit ? (
                <>
                  {' '}✓ {action.damage} daño
                  {action.isCritical && ' (¡Crítico!)'}
                </>
              ) : (
                ' ✗ Falla'
              )}
            </p>
          ))}
        </div>
      )}

      <ul className="space-y-2 max-h-64 overflow-y-auto">
        {combatState.participants.map((p: any) => (
          <ParticipantHpRow key={p.id} participant={p} onAdjustHp={onAdjustHp} />
        ))}
      </ul>
      <div className="flex gap-2">
        <button onClick={onEndTurn} className="btn-secondary text-sm">Forzar avance de turno</button>
        <button onClick={onFinish} className="px-3 py-2 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-sm">Finalizar combate</button>
      </div>
    </div>
  );
}

function ParticipantHpRow({ participant: p, onAdjustHp }: any) {
  const [amount, setAmount] = useState('10');
  const hp = participantEntity(p)?.currentHp ?? 0;
  const n = Math.max(0, parseInt(amount, 10) || 0);

  return (
    <li className="flex items-center justify-between font-mono gap-2">
      <span className="truncate">{participantName(p)}</span>
      <span className="flex items-center gap-1 shrink-0">
        <span className="text-parchment-300">{hp} HP</span>
        <input
          type="number"
          min={0}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-14 bg-stone-800 border border-stone-600 rounded-sm px-1 py-0.5 text-xs text-center"
        />
        <button onClick={() => onAdjustHp(p.id, -n)} className="px-2 py-0.5 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-xs">Dañar</button>
        <button onClick={() => onAdjustHp(p.id, n)} className="px-2 py-0.5 rounded-sm border border-arcane-500 text-arcane-400 hover:bg-arcane-600/20 text-xs">Curar</button>
      </span>
    </li>
  );
}

function DicePanel({ onRoll, rolls }: any) {
  const [visibility, setVisibility] = useState<'all' | 'master_only' | 'player_only'>('all');
  const dice = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];
  return (
    <div className="space-y-3 text-sm">
      <div className="flex gap-2 flex-wrap">
        {dice.map((cmd) => (
          <button key={cmd} onClick={() => onRoll(`/${cmd}`, visibility)} className="btn-secondary font-mono text-xs">{cmd}</button>
        ))}
      </div>
      <select value={visibility} onChange={(e) => setVisibility(e.target.value as any)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-xs">
        <option value="all">Visible para todos</option>
        <option value="master_only">Solo Máster</option>
        <option value="player_only">Solo jugador</option>
      </select>
      <ul className="max-h-40 overflow-y-auto space-y-1 font-mono text-xs text-parchment-500">
        {rolls.slice(-10).map((r: any, i: number) => <li key={i}>{r.expression} → {r.result}</li>)}
      </ul>
    </div>
  );
}

function NarrativeModal({ campaignId, itemTemplates, onClose, onRaise }: any) {
  const [text, setText] = useState('');
  const [isDecision, setIsDecision] = useState(false);
  const [optionLabels, setOptionLabels] = useState<string[]>(['']);
  const [optionItems, setOptionItems] = useState<Record<number, { mode: 'none' | 'catalog' | 'custom'; itemId?: string; definition?: any }>>({});

  function updateOptionLabel(i: number, value: string) {
    setOptionLabels((prev) => prev.map((o, idx) => (idx === i ? value : o)));
  }

  function updateOptionItem(i: number, patch: any) {
    setOptionItems((prev) => ({ ...prev, [i]: { ...(prev[i] ?? { mode: 'none' }), ...patch } }));
  }

  function submit() {
    if (!text.trim()) return;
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
    }
    onRaise({ campaignId, type: isDecision ? 'DECISION' : 'NARRATION', text, options });
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-2xl max-h-[90vh] overflow-y-auto p-8 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl text-gold-500">Nuevo evento narrativo</h2>
          <button onClick={onClose} className="text-parchment-700 hover:text-parchment-300 text-xl leading-none">×</button>
        </div>

        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Oís un ruido detrás de la puerta…" className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 h-24 text-sm" />

        <label className="flex items-center gap-2 text-sm text-parchment-500">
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

        <div className="flex gap-2 justify-end pt-2 border-t border-stone-700">
          <button onClick={onClose} className="btn-secondary">Cancelar</button>
          <button onClick={submit} className="btn-primary">Lanzar evento</button>
        </div>
      </div>
    </div>
  );
}

function EventLog({ events, members, itemTemplates, token, onResolve, onItemGranted }: any) {
  return (
    <ul className="space-y-3 max-h-96 overflow-y-auto">
      {events.map((ev: any) => (
        <EventLogItem key={ev.id} event={ev} members={members} itemTemplates={itemTemplates} token={token} onResolve={onResolve} onItemGranted={onItemGranted} />
      ))}
      {events.length === 0 && <li className="text-stone-600 text-sm">Todavía no se ha lanzado ningún evento.</li>}
    </ul>
  );
}

function EventLogItem({ event, members, itemTemplates, token, onResolve, onItemGranted }: any) {
  const [targetUserId, setTargetUserId] = useState('');
  const isPendingDecision = event.type === 'DECISION' && !event.resolution;
  const options: any[] = Array.isArray(event.options) ? event.options : [];
  const players = members.filter((m: any) => m.character);

  async function resolveWith(option: any) {
    const needsTarget = option.itemId || option.goldReward || option.xpReward;
    if (needsTarget) {
      const target = players.find((m: any) => m.userId === targetUserId);
      if (!target) return; // hace falta elegir a quién se le da
      if (option.itemId) {
        await api.grantItem(target.character.id, { itemId: option.itemId }, token);
      }
      if (option.goldReward) await api.adjustGold(target.character.id, option.goldReward, token);
      if (option.xpReward) await api.adjustXp(target.character.id, option.xpReward, token);
      onItemGranted();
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
      {event.resolution && <p className="text-xs text-arcane-400 mt-1">Resuelto: {event.resolution}</p>}
      {isPendingDecision && (
        <div className="mt-2 space-y-2">
          {players.length > 0 && (
            <select value={targetUserId} onChange={(e) => setTargetUserId(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-xs">
              <option value="">¿A quién se lo das si hay recompensa?</option>
              {players.map((m: any) => <option key={m.userId} value={m.userId}>{m.character.name}</option>)}
            </select>
          )}
          <div className="flex flex-wrap gap-2">
            {options.map((opt: any, i: number) => (
              <button key={i} onClick={() => resolveWith(opt)} className="px-3 py-1 rounded-sm border border-stone-600 text-xs text-parchment-300 hover:border-gold-500 hover:text-gold-500">
                {opt.label}{itemLabel(opt) ? ` (${itemLabel(opt)})` : ''}
              </button>
            ))}
          </div>
        </div>
      )}
    </li>
  );
}

function MapTab({ combatState, characterId, onCellClick }: { combatState: any; characterId: string | null; onCellClick?: (x: number, y: number) => void }) {
  const currentParticipant = combatState.participants[combatState.turnIndex];
  const myParticipant = characterId ? combatState.participants.find((p: any) => p.character?.id === characterId) : null;

  return (
    <div className="space-y-4">
      <div className="text-center space-y-1">
        <p className="text-sm text-parchment-500">
          Ronda {combatState.round} · Turno de{' '}
          <span className="text-gold-500">{participantName(currentParticipant)}</span>
        </p>
        {myParticipant && (
          <p className="text-xs text-parchment-700">
            Posición: ({myParticipant.posX}, {myParticipant.posY}) · Movimiento: {myParticipant.movementLeft}
          </p>
        )}
      </div>

      <CombatGrid
        participants={combatState.participants}
        currentTurnParticipantId={currentParticipant?.id}
        onCellClick={onCellClick}
      />

      <div className="text-xs text-parchment-700 space-y-1 text-center">
        <p>● Personajes · ◆ NPC · ▲ Enemigos · ✕ Caídos</p>
        <p className="text-gold-500">Borde dorado = turno actual</p>
      </div>
    </div>
  );
}

// Los arquetipos de backend/src/combat/enemy-ai.ts, en cristiano
const BEHAVIOR_NAMES: Record<string, string> = {
  aggressive_weakest: 'Agresivo',
  tank: 'Tanque',
  coward: 'Cobarde',
  boss: 'Jefe',
  spellcaster: 'Lanzador de hechizos',
  support: 'Apoyo',
};

function EnemyCatalog({ enemyTemplates, skillTemplates, selectedId, onSelect }: { enemyTemplates: any[]; skillTemplates: any[]; selectedId: string; onSelect: (id: string) => void }) {
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [showDetailModal, setShowDetailModal] = useState<any>(null);

  // Agrupar enemigos por categoría
  const categorizedEnemies = enemyTemplates.reduce((acc, enemy) => {
    const category = enemy.category || 'Sin Categoría';
    if (!acc[category]) acc[category] = [];
    acc[category].push(enemy);
    return acc;
  }, {} as Record<string, any[]>);

  const categories = Object.keys(categorizedEnemies).sort();

  return (
    <div className="space-y-2 max-h-96 overflow-y-auto mb-2">
      {categories.map((category) => (
        <div key={category} className="border border-stone-700 rounded-sm">
          <button
            onClick={() => setExpandedCategory(expandedCategory === category ? null : category)}
            className="w-full flex items-center justify-between p-2 hover:bg-stone-800 transition-colors"
          >
            <span className="text-sm text-parchment-300">{category} ({categorizedEnemies[category].length})</span>
            <span className="text-parchment-700">{expandedCategory === category ? '▼' : '▶'}</span>
          </button>
          {expandedCategory === category && (
            <div className="grid grid-cols-2 gap-2 p-2 border-t border-stone-700">
              {categorizedEnemies[category].map((enemy: any) => (
                <button
                  key={enemy.id}
                  onClick={() => onSelect(enemy.id)}
                  className={`text-left p-2 rounded-sm border text-xs transition-all ${selectedId === enemy.id ? 'border-gold-500 bg-stone-800' : 'border-stone-700 hover:border-gold-600'}`}
                >
                  <div className="flex justify-between items-start mb-1">
                    <p className="text-parchment-100">{enemy.name}</p>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowDetailModal(enemy);
                      }}
                      className="text-gold-600 hover:text-gold-400 text-xs"
                      title="Ver detalles"
                    >
                      ℹ
                    </button>
                  </div>
                  {enemy.description && <p className="text-parchment-600 text-xs mb-1 line-clamp-1">{enemy.description}</p>}
                  <p className="text-parchment-700 font-mono text-xs">HP {enemy.hp} · Atk {enemy.damage} · Def {enemy.defense} · Vel {enemy.speed}</p>
                  <p className="text-arcane-400 font-mono text-xs">XP: {enemy.xpReward}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      ))}

      {/* Detail Modal */}
      {showDetailModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50" onClick={() => setShowDetailModal(null)}>
          <div className="panel w-full max-w-lg p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <h3 className="text-xl text-gold-500 font-bold">{showDetailModal.name}</h3>
              <button onClick={() => setShowDetailModal(null)} className="text-parchment-500 hover:text-parchment-300 text-2xl leading-none">×</button>
            </div>
            <p className="text-sm text-parchment-500 font-mono">{showDetailModal.category}</p>
            <p className="text-sm text-parchment-300">{showDetailModal.description}</p>
            <div className="border-t border-stone-700 pt-3 space-y-2">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <span className="text-parchment-500">Puntos de vida:</span>
                <span className="text-gold-400 font-mono">{showDetailModal.hp}</span>
                <span className="text-parchment-500">Ataque:</span>
                <span className="text-gold-400 font-mono">{showDetailModal.damage}</span>
                <span className="text-parchment-500">Defensa (Armadura):</span>
                <span className="text-gold-400 font-mono">{showDetailModal.defense}</span>
                <span className="text-parchment-500">Velocidad:</span>
                <span className="text-gold-400 font-mono">{showDetailModal.speed}</span>
                <span className="text-parchment-500">Recompensa XP:</span>
                <span className="text-gold-400 font-mono">{showDetailModal.xpReward}</span>
                <span className="text-parchment-500">Comportamiento:</span>
                <span className="text-gold-400 font-mono">{BEHAVIOR_NAMES[showDetailModal.behavior] ?? showDetailModal.behavior}</span>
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
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [showDetailModal, setShowDetailModal] = useState<any>(null);

  const categorizedItems = itemTemplates.reduce((acc, item) => {
    const category = item.category || "Sin Categoría";
    if (!acc[category]) acc[category] = [];
    acc[category].push(item);
    return acc;
  }, {} as Record<string, any[]>);

  const categories = Object.keys(categorizedItems).sort();

  return (
    <div className="space-y-2 max-h-80 overflow-y-auto mb-2">
      {categories.map((category) => (
        <div key={category} className="border border-stone-700 rounded-sm">
          <button
            onClick={() => setExpandedCategory(expandedCategory === category ? null : category)}
            className="w-full flex items-center justify-between p-2 hover:bg-stone-800 transition-colors"
          >
            <span className="text-sm text-parchment-300">{category} ({categorizedItems[category].length})</span>
            <span className="text-parchment-700">{expandedCategory === category ? "▼" : "▶"}</span>
          </button>
          {expandedCategory === category && (
            <div className="grid grid-cols-1 gap-2 p-2 border-t border-stone-700 max-h-64 overflow-y-auto">
              {categorizedItems[category].map((item: any) => (
                <button
                  key={item.id}
                  onClick={() => onSelect(item.id)}
                  className={`text-left p-2 rounded-sm border text-xs transition-all ${selectedId === item.id ? "border-gold-500 bg-stone-800" : "border-stone-700 hover:border-gold-600"}`}
                >
                  <div className="flex justify-between items-start">
                    <span className="text-parchment-100 font-bold">{item.name}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowDetailModal(item);
                      }}
                      className="text-gold-600 hover:text-gold-400 text-xs ml-2"
                      title="Ver detalles"
                    >
                      ℹ
                    </button>
                  </div>
                  {item.description && <p className="text-parchment-600 text-xs mt-1 line-clamp-2">{item.description}</p>}
                  {(() => {
                    const stats = getItemStats(item);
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
              ))}
            </div>
          )}
        </div>
      ))}

      {showDetailModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50" onClick={() => setShowDetailModal(null)}>
          <div className="panel w-full max-w-lg p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <h3 className="text-xl text-gold-500 font-bold">{showDetailModal.name}</h3>
              <button onClick={() => setShowDetailModal(null)} className="text-parchment-500 hover:text-parchment-300 text-2xl leading-none">×</button>
            </div>
            <p className="text-sm text-parchment-500 font-mono">{showDetailModal.category}</p>
            <p className="text-sm text-parchment-300">{showDetailModal.description}</p>

            {(() => {
              const stats = getItemStats(showDetailModal);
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
                        <span className="text-gold-400 font-mono">{showDetailModal.equipable.slot}</span>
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

