'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useCampaignSocket } from '@/hooks/useCampaignSocket';

/**
 * Interfaz del Máster en directo (/master/[code])
 * ---------------------------------------------------------------------------
 * Requiere JWT con role: MASTER y ser el dueño de la campaña (se crea/edita
 * desde /master). Mientras la campaña está en LOBBY, se muestra el control
 * de sala de espera (quién está listo, expulsar, iniciar partida). En cuanto
 * arranca, se muestra el panel "director de juego" (encuentros, narrativa,
 * dados, HP).
 */
export default function MasterPage({ params }: { params: { code: string } }) {
  const code = params.code.toUpperCase();
  const [token, setToken] = useState<string | null>(null);
  const [campaign, setCampaign] = useState<any>(null);
  const [enemyTemplates, setEnemyTemplates] = useState<any[]>([]);

  useEffect(() => {
    setToken(typeof window !== 'undefined' ? localStorage.getItem('rpg_token') : null);
  }, []);

  function refresh(t: string) {
    api.getCampaign(code, t).then(setCampaign);
  }

  useEffect(() => {
    if (!token) return;
    refresh(token);
    api.getContent('enemies').then(setEnemyTemplates as any);
  }, [code, token]);

  const socket = useCampaignSocket({ token, campaignCode: code });
  const {
    combatState, events, presence, diceRolls, lobby, gameStarted, combatOutcome,
    startCombat, dmSetHp, forceEndCombat, endTurn, raiseEvent, rollDice,
    setReadyLive, kickPlayerLive, startGameLive,
  } = socket;

  useEffect(() => {
    if (gameStarted && token) refresh(token);
  }, [gameStarted, token]);

  if (!token) return <MasterLogin code={code} onAuth={setToken} />;
  if (!campaign) return <main className="min-h-screen flex items-center justify-center"><p className="text-parchment-500">Cargando…</p></main>;

  const status = lobby?.status ?? campaign.status;
  const members = lobby?.members ?? campaign.members;

  if (status === 'LOBBY') {
    return (
      <WaitingRoomMaster
        campaign={campaign}
        members={members}
        onKick={(userId: string) => kickPlayerLive(campaign.id, userId)}
        onStart={() => startGameLive(campaign.id)}
      />
    );
  }

  return (
    <main className="min-h-screen p-4 grid grid-cols-3 gap-4">
      <header className="col-span-3 panel p-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl text-gold-500">{campaign.name}</h1>
          <p className="font-mono text-xs text-parchment-700">Sala {code} · comparte /screen/{code} en la TV</p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-parchment-500">
          {presence.slice(-5).map((p, i) => (
            <span key={i} className="px-2 py-1 bg-stone-800 rounded-sm">{p.displayName} {p.event === 'joined' ? '↩' : '↪'}</span>
          ))}
        </div>
      </header>

      <section className="panel p-4">
        <h2 className="text-parchment-300 mb-3">Encuentro</h2>
        <EncounterBuilder
          campaign={campaign}
          members={members}
          enemyTemplates={enemyTemplates}
          onStart={(characterIds: string[], enemyInstanceIds: string[]) => startCombat({ campaignId: campaign.id, characterIds, enemyInstanceIds })}
        />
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
            onSetHp={(participantId: string, hp: number) => dmSetHp(participantId, combatState.id, hp)}
            onEndTurn={() => endTurn(combatState.id)}
            onFinish={() => forceEndCombat(combatState.id)}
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
        <NarrativePanel campaignId={campaign.id} onRaise={raiseEvent} events={events} />
      </section>

      <section className="panel p-4">
        <h2 className="text-parchment-300 mb-3">Jugadores</h2>
        <ul className="space-y-2 text-sm font-mono">
          {members.filter((m: any) => m.character).map((m: any) => (
            <li key={m.id} className="flex justify-between">
              <span>{m.character.name}</span>
              <span className="text-parchment-500">{m.character.currentHp} HP</span>
            </li>
          ))}
        </ul>
      </section>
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
        mode === 'login' ? await api.login({ email, password }) : await api.register({ email, password, displayName, role: 'MASTER' });
      if (result.user.role !== 'MASTER') {
        setError('Esta cuenta no tiene permisos de Máster.');
        return;
      }
      localStorage.setItem('rpg_token', result.accessToken);
      localStorage.setItem('rpg_role', 'MASTER');
      onAuth(result.accessToken);
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <form onSubmit={submit} className="panel w-full max-w-sm p-8 space-y-4">
        <h1 className="text-2xl text-gold-500">Panel de Máster · {code}</h1>
        {mode === 'register' && (
          <input placeholder="Nombre" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        )}
        <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        <input placeholder="Contraseña" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        {error && <p className="text-ember-400 text-sm">{error}</p>}
        <button className="btn-primary w-full">{mode === 'login' ? 'Entrar como Máster' : 'Crear cuenta de Máster'}</button>
        <button type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')} className="text-xs text-parchment-700 underline w-full text-center">
          {mode === 'login' ? 'Crear cuenta nueva' : 'Ya tengo cuenta'}
        </button>
      </form>
    </main>
  );
}

