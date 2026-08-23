'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { Character } from '@/lib/types';
import { localizeName } from '@/lib/stats';

type Tab = 'personajes' | 'mis-campañas' | 'unirse';

/**
 * Hub unificado (/lobby)
 * ---------------------------------------------------------------------------
 * Punto de entrada único para todos los usuarios. Gestiona personajes,
 * campañas propias (si es máster), y unirse a campañas públicas. Un usuario
 * puede crear campañas Y jugar personajes con la misma cuenta.
 */
export default function UnifiedHub() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('personajes');
  const [characters, setCharacters] = useState<Character[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [masteredCampaigns, setMasteredCampaigns] = useState<any[]>([]);
  const [publicCampaigns, setPublicCampaigns] = useState<any[]>([]);
  const [races, setRaces] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [showCreateCharacter, setShowCreateCharacter] = useState(false);
  const [showCreateCampaign, setShowCreateCampaign] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<any | null>(null);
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
    api.getMasteredCampaigns(t).then(setMasteredCampaigns as any).catch(() => setMasteredCampaigns([]));
    api.getPublicCampaigns().then(setPublicCampaigns as any);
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

  function handleLogout() {
    if (confirm('¿Cerrar sesión? Cualquier cambio no guardado se perderá.')) {
      localStorage.removeItem('rpg_token');
      setToken(null);
    }
  }

  return (
    <main className="min-h-screen p-4 max-w-5xl mx-auto">
      <header className="panel p-4 mb-4 flex items-center justify-between">
        <h1 className="text-2xl text-gold-500">RPG Live</h1>
        <div className="flex items-center gap-4">
          {stats && (
            <div className="flex gap-4 text-xs font-mono text-parchment-500">
              <span>{stats.totalCharacters} personajes</span>
              <span>Nv. máx {stats.highestLevel}</span>
              <span>{stats.totalGold} oro</span>
              <span>{stats.campaignsPlayed} campañas jugadas</span>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="text-xs text-parchment-700 hover:text-ember-400 transition-colors px-3 py-1 border border-stone-700 rounded-sm hover:border-ember-600"
            title="Cerrar sesión"
          >
            Salir
          </button>
        </div>
      </header>

      <nav className="flex gap-1 border-b border-stone-700 text-sm font-mono mb-4">
        {(['personajes', 'mis-campañas', 'unirse'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 capitalize ${tab === t ? 'text-gold-500 border-b-2 border-gold-500' : 'text-parchment-700'}`}
          >
            {t === 'mis-campañas' ? 'Mis Campañas' : t === 'unirse' ? 'Unirse' : t}
          </button>
        ))}
      </nav>

      {tab === 'personajes' && (
        <section className="space-y-4">
          <button onClick={() => setShowCreateCharacter(true)} className="btn-primary text-sm">+ Crear personaje</button>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {characters.map((c) => (
              <CharacterCard key={c.id} character={c} token={token} races={races} classes={classes} onChanged={() => refresh(token)} />
            ))}
            {characters.length === 0 && <p className="text-stone-600 text-sm">Todavía no tienes personajes. Crea el primero.</p>}
          </div>
          {showCreateCharacter && (
            <CreateCharacterModal token={token} onClose={() => setShowCreateCharacter(false)} onCreated={() => { setShowCreateCharacter(false); refresh(token); }} />
          )}
        </section>
      )}

      {tab === 'mis-campañas' && (
        <section className="space-y-4">
          <button onClick={() => setShowCreateCampaign(true)} className="btn-primary text-sm">+ Crear campaña</button>
          <div className="grid grid-cols-2 gap-4">
            {masteredCampaigns.map((c) => (
              <CampaignCard
                key={c.id}
                campaign={c}
                token={token}
                onChanged={() => refresh(token)}
                onEdit={() => setEditingCampaign(c)}
                onEnter={() => router.push(`/master/${c.code}`)}
              />
            ))}
            {masteredCampaigns.length === 0 && (
              <p className="text-stone-600 text-sm">
                Todavía no has creado ninguna campaña. Crea una para convertirte en Máster.
              </p>
            )}
          </div>
          {showCreateCampaign && (
            <CampaignFormModal
              token={token}
              onClose={() => setShowCreateCampaign(false)}
              onSaved={() => { setShowCreateCampaign(false); refresh(token); }}
            />
          )}
          {editingCampaign && (
            <CampaignFormModal
              token={token}
              initial={editingCampaign}
              onClose={() => setEditingCampaign(null)}
              onSaved={() => { setEditingCampaign(null); refresh(token); }}
            />
          )}
        </section>
      )}

      {tab === 'unirse' && (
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
              {publicCampaigns.map((c) => (
                <div key={c.id} className="panel p-4">
                  <p className="text-parchment-100 font-display">{c.name}</p>
                  <p className="text-xs text-parchment-700 mb-2">{c.description ?? 'Sin descripción'}</p>
                  <p className="text-xs font-mono text-parchment-500 mb-3">
                    {c._count?.members ?? 0}/{c.maxPlayers ?? '∞'} jugadores · Máster: {c.master?.displayName}
                  </p>
                  <button onClick={() => handleJoin(c.code)} disabled={!joinCharacterId} className="btn-secondary text-sm disabled:opacity-40">Unirse ({c.code})</button>
                </div>
              ))}
              {publicCampaigns.length === 0 && <p className="text-stone-600 text-sm">No hay campañas públicas abiertas ahora mismo.</p>}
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
        <h1 className="text-2xl text-gold-500">RPG Live</h1>
        <p className="text-sm text-parchment-600">Crea personajes, juega aventuras, o dirige campañas.</p>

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

function CharacterCard({ character, token, races, classes, onChanged }: { character: Character; token: string; races: any[]; classes: any[]; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(character.name);

  async function save() {
    if (name.trim() && name !== character.name) {
      await api.updateCharacter(character.id, { name }, token);
    }
    setEditing(false);
    onChanged();
  }

  async function remove() {
    if (!confirm(`¿Eliminar a ${character.name}? Esta acción no se puede deshacer.`)) return;
    await api.deleteCharacter(character.id, token);
    onChanged();
  }

  // Auto-guardar al presionar Enter
  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') {
      save();
    } else if (e.key === 'Escape') {
      setName(character.name);
      setEditing(false);
    }
  }

  const race = races.find((r: any) => r.id === character.raceId);
  const klass = classes.find((c: any) => c.id === character.classId);

  return (
    <div className="panel p-3">
      {editing ? (
        <div className="space-y-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={save}
            autoFocus
            className="w-full bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm"
          />
          <div className="flex gap-2">
            <button onClick={save} className="btn-primary text-xs px-2 py-1">Guardar</button>
            <button onClick={() => { setName(character.name); setEditing(false); }} className="btn-secondary text-xs px-2 py-1">Cancelar</button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-parchment-100 font-display">{character.name}</p>
          <p className="text-xs text-parchment-700">
            {race?.name ?? character.raceId} {klass?.name ?? character.classId} · Nv.{character.level}
          </p>
          <div className="flex gap-1 mt-2 text-xs">
            <button onClick={() => setEditing(true)} className="btn-secondary px-2 py-1">Editar</button>
            <button onClick={remove} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Eliminar</button>
          </div>
        </>
      )}
    </div>
  );
}

function CampaignCard({ campaign, token, onChanged, onEdit, onEnter }: any) {
  async function toggleOpen() {
    if (campaign.isOpen) await api.closeCampaign(campaign.id, token);
    else await api.openCampaign(campaign.id, token);
    onChanged();
  }

  async function remove() {
    if (!confirm(`¿Eliminar la campaña "${campaign.name}"? Esta acción no se puede deshacer.`)) return;
    await api.deleteCampaign(campaign.id, token);
    onChanged();
  }

  return (
    <div className="panel p-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-parchment-100 font-display text-lg">{campaign.name}</p>
          <p className="font-mono text-xs text-gold-500">{campaign.code}</p>
        </div>
        <span className={`text-xs px-2 py-1 rounded-sm ${campaign.isOpen ? 'bg-arcane-600 text-parchment-100' : 'bg-stone-700 text-parchment-500'}`}>
          {campaign.isOpen ? 'Abierta' : 'Cerrada'}
        </span>
      </div>
      <p className="text-xs text-parchment-700 my-2">{campaign.description ?? 'Sin descripción'}</p>
      <p className="text-xs font-mono text-parchment-500 mb-3">
        {campaign._count?.members ?? 0}/{campaign.maxPlayers ?? '∞'} jugadores · {campaign.status} · {campaign.visibility === 'PUBLIC' ? 'Pública' : 'Privada'}
      </p>
      <div className="flex gap-2 text-xs flex-wrap">
        <button onClick={onEnter} className="btn-primary px-3 py-1">Entrar</button>
        <button onClick={onEdit} className="btn-secondary px-3 py-1">Editar</button>
        <button onClick={toggleOpen} className="btn-secondary px-3 py-1">{campaign.isOpen ? 'Cerrar' : 'Abrir'}</button>
        <button onClick={remove} className="px-3 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Eliminar</button>
      </div>
    </div>
  );
}

function CampaignFormModal({ token, initial, onClose, onSaved }: any) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? '');
  const [password, setPassword] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(initial?.maxPlayers ?? 6);
  const [visibility, setVisibility] = useState(initial?.visibility ?? 'PUBLIC');
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    try {
      const data: any = { name, description, imageUrl, maxPlayers: Number(maxPlayers), visibility };
      if (password) data.password = password;
      if (initial) {
        await api.updateCampaign(initial.id, data, token);
      } else {
        await api.createCampaign(data, token);
      }
      onSaved();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-lg p-8 space-y-4">
        <h2 className="text-xl text-gold-500">{initial ? 'Editar campaña' : 'Nueva campaña'}</h2>
        <input placeholder="Nombre" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        <textarea placeholder="Descripción" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 h-20" />
        <input placeholder="URL de imagen (opcional)" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        <div className="grid grid-cols-2 gap-3">
          <input type="number" min={1} max={20} placeholder="Máx. jugadores" value={maxPlayers} onChange={(e) => setMaxPlayers(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
          <select value={visibility} onChange={(e) => setVisibility(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-3 py-2">
            <option value="PUBLIC">Pública (listada)</option>
            <option value="PRIVATE">Privada (solo por código)</option>
          </select>
        </div>
        <input type="password" placeholder={initial ? 'Nueva contraseña (dejar vacío para no cambiarla)' : 'Contraseña (opcional)'} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        {error && <p className="text-ember-400 text-sm">{error}</p>}
        <div className="flex gap-2 justify-end pt-2">
          <button onClick={onClose} className="btn-secondary">Cancelar</button>
          <button onClick={save} className="btn-primary">Guardar</button>
        </div>
      </div>
    </div>
  );
}

function CreateCharacterModal({ token, onClose, onCreated }: any) {
  const [name, setName] = useState('');
  const [raceId, setRaceId] = useState('');
  const [classId, setClassId] = useState('');
  const [appearance, setAppearance] = useState('');
  const [races, setRaces] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getContent('races').then(setRaces as any);
    api.getContent('classes').then(setClasses as any);
  }, []);

  async function create() {
    setError(null);
    if (!name || !raceId || !classId) {
      setError('Completa todos los campos obligatorios.');
      return;
    }
    try {
      await api.createCharacter({ name, raceId, classId, appearance }, token);
      onCreated();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-lg p-8 space-y-4">
        <h2 className="text-xl text-gold-500">Nuevo personaje</h2>
        <input placeholder="Nombre" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        <select value={raceId} onChange={(e) => setRaceId(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2">
          <option value="">Elige una raza…</option>
          {races.map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select value={classId} onChange={(e) => setClassId(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2">
          <option value="">Elige una clase…</option>
          {classes.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <textarea placeholder="Apariencia (opcional)" value={appearance} onChange={(e) => setAppearance(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 h-20" />
        {error && <p className="text-ember-400 text-sm">{error}</p>}
        <div className="flex gap-2 justify-end pt-2">
          <button onClick={onClose} className="btn-secondary">Cancelar</button>
          <button onClick={create} className="btn-primary">Crear</button>
        </div>
      </div>
    </div>
  );
}
