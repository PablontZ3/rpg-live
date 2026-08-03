'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { Character } from '@/lib/types';
import { localizeName } from '@/lib/stats';

type Tab = 'personajes' | 'campañas';

/**
 * Pantalla de Stand-By (/lobby)
 * ---------------------------------------------------------------------------
 * Punto de entrada real de un jugador tras autenticarse: aquí gestiona sus
 * personajes (crear/editar/eliminar, varios guardados) y descubre campañas
 * (públicas listadas, o por código). Al unirse, se le redirige a
 * /player/[code], donde si la campaña sigue en LOBBY verá la sala de espera
 * en vez de la ficha de personaje completa.
 */
export default function LobbyPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('personajes');
  const [characters, setCharacters] = useState<Character[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [races, setRaces] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [joinCharacterId, setJoinCharacterId] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    setToken(typeof window !== 'undefined' ? localStorage.getItem('rpg_token') : null);
  }, []);

  function refresh(t: string) {
    api.getMyCharacters(t).then(setCharacters as any);
    api.getGlobalStats(t).then(setStats);
    api.getPublicCampaigns().then(setCampaigns as any);
    api.getContent('races').then(setRaces as any);
    api.getContent('classes').then(setClasses as any);
  }

  useEffect(() => {
    if (token) refresh(token);
  }, [token]);

  if (!token) return <AuthGate onAuth={setToken} />;

  async function handleJoin(code: string) {
    if (!token) return;
    if (!joinCharacterId) {
      setJoinError('Elige primero con qué personaje entrarás — no podrás cambiarlo después de unirte.');
      return;
    }
    setJoinError(null);
    try {
      await api.joinCampaign(code.toUpperCase(), { password: joinPassword || undefined, characterId: joinCharacterId }, token);
      router.push(`/player/${code.toUpperCase()}`);
    } catch (err: any) {
      setJoinError(err.message);
    }
  }

  return (
    <main className="min-h-screen p-4 max-w-5xl mx-auto">
      <header className="panel p-4 mb-4 flex items-center justify-between">
        <h1 className="text-2xl text-gold-500">Tu campamento</h1>
        {stats && (
          <div className="flex gap-4 text-xs font-mono text-parchment-500">
            <span>{stats.totalCharacters} personajes</span>
            <span>Nv. máx {stats.highestLevel}</span>
            <span>{stats.totalGold} oro</span>
            <span>{stats.campaignsPlayed} campañas jugadas</span>
          </div>
        )}
      </header>

      <nav className="flex gap-1 border-b border-stone-700 text-sm font-mono mb-4">
        {(['personajes', 'campañas'] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 capitalize ${tab === t ? 'text-gold-500 border-b-2 border-gold-500' : 'text-parchment-700'}`}>
            {t}
          </button>
        ))}
      </nav>

      {tab === 'personajes' && (
        <section className="space-y-4">
          <button onClick={() => setShowCreate(true)} className="btn-primary text-sm">+ Crear personaje</button>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {characters.map((c) => (
              <CharacterCard key={c.id} character={c} token={token} races={races} classes={classes} onChanged={() => refresh(token)} />
            ))}
            {characters.length === 0 && <p className="text-stone-600 text-sm">Todavía no tienes personajes. Crea el primero.</p>}
          </div>
          {showCreate && (
            <CreateCharacterModal token={token} onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); refresh(token); }} />
          )}
        </section>
      )}

      {tab === 'campañas' && (
        <section className="space-y-6">
          <div className="panel p-4">
            <p className="text-sm text-parchment-500 mb-2">Personaje con el que jugarás (no podrás cambiarlo después de unirte a una campaña)</p>
            <select value={joinCharacterId} onChange={(e) => setJoinCharacterId(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2">
              <option value="">Elige un personaje…</option>
              {characters.map((c) => <option key={c.id} value={c.id}>{c.name} (Nv.{c.level})</option>)}
            </select>
            {characters.length === 0 && <p className="text-xs text-ember-400 mt-2">No tienes personajes todavía. Crea uno en la pestaña "Personajes" primero.</p>}
          </div>

          <div className="panel p-4">
            <h2 className="text-parchment-300 mb-3">Unirse con código</h2>
            <div className="flex gap-2 flex-wrap">
              <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="Ej. DRAGON-7248" className="bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 font-mono uppercase" />
              <input value={joinPassword} onChange={(e) => setJoinPassword(e.target.value)} placeholder="Contraseña (si tiene)" className="bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
              <button onClick={() => handleJoin(joinCode)} className="btn-primary" disabled={!joinCode.trim() || !joinCharacterId}>Unirse</button>
            </div>
            {joinError && <p className="text-ember-400 text-sm mt-2">{joinError}</p>}
          </div>

          <div>
            <h2 className="text-parchment-300 mb-3">Campañas disponibles</h2>
            <div className="grid grid-cols-2 gap-3">
              {campaigns.map((c) => (
                <div key={c.id} className="panel p-4">
                  <p className="text-parchment-100 font-display">{c.name}</p>
                  <p className="text-xs text-parchment-700 mb-2">{c.description ?? 'Sin descripción'}</p>
                  <p className="text-xs font-mono text-parchment-500 mb-3">
                    {c._count?.members ?? 0}/{c.maxPlayers ?? '∞'} jugadores · Máster: {c.master?.displayName}
                  </p>
                  <button onClick={() => handleJoin(c.code)} disabled={!joinCharacterId} className="btn-secondary text-sm disabled:opacity-40">Unirse ({c.code})</button>
                </div>
              ))}
              {campaigns.length === 0 && <p className="text-stone-600 text-sm">No hay campañas públicas abiertas ahora mismo.</p>}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

function AuthGate({ onAuth }: { onAuth: (t: string) => void }) {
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
        <h1 className="text-2xl text-gold-500">RPG Live</h1>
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

function CharacterCard({ character, token, races, classes, onChanged }: { character: Character; token: string; races: any[]; classes: any[]; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(character.name);

  async function save() {
    await api.updateCharacter(character.id, { name }, token);
    setEditing(false);
    onChanged();
  }

  async function remove() {
    if (!confirm(`¿Eliminar a ${character.name}? Esta acción no se puede deshacer.`)) return;
    await api.deleteCharacter(character.id, token);
    onChanged();
  }

  return (
    <div className="panel p-4">
      {editing ? (
        <input value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 mb-2" />
      ) : (
        <p className="text-parchment-100 font-display">{character.name}</p>
      )}
      <p className="text-xs text-parchment-700 mb-3">Nv.{character.level} · {localizeName(races, character.raceId)} · {localizeName(classes, character.classId)} · {character.gold} oro</p>
      <div className="flex gap-2 text-xs">
        {editing ? (
          <button onClick={save} className="btn-secondary px-2 py-1">Guardar</button>
        ) : (
          <button onClick={() => setEditing(true)} className="btn-secondary px-2 py-1">Editar</button>
        )}
        <button onClick={remove} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Eliminar</button>
      </div>
    </div>
  );
}

function CreateCharacterModal({ token, onClose, onCreated }: { token: string; onClose: () => void; onCreated: () => void }) {
  const [races, setRaces] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [raceId, setRaceId] = useState('');
  const [classId, setClassId] = useState('');
  const [appearance, setAppearance] = useState('');

  useEffect(() => {
    api.getContent('races').then(setRaces as any);
    api.getContent('classes').then(setClasses as any);
  }, []);

  async function create() {
    if (!name || !raceId || !classId) return;
    await api.createCharacter({ name, raceId, classId, appearance: appearance || undefined }, token);
    onCreated();
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-lg p-8 space-y-4">
        <h2 className="text-xl text-gold-500">Nuevo personaje</h2>
        <input placeholder="Nombre" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        <input placeholder="Apariencia (opcional)" value={appearance} onChange={(e) => setAppearance(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />

        <div>
          <p className="text-sm text-parchment-500 mb-2">Raza</p>
          <div className="grid grid-cols-3 gap-2">
            {races.map((r) => (
              <button key={r.id} onClick={() => setRaceId(r.id)} className={`text-xs p-2 rounded-sm border ${raceId === r.id ? 'border-gold-500 bg-stone-800' : 'border-stone-700'}`}>{r.name}</button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-sm text-parchment-500 mb-2">Clase</p>
          <div className="grid grid-cols-3 gap-2">
            {classes.map((c) => (
              <button key={c.id} onClick={() => setClassId(c.id)} className={`text-xs p-2 rounded-sm border ${classId === c.id ? 'border-gold-500 bg-stone-800' : 'border-stone-700'}`}>{c.name}</button>
            ))}
          </div>
        </div>

        <div className="flex gap-2 justify-end pt-2">
          <button onClick={onClose} className="btn-secondary">Cancelar</button>
          <button onClick={create} className="btn-primary">Crear</button>
        </div>
      </div>
    </div>
  );
}
