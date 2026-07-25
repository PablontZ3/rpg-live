'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useCampaignSocket } from '@/hooks/useCampaignSocket';
import { StatBar } from '@/components/shared/StatBar';
import { Character } from '@/lib/types';

type Tab = 'personaje' | 'inventario' | 'habilidades' | 'misiones' | 'chat';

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

  useEffect(() => {
    setToken(typeof window !== 'undefined' ? localStorage.getItem('rpg_token') : null);
  }, []);

  function refreshCampaign(t: string) {
    api.getCampaign(code, t).then(setCampaign).catch(() => setCampaign(null));
  }

  useEffect(() => {
    if (!token) return;
    refreshCampaign(token);
    api.getMyCharacters(token).then(setMyCharacters as any);
    api.getContent('items').then(setItemTemplates as any);
    api.getContent('skills').then(setSkillTemplates as any);
  }, [code, token]);

  const socket = useCampaignSocket({ token, campaignCode: code });
  const { lobby, gameStarted } = socket;

  // Refresca la vista completa de campaña cuando el máster inicia la partida
  useEffect(() => {
    if (gameStarted && token) refreshCampaign(token);
  }, [gameStarted, token]);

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

  return <PlayerGame code={code} campaign={campaign} character={membership.character} socket={socket} token={token} itemTemplates={itemTemplates} skillTemplates={skillTemplates} onCharacterChanged={() => refreshCampaign(token)} />;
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
        mode === 'login' ? await api.login({ email, password }) : await api.register({ email, password, displayName, role: 'PLAYER' });
      localStorage.setItem('rpg_token', result.accessToken);
      localStorage.setItem('rpg_role', result.user.role);
      onAuth(result.accessToken);
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <form onSubmit={submit} className="panel w-full max-w-sm p-8 space-y-4">
        <h1 className="text-2xl text-gold-500">Sala {code}</h1>
        {mode === 'register' && (
          <input placeholder="Nombre" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        )}
        <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        <input placeholder="Contraseña" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        {error && <p className="text-ember-400 text-sm">{error}</p>}
        <button className="btn-primary w-full">{mode === 'login' ? 'Entrar' : 'Crear cuenta'}</button>
        <button type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')} className="text-xs text-parchment-700 underline w-full text-center">
          {mode === 'login' ? '¿Nuevo por aquí? Crea una cuenta' : 'Ya tengo cuenta'}
        </button>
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

  return (
    <main className="min-h-screen flex flex-col p-4 max-w-3xl mx-auto">
      <header className="panel p-4 mb-4">
        <h1 className="text-2xl text-gold-500">{campaign.name}</h1>
        <p className="text-xs font-mono text-parchment-700">Sala {campaign.code} · Esperando a que el Máster inicie la partida…</p>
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

function PlayerGame({ code, campaign, character, socket, token, itemTemplates, skillTemplates, onCharacterChanged }: { code: string; campaign: any; character: Character; socket: any; token: string; itemTemplates: any[]; skillTemplates: any[]; onCharacterChanged: () => void }) {
  const [tab, setTab] = useState<Tab>('personaje');
  const [chatDraft, setChatDraft] = useState('');
  const { combatState, events, messages, diceRolls, sendMessage, rollDice, useSkill, basicAttack, endTurn } = socket;

  const myTurn = useMemo(() => {
    if (!combatState) return false;
    const current = combatState.participants?.[combatState.turnIndex];
    return current?.character?.id === character.id;
  }, [combatState, character]);

  return (
    <main className="min-h-screen flex flex-col">
      <header className="panel m-4 p-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl text-gold-500">{character.name}</h1>
          <p className="text-xs font-mono text-parchment-700">Nv.{character.level} · {character.raceId} · {character.classId}</p>
        </div>
        {combatState && (
          <div className={`px-3 py-1 rounded-sm text-sm font-mono ${myTurn ? 'bg-ember-500' : 'bg-stone-800 text-parchment-500'}`}>
            {myTurn ? '¡Tu turno!' : `Ronda ${combatState.round}`}
          </div>
        )}
      </header>

      <div className="mx-4 mb-4 grid grid-cols-2 gap-3">
        <StatBar label="Vida" current={character.currentHp} max={100 + character.con * 10} color="ember" />
        <StatBar label="Maná" current={character.currentMp} max={50 + character.int * 10} color="arcane" />
      </div>

      <nav className="mx-4 flex gap-1 border-b border-stone-700 text-sm font-mono">
        {(['personaje', 'inventario', 'habilidades', 'misiones', 'chat'] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 capitalize ${tab === t ? 'text-gold-500 border-b-2 border-gold-500' : 'text-parchment-700'}`}>{t}</button>
        ))}
      </nav>

      <div className="flex-1 m-4 panel p-6">
        {tab === 'personaje' && <StatsTab character={character} />}
        {tab === 'inventario' && <InventoryTab character={character} token={token} itemTemplates={itemTemplates} onChanged={onCharacterChanged} />}
        {tab === 'habilidades' && (
          <SkillsTab
            myTurn={myTurn}
            combatState={combatState}
            character={character}
            skillTemplates={skillTemplates}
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
          />
        )}
        {tab === 'misiones' && (
          <ul className="space-y-2 text-sm text-parchment-500">
            {campaign.quests?.length ? campaign.quests.map((q: any) => <li key={q.id} className={q.completed ? 'line-through text-stone-600' : ''}>{q.title}</li>) : <li className="text-stone-600">Sin misiones activas todavía.</li>}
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
      </div>

      {events[0] && <DecisionBanner event={events[0]} />}
    </main>
  );
}

function InventoryTab({ character, token, itemTemplates, onChanged }: { character: any; token: string; itemTemplates: any[]; onChanged: () => void }) {
  const items = character.inventory ?? [];

  async function toggleEquip(item: any) {
    await api.equipItem(character.id, item.id, !item.equipped, token);
    onChanged();
  }
  async function use(item: any) {
    await api.useItem(character.id, item.id, token);
    onChanged();
  }

  if (items.length === 0) {
    return <p className="text-parchment-500 text-sm">Todavía no tienes ningún objeto. El Máster puede dártelos durante la partida.</p>;
  }

  return (
    <ul className="space-y-2">
      {items.map((item: any) => {
        const def = item.itemId ? itemTemplates.find((t: any) => t.id === item.itemId) : item.definition;
        const name = def?.name ?? item.itemId;
        const description = def?.description;
        const equipable = !!(def?.equipable);
        const usable = !!(def?.usable);
        return (
          <li key={item.id} className="border border-stone-700 rounded-sm p-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-parchment-100">{name} {item.quantity > 1 ? `×${item.quantity}` : ''}</p>
                {description && <p className="text-xs text-parchment-700">{description}</p>}
              </div>
              <div className="flex gap-2 text-xs">
                {equipable && (
                  <button onClick={() => toggleEquip(item)} className={item.equipped ? 'btn-secondary px-2 py-1' : 'btn-primary px-2 py-1'}>
                    {item.equipped ? 'Desequipar' : 'Equipar'}
                  </button>
                )}
                {usable && (
                  <button onClick={() => use(item)} className="btn-secondary px-2 py-1">Usar</button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function StatsTab({ character }: { character: Character }) {
  const stats: [string, number][] = [
    ['FUE', character.str], ['DES', character.dex], ['CON', character.con],
    ['INT', character.int], ['SAB', character.wis], ['CAR', character.cha], ['VEL', character.spd],
  ];
  return (
    <div className="grid grid-cols-4 gap-4 font-mono">
      {stats.map(([label, value]) => (
        <div key={label} className="text-center bg-stone-800 rounded-sm py-3 border border-stone-700">
          <p className="text-parchment-700 text-xs">{label}</p>
          <p className="text-2xl text-parchment-100">{value}</p>
        </div>
      ))}
    </div>
  );
}

function SkillsTab({ myTurn, combatState, character, skillTemplates, onUseSkill, onBasicAttack, onEndTurn }: any) {
  if (!combatState) return <p className="text-parchment-500 text-sm">No hay combate activo. Cuando el Máster inicie un encuentro, tus opciones de ataque aparecerán aquí.</p>;

  const enemies = combatState.participants.filter((p: any) => p.enemy);
  const learnedSkills = (character.learnedSkills ?? [])
    .map((ls: any) => skillTemplates.find((s: any) => s.id === ls.skillId))
    .filter(Boolean);

  return (
    <div className="space-y-4">
      <p className="text-sm text-parchment-500">
        {myTurn ? 'Elige un objetivo: ataque básico (gratis) o una habilidad (gasta maná).' : 'Espera tu turno…'}
      </p>
      <div className="space-y-3">
        {enemies.map((p: any) => (
          <div key={p.id} className="border border-stone-700 rounded-sm p-3">
            <p className="text-sm text-parchment-300 mb-2">{p.enemy.displayName ?? 'Enemigo'} ({p.enemy.currentHp} HP)</p>
            <div className="flex flex-wrap gap-2">
              <button disabled={!myTurn} onClick={() => onBasicAttack(p.id)} className="btn-secondary text-xs disabled:opacity-40">
                Ataque básico
              </button>
              {learnedSkills.map((skill: any) => {
                const affordable = character.currentMp >= (skill.cost ?? 0);
                return (
                  <button
                    key={skill.id}
                    disabled={!myTurn || !affordable}
                    onClick={() => onUseSkill(skill.id, p.id)}
                    className="btn-secondary text-xs disabled:opacity-40"
                    title={affordable ? '' : 'No tienes maná suficiente'}
                  >
                    {skill.name} {skill.cost ? `(${skill.cost} MP)` : ''}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {enemies.length === 0 && <p className="text-stone-600 text-sm">No hay enemigos en este combate.</p>}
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
        {rolls.map((r: any, i: number) => <p key={i} className="text-sm text-gold-500 font-mono">🎲 {r.rolledBy} tiró {r.expression} → {r.result}</p>)}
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
