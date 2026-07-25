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
  const [showEncounterModal, setShowEncounterModal] = useState(false);

  useEffect(() => {
    setToken(typeof window !== 'undefined' ? localStorage.getItem('rpg_token') : null);
  }, []);

  function refresh(t: string) {
    api.getCampaign(code, t).then((c: any) => {
      setCampaign(c);
      if (c.status === 'COMBAT') {
        api.getActiveCombat(c.id, t).then((combat: any) => {
          if (combat) hydrateCombat(combat);
        });
      }
    });
  }

  useEffect(() => {
    if (!token) return;
    refresh(token);
    api.getContent('enemies').then(setEnemyTemplates as any);
  }, [code, token]);

  const socket = useCampaignSocket({ token, campaignCode: code });
  const {
    combatState, events, presence, diceRolls, lobby, gameStarted, combatOutcome,
    startCombat, dmAdjustHp, forceEndCombat, endTurn, raiseEvent, rollDice,
    setReadyLive, kickPlayerLive, startGameLive, hydrateCombat,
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

      {showEncounterModal && (
        <EncounterModal
          campaign={campaign}
          members={members}
          enemyTemplates={enemyTemplates}
          token={token}
          onClose={() => setShowEncounterModal(false)}
          onCampaignChanged={() => refresh(token)}
          onStart={(characterIds: string[], enemyInstanceIds: string[], initiativeModifiers: Record<string, number>) => {
            startCombat({ campaignId: campaign.id, characterIds, enemyInstanceIds, initiativeModifiers });
            setShowEncounterModal(false);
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

function EncounterModal({ campaign, members, enemyTemplates, token, onClose, onCampaignChanged, onStart }: any) {
  const [selectedChars, setSelectedChars] = useState<string[]>([]);
  const [selectedEnemies, setSelectedEnemies] = useState<string[]>([]);
  const [modifiers, setModifiers] = useState<Record<string, number>>({});
  const [addingEnemyId, setAddingEnemyId] = useState('');
  const playerCharacters = members.filter((m: any) => m.character).map((m: any) => m.character);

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
                    {c?.name}: Ataque sorpresa (+10 iniciativa)
                  </button>
                );
              })}
            </div>
          )}
        </div>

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
                  <button key={id} onClick={() => toggleModifier(id, -10)} className={`text-xs px-2 py-1 rounded-sm border ${modifiers[id] === -10 ? 'border-ember-500 bg-stone-800 text-ember-400' : 'border-stone-700 text-parchment-700'}`}>
                    {e?.displayName}: Emboscado (−10 iniciativa)
                  </button>
                );
              })}
            </div>
          )}

          <p className="text-parchment-300 mb-2 text-sm">Catálogo de enemigos</p>
          <div className="grid grid-cols-2 gap-2 mb-2">
            {enemyTemplates.map((t: any) => (
              <button
                key={t.id}
                onClick={() => setAddingEnemyId(t.id)}
                className={`text-left p-2 rounded-sm border text-xs ${addingEnemyId === t.id ? 'border-gold-500 bg-stone-800' : 'border-stone-700'}`}
              >
                <p className="text-parchment-100">{t.name}</p>
                <p className="text-parchment-700 font-mono">HP {t.hp} · Daño {t.damage} · Def {t.defense} · Vel {t.speed}</p>
              </button>
            ))}
          </div>
          <button onClick={addEnemyFromCatalog} disabled={!addingEnemyId} className="btn-secondary text-sm disabled:opacity-40">Añadir a la campaña</button>
        </div>

        <div className="flex gap-2 justify-end pt-2 border-t border-stone-700">
          <button onClick={onClose} className="btn-secondary">Cancelar</button>
          <button
            onClick={() => onStart(selectedChars, selectedEnemies, modifiers)}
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

function CombatControl({ combatState, onAdjustHp, onEndTurn, onFinish }: any) {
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
  const entity = p.character ?? p.enemy;
  const hp = p.character?.currentHp ?? p.enemy?.currentHp;
  const n = Math.max(0, parseInt(amount, 10) || 0);

  return (
    <li className="flex items-center justify-between font-mono gap-2">
      <span className="truncate">{entity?.name ?? entity?.displayName}</span>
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
