'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';

/**
 * Panel del Máster (/master)
 * ---------------------------------------------------------------------------
 * Pantalla independiente del stand-by de jugador. Aquí el DM gestiona el
 * ciclo de vida de sus campañas (crear, editar, eliminar, abrir/cerrar a
 * nuevos jugadores) antes de entrar al panel "director de juego" en directo
 * (/master/[code], ya existente).
 */
export default function MasterDashboard() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);

  useEffect(() => {
    setToken(typeof window !== 'undefined' ? localStorage.getItem('rpg_token') : null);
  }, []);

  function refresh(t: string) {
    api.getMasteredCampaigns(t).then(setCampaigns as any);
  }

  useEffect(() => {
    if (token) refresh(token);
  }, [token]);

  if (!token) return <MasterAuthGate onAuth={setToken} />;

  return (
    <main className="min-h-screen p-4 max-w-5xl mx-auto">
      <header className="panel p-4 mb-4 flex items-center justify-between">
        <h1 className="text-2xl text-gold-500">Panel del Máster</h1>
        <button onClick={() => setShowCreate(true)} className="btn-primary text-sm">+ Crear campaña</button>
      </header>

      <div className="grid grid-cols-2 gap-4">
        {campaigns.map((c) => (
          <CampaignCard
            key={c.id}
            campaign={c}
            token={token}
            onChanged={() => refresh(token)}
            onEdit={() => setEditing(c)}
            onEnter={() => router.push(`/master/${c.code}`)}
          />
        ))}
        {campaigns.length === 0 && <p className="text-stone-600 text-sm">Todavía no has creado ninguna campaña.</p>}
      </div>

      {showCreate && (
        <CampaignFormModal
          token={token}
          onClose={() => setShowCreate(false)}
          onSaved={() => { setShowCreate(false); refresh(token); }}
        />
      )}
      {editing && (
        <CampaignFormModal
          token={token}
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh(token); }}
        />
      )}
    </main>
  );
}

function MasterAuthGate({ onAuth }: { onAuth: (t: string) => void }) {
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
        <h1 className="text-2xl text-gold-500">Acceso de Máster</h1>
        {mode === 'register' && (
          <input placeholder="Nombre" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        )}
        <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        <input placeholder="Contraseña" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        {error && <p className="text-ember-400 text-sm">{error}</p>}
        <button className="btn-primary w-full">{mode === 'login' ? 'Entrar' : 'Crear cuenta de Máster'}</button>
        <button type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')} className="text-xs text-parchment-700 underline w-full text-center">
          {mode === 'login' ? 'Crear cuenta nueva' : 'Ya tengo cuenta'}
        </button>
      </form>
    </main>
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