function WaitingRoomMaster({ campaign, members, onKick, onStart }: any) {
  const allReady = members.length > 0 && members.every((m: any) => m.isReady && m.character);
  return (
    <main className="min-h-screen p-4 max-w-3xl mx-auto">
      <header className="panel p-4 mb-4">
        <h1 className="text-2xl text-gold-500">{campaign.name}</h1>
        <p className="text-xs font-mono text-parchment-700">Sala {campaign.code} · Sala de espera</p>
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

function EncounterBuilder({ campaign, members, enemyTemplates, onStart }: any) {
  const [selectedChars, setSelectedChars] = useState<string[]>([]);
  const [selectedEnemies, setSelectedEnemies] = useState<string[]>([]);
  const playerCharacters = members.filter((m: any) => m.character).map((m: any) => m.character);

  function toggle(list: string[], setList: (v: string[]) => void, id: string) {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="text-parchment-500 mb-2">Personajes</p>
        <div className="flex flex-wrap gap-2">
          {playerCharacters.map((c: any) => (
            <button key={c.id} onClick={() => toggle(selectedChars, setSelectedChars, c.id)} className={`px-2 py-1 rounded-sm border ${selectedChars.includes(c.id) ? 'border-gold-500 bg-stone-800' : 'border-stone-700'}`}>
              {c.name}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="text-parchment-500 mb-2">Enemigos ya colocados en la campaña</p>
        <div className="flex flex-wrap gap-2">
          {campaign.enemies?.map((e: any) => (
            <button key={e.id} onClick={() => toggle(selectedEnemies, setSelectedEnemies, e.id)} className={`px-2 py-1 rounded-sm border ${selectedEnemies.includes(e.id) ? 'border-ember-500 bg-stone-800' : 'border-stone-700'}`}>
              {e.displayName}
            </button>
          ))}
        </div>
        <p className="text-xs text-stone-600 mt-2">
          Catálogo disponible ({enemyTemplates.length} tipos): {enemyTemplates.map((t: any) => t.name).join(', ')}. Añadir instancias nuevas: POST /campaigns/:id/enemies (pendiente de UI).
        </p>
      </div>
      <button onClick={() => onStart(selectedChars, selectedEnemies)} disabled={!selectedChars.length || !selectedEnemies.length} className="btn-primary disabled:opacity-40">
        Iniciar combate
      </button>
    </div>
  );
}

function CombatControl({ combatState, onSetHp, onEndTurn, onFinish }: any) {
  const last = combatState.lastAction;
  return (
    <div className="space-y-3 text-sm">
      <p className="text-parchment-500">Ronda {combatState.round} · Turno de {combatState.participants[combatState.turnIndex]?.character?.name ?? combatState.participants[combatState.turnIndex]?.enemy?.displayName}</p>

      {last && (
        <div className="bg-stone-800 border border-stone-700 rounded-sm p-2 font-mono text-xs text-parchment-500">
          <p>🎲 Ataque (d20): {last.attackRoll} {last.neededRoll ? `(necesitaba ${last.neededRoll})` : ''} → {last.hit ? (last.isCritical ? '¡Crítico!' : 'Impacto') : 'Fallo'}</p>
          {last.hit && <p>🎲 Daño (d{last.damageDie}): {last.damageRoll} → {last.damage} de daño total</p>}
        </div>
      )}

      <ul className="space-y-2 max-h-64 overflow-y-auto">
        {combatState.participants.map((p: any) => {
          const entity = p.character ?? p.enemy;
          const hp = p.character?.currentHp ?? p.enemy?.currentHp;
          return (
            <li key={p.id} className="flex items-center justify-between font-mono">
              <span>{entity?.name ?? entity?.displayName}</span>
              <span className="flex items-center gap-2">
                <button onClick={() => onSetHp(p.id, Math.max(0, hp - 10))} className="btn-secondary px-2 py-0.5 text-xs">-10</button>
                <span>{hp} HP</span>
                <button onClick={() => onSetHp(p.id, hp + 10)} className="btn-secondary px-2 py-0.5 text-xs">+10</button>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2">
        <button onClick={onEndTurn} className="btn-secondary text-sm">Forzar avance de turno</button>
        <button onClick={onFinish} className="px-3 py-2 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20 text-sm">Finalizar combate</button>
      </div>
    </div>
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

function NarrativePanel({ campaignId, onRaise, events }: any) {
  const [text, setText] = useState('');
  const [options, setOptions] = useState('');

  function submit() {
    if (!text.trim()) return;
    const opts = options.split(',').map((o) => o.trim()).filter(Boolean);
    onRaise({ campaignId, type: opts.length ? 'DECISION' : 'NARRATION', text, options: opts.length ? opts : undefined });
    setText('');
    setOptions('');
  }

  return (
    <div className="space-y-3 text-sm">
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Oís un ruido detrás de la puerta…" className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 h-20" />
      <input value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Opciones separadas por coma: Abrir, Escuchar, Forzar, Ignorar" className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
      <button onClick={submit} className="btn-primary">Lanzar evento</button>
      <ul className="space-y-2 max-h-48 overflow-y-auto">
        {events.map((ev: any) => <li key={ev.id} className="border-l-2 border-stone-700 pl-2 text-parchment-500">{ev.text}</li>)}
      </ul>
    </div>
  );
}
