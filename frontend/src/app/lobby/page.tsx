'use client';

import { ReactNode, Suspense, useEffect, useRef, useState, useCallback } from 'react';
import { Fold } from '@/components/shared/Fold';
import { Logo } from '@/components/shared/Logo';
import { useRouter, useSearchParams } from 'next/navigation';
import { forgetPlayed } from '@/lib/characterChanges';
import { campaignCode } from '@/lib/campaignCode';
import { canDiscard } from '@/lib/discard';
import { api } from '@/lib/api';
import { Character, StartingState } from '@/lib/types';
import { EMPTY_STYLE, useCustomization } from '@/lib/customization';
import { localizeName } from '@/lib/stats';
import { STAT_LABELS } from '@/lib/itemStats';
import { CampaignImage } from '@/components/shared/CampaignImage';
import { StartingSummary } from '@/components/shared/StartingSummary';
import { CharacterEditModal } from '@/components/shared/CharacterEditModal';
import { CharacterPortrait } from '@/components/shared/CharacterPortrait';
import { CharacterTitle } from '@/components/shared/CharacterBio';
import { EdgeList, EdgeSummary } from '@/components/shared/Proficiencies';
import { missingTraits } from '@/lib/proficiencies';
import { LookFields, PersonalityFields } from '@/components/shared/StyleFields';
import { OriginFields } from '@/components/shared/OriginFields';
import { useFaiths, useOrigins } from '@/lib/origins';
import { BranchStory } from '@/components/shared/BranchStory';
import { BranchTree } from '@/components/shared/BranchTree';
import { AuthGate } from '@/components/shared/AuthGate';
import { ErrorNotice } from '@/components/shared/Notices';
import { HelpButtons, TutorialButton } from '@/components/help/HelpButtons';
import { AccountModal } from './account-modal';
import { Account, WorldTree } from '@/lib/types';
import { useSession } from '@/hooks/useSession';
import { createNamespaceSocket } from '@/lib/socket';
import { LoadingText } from '@/components/shared/Working';
import { useOnce } from '@/hooks/useOnce';
import { useTutorial } from '@/hooks/useHelp';
import { TutorialId } from '@/lib/tutorials';
import { useUnsavedWarning } from '@/hooks/useUnsavedWarning';

type Tab = 'personajes' | 'mis-campañas' | 'unirse';

const TAB_TUTORIALS: Record<Tab, TutorialId> = { personajes: 'lobby-personajes', 'mis-campañas': 'lobby-campanas', unirse: 'lobby-unirse' };

// useSearchParams necesita un límite de Suspense para que `next build` pueda prerenderizar la página.
export default function LobbyPage() {
  return (
    <Suspense fallback={null}>
      <UnifiedHub />
    </Suspense>
  );
}

/**
 * Hub unificado (/lobby)
 * ---------------------------------------------------------------------------
 * Punto de entrada único para todos los usuarios. Gestiona personajes,
 * campañas propias (si es máster), y unirse a campañas públicas. Un usuario
 * puede crear campañas Y jugar personajes con la misma cuenta.
 */
function UnifiedHub() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { token, setToken, expired } = useSession();
  const [tab, setTab] = useState<Tab>(searchParams.get('tab') === 'mis-campañas' ? 'mis-campañas' : 'personajes');
  const [characters, setCharacters] = useState<Character[]>([]);
  // Qué listas han llegado ya: hasta entonces no se puede decir que estén vacías
  const [loaded, setLoaded] = useState({ characters: false, mastered: false, open: false });
  const [stats, setStats] = useState<any>(null);
  const [masteredCampaigns, setMasteredCampaigns] = useState<any[]>([]);
  const [playedCampaigns, setPlayedCampaigns] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [publicCampaigns, setPublicCampaigns] = useState<any[]>([]);
  const [worldTree, setWorldTree] = useState<WorldTree | null>(null);
  const [races, setRaces] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [backgrounds, setBackgrounds] = useState<any[]>([]);
  const [showCreateCharacter, setShowCreateCharacter] = useState(false);
  const [showCreateCampaign, setShowCreateCampaign] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<any | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [showAccount, setShowAccount] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [joinCharacterId, setJoinCharacterId] = useState('');
  const [joinError, setJoinError] = useState<{ code?: string; text: string } | null>(null); // `code`, si es de una de la lista: se enseña en su tarjeta
  const [listPasswords, setListPasswords] = useState<Record<string, string>>({});

  const refresh = useCallback(async (t: string) => {
    const arrived = (list: Partial<typeof loaded>) => setLoaded((prev) => ({ ...prev, ...list }));
    try {
      await api.getMyCharacters(t).then(setCharacters as any);
      arrived({ characters: true });
      api.getGlobalStats(t).then(setStats);
      api.getAccount(t).then(setAccount);
      api.getMasteredCampaigns(t).then(setMasteredCampaigns as any).catch(() => setMasteredCampaigns([])).finally(() => arrived({ mastered: true }));
      api.getPlayedCampaigns(t).then(setPlayedCampaigns as any).catch((err) => setError(err.message));
      api.getPublicCampaigns().then(setPublicCampaigns as any).finally(() => arrived({ open: true }));
      api.getContent('races').then(setRaces as any);
      api.getContent('classes').then(setClasses as any);
      api.getContent('backgrounds').then(setBackgrounds as any);
    } catch (error: any) {
      if (error.status !== 401) setError(error.message); // de una sesión caducada se ocupa useSession
    }
  }, []);

  useEffect(() => {
    if (token) refresh(token);
  }, [token, refresh]);

  // Quien solo dirige empieza en sus campañas: «Personajes» le saldría vacía. Una vez, y nunca si ya ha elegido pestaña
  const chosenTab = useRef(searchParams.has('tab'));
  useEffect(() => {
    if (chosenTab.current || !loaded.characters || !loaded.mastered) return;
    chosenTab.current = true;
    if (characters.length === 0 && masteredCampaigns.length > 0) setTab('mis-campañas');
  }, [loaded, characters, masteredCampaigns]);

  const hasShared = publicCampaigns.some((c) => c.sharedWorld);
  useEffect(() => {
    if (token && tab === 'unirse' && hasShared) api.getBranches(token).then(setWorldTree, () => {}); // sin él, solo falta la rama
  }, [token, tab, hasShared, publicCampaigns]);

  // Conectar al namespace /lobby para escuchar actualizaciones de la lista de campañas
  useEffect(() => {
    if (!token) return;

    const lobbySocket = createNamespaceSocket('/lobby', token, '');

    lobbySocket.on('campaign_list_updated', () => {
      // Refrescar las listas de campañas cuando hay cambios
      api.getMasteredCampaigns(token).then(setMasteredCampaigns as any).catch(() => setMasteredCampaigns([]));
      api.getPlayedCampaigns(token).then(setPlayedCampaigns as any).catch(() => {});
      api.getPublicCampaigns().then(setPublicCampaigns as any);
    });

    return () => {
      lobbySocket.disconnect();
    };
  }, [token]);

  if (!token) {
    const enter = (newToken: string) => {
      setToken(newToken);
      const redirectUrl = searchParams.get('redirect');
      if (redirectUrl && redirectUrl !== '/lobby') router.push(redirectUrl);
    };
    return <AuthGate title="RPG Live" subtitle="Crea personajes, juega aventuras, o dirige campañas." expired={expired} onAuth={enter} />;
  }

  async function handleJoin(typed: string, password: string, listed = false) {
    if (!token) return;
    const code = campaignCode(typed);
    const fail = (text: string) => setJoinError({ code: listed ? code : undefined, text });
    if (!joinCharacterId) {
      fail('Elige primero con qué personaje entrarás — no podrás cambiarlo después de unirte.');
      return;
    }
    setJoinError(null);
    try {
      await api.joinCampaign(code, { password: password || undefined, characterId: joinCharacterId }, token);
      forgetPlayed(code);
      router.push(`/player/${code}`);
    } catch (err: any) {
      fail(err.message);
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
      <header className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Logo />
          <h1 className="text-2xl text-gold-500 whitespace-nowrap">RPG Live</h1>
        </div>
        <div className="flex flex-1 basis-full sm:basis-0 flex-wrap items-center sm:justify-end gap-x-3 gap-y-2">
          {stats && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-parchment-500">
              <span>{stats.totalCharacters} {stats.totalCharacters === 1 ? 'personaje' : 'personajes'}</span>
              <span>Nv. máx {stats.highestLevel}</span>
              <span>{stats.totalGold} oro</span>
              <span>{stats.campaignsPlayed} {stats.campaignsPlayed === 1 ? 'campaña jugada' : 'campañas jugadas'}</span>
            </div>
          )}
          <HelpButtons id={TAB_TUTORIALS[tab]} />
          <button
            data-tour="account"
            onClick={() => setShowAccount(true)}
            disabled={!account}
            className="text-xs text-parchment-700 hover:text-gold-500 transition-colors px-3 py-1 border border-stone-700 rounded-sm hover:border-gold-500 whitespace-nowrap"
          >
            Mi cuenta
          </button>
          <button
            onClick={handleLogout}
            className="text-xs text-parchment-700 hover:text-ember-400 transition-colors px-3 py-1 border border-stone-700 rounded-sm hover:border-ember-600"
            title="Cerrar sesión"
          >
            Salir
          </button>
        </div>
      </header>

      <TabTutorial key={tab} id={TAB_TUTORIALS[tab]} />
      <nav data-tour="lobby-tabs" className="flex gap-1 border-b border-stone-700 text-sm font-mono mb-4">
        {(['personajes', 'mis-campañas', 'unirse'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => { chosenTab.current = true; setTab(t); }}
            className={`px-4 py-2 capitalize ${tab === t ? 'text-gold-500 border-b-2 border-gold-500' : 'text-parchment-700'}`}
          >
            {t === 'mis-campañas' ? 'Mis Campañas' : t === 'unirse' ? 'Unirse' : t}
          </button>
        ))}
      </nav>

      {account?.hasPassword && !account.hasRecoveryCode && (
        <div role="status" className="mb-4 panel border-gold-500 p-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-parchment-300">Si olvidas tu contraseña, ahora mismo no podrías recuperar la cuenta. Crea tu código de recuperación.</p>
          <button onClick={() => setShowAccount(true)} className="btn-primary px-3 py-1 text-sm">Crear código</button>
        </div>
      )}
      {account && showAccount && <AccountModal account={account} token={token} onClose={() => { setShowAccount(false); refresh(token); }} />}

      <div className="mb-4 empty:hidden"><ErrorNotice message={error} onClose={() => setError(null)} /></div>

      {tab !== 'mis-campañas' && playedCampaigns.length > 0 && (
        <section aria-label="Tus partidas" className="mb-6">
          <h2 className="text-parchment-300 mb-3">Tus partidas</h2>
          <CampaignList campaigns={playedCampaigns} card={(c) => (
            <PlayedCampaignCard key={c.id} campaign={c} token={token} onEnter={() => router.push(`/player/${c.code}`)} onLeft={() => refresh(token)} />
          )} />
        </section>
      )}

      {tab === 'personajes' && (
        <section className="space-y-4">
          <button data-tour="create-character" onClick={() => setShowCreateCharacter(true)} className="btn-primary text-sm">+ Crear personaje</button>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {characters.map((c) => (
              <CharacterCard key={c.id} character={c} token={token} races={races} classes={classes} backgrounds={backgrounds} onChanged={() => refresh(token)} />
            ))}
            {!loaded.characters && !error && <LoadingText text="Cargando tus personajes…" className="col-span-full" />}
            {loaded.characters && characters.length === 0 && <p className="col-span-full text-parchment-700 text-sm">Todavía no tienes personajes. Crea el primero.</p>}
          </div>
          {showCreateCharacter && (
            <CreateCharacterModal token={token} onClose={() => setShowCreateCharacter(false)} onCreated={() => { setShowCreateCharacter(false); refresh(token); }} />
          )}
        </section>
      )}

      {tab === 'mis-campañas' && (
        <section className="space-y-4">
          <button data-tour="create-campaign" onClick={() => setShowCreateCampaign(true)} className="btn-primary text-sm">+ Crear campaña</button>
          <CampaignList campaigns={masteredCampaigns} card={(c) => (
            <CampaignCard
              key={c.id}
              campaign={c}
              token={token}
              onChanged={() => refresh(token)}
              onEdit={() => setEditingCampaign(c)}
              onEnter={() => router.push(`/master/${c.code}`)}
            />
          )} />
          {!loaded.mastered && !error && <LoadingText text="Cargando tus campañas…" />}
          {loaded.mastered && masteredCampaigns.length === 0 && (
            <p className="text-parchment-700 text-sm">
              Todavía no has creado ninguna campaña. Crea una para convertirte en Máster.
            </p>
          )}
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
              onSaved={() => refresh(token)}
            />
          )}
        </section>
      )}

      {tab === 'unirse' && (
        <section className="space-y-6">
          <div data-tour="join-character" className="panel p-4">
            <p className="text-sm text-parchment-500 mb-2">Personaje con el que jugarás (no podrás cambiarlo después de unirte a una campaña)</p>
            <select value={joinCharacterId} onChange={(e) => setJoinCharacterId(e.target.value)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2">
              <option value="">Elige un personaje…</option>
              {characters.map((c) => <option key={c.id} value={c.id}>{c.name} (Nv.{c.level})</option>)}
            </select>
            {loaded.characters && characters.length === 0 && <p className="text-xs text-ember-400 mt-2">No tienes personajes todavía. Crea uno en la pestaña "Personajes" primero.</p>}
          </div>

          <div data-tour="join-code" className="panel p-4">
            <h2 className="text-parchment-300 mb-3">Unirse con código</h2>
            <div className="flex gap-2 flex-wrap">
              <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="Ej. DRAGON-7248" className="bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 font-mono uppercase" />
              <input value={joinPassword} onChange={(e) => setJoinPassword(e.target.value)} placeholder="Contraseña (si tiene)" className="bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
              <button onClick={() => handleJoin(joinCode, joinPassword)} className="btn-primary" disabled={!joinCode.trim() || !joinCharacterId}>Unirse</button>
            </div>
            {joinError && !joinError.code && <p role="alert" className="text-ember-400 text-sm mt-2">{joinError.text}</p>}
          </div>

          <div data-tour="join-public">
            <h2 className="text-parchment-300 mb-3">Campañas disponibles</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {publicCampaigns.map((c) => (
                <div key={c.id} className="panel p-4">
                  <CampaignImage url={c.imageUrl} className="w-full h-32 mb-3" />
                  <p className="text-parchment-100 font-display">{c.name}</p>
                  <p className="text-xs text-parchment-700 mb-2">{c.description ?? 'Sin descripción'}</p>
                  <p className="text-xs font-mono text-parchment-500 mb-3">
                    {c._count?.members ?? 0}/{c.maxPlayers ?? '∞'} jugadores · Máster: {c.master?.displayName}
                  </p>
                  <p className="text-xs text-parchment-500 mb-3">{c.sharedWorld ? 'Mundo público: lo que haga vuestro grupo puede oírse en otras partidas.' : 'Mundo privado: lo que pase se queda en esta partida.'}</p>
                  {c.sharedWorld && worldTree && <CampaignBranch branchId={c.branchId} tree={worldTree} token={token} />}
                  <div className="flex flex-wrap gap-2">
                    {c.hasPassword && (
                      <input value={listPasswords[c.code] ?? ''} onChange={(e) => setListPasswords((all) => ({ ...all, [c.code]: e.target.value }))} placeholder="🔒 Contraseña" aria-label={`Contraseña de ${c.name}`} className="min-w-0 flex-1 bg-stone-800 border border-stone-600 rounded-sm px-3 py-1" />
                    )}
                    <button onClick={() => handleJoin(c.code, listPasswords[c.code] ?? '', true)} disabled={!joinCharacterId || (c.hasPassword && !listPasswords[c.code])} className="btn-secondary text-sm disabled:opacity-40">Unirse ({c.code})</button>
                  </div>
                  {joinError?.code === c.code && <p role="alert" className="text-ember-400 text-sm mt-2">{joinError!.text}</p>}
                </div>
              ))}
              {!loaded.open && !error && <LoadingText text="Buscando campañas…" className="col-span-full" />}
              {loaded.open && publicCampaigns.length === 0 && <p className="col-span-full text-parchment-700 text-sm">No hay campañas públicas abiertas ahora mismo.</p>}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

/** En qué rama del mundo público se juega, con su historia para leerla antes de entrar */
function CampaignBranch({ branchId, tree, token }: { branchId: string; tree: WorldTree; token: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const name = tree.branches.find((b) => b.id === branchId)?.name;
  if (!name) return null;
  return (
    <details onToggle={(e) => setIsOpen(e.currentTarget.open)} className="mb-3 text-sm">
      <summary className="cursor-pointer text-arcane-400 hover:text-parchment-300">Rama: {name}<span className="block text-xs text-parchment-500">Toca para leer su historia</span></summary>
      {isOpen && <div className="mt-2 border-l-2 border-stone-600 pl-3"><BranchStory branchId={branchId} tree={tree} token={token} /></div>}
    </details>
  );
}

/** Solo con la sesión iniciada: en la pantalla de entrada no hay nada que explicar */
function TabTutorial({ id }: { id: TutorialId }) {
  useTutorial(id);
  return null;
}

function CharacterCard({ character, token, races, classes, backgrounds, onChanged }: { character: Character; token: string; races: any[]; classes: any[]; backgrounds: any[]; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!confirm(`¿Eliminar a ${character.name}? También saldrá de las campañas en las que juega. Esta acción no se puede deshacer.`)) return;
    setError(null);
    try {
      await api.deleteCharacter(character.id, token);
      onChanged();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const missing = missingTraits(useCustomization(), character.traitIds);
  const race = races.find((r: any) => r.id === character.raceId);
  const klass = classes.find((c: any) => c.id === character.classId);

  return (
    <div className="panel p-3">
      <div className="flex gap-3">
        <CharacterPortrait character={character} />
        <div className="min-w-0">
          <p className="text-parchment-100 font-display break-words">{character.name}</p>
          <CharacterTitle character={character} className="text-xs" />
          <p className="text-xs text-parchment-700">
            {race?.name ?? character.raceId} {klass?.name ?? character.classId}
            {character.backgroundId && ` · ${localizeName(backgrounds, character.backgroundId)}`} · Nv.{character.level}
          </p>
        </div>
      </div>
      {character.appearance && <p className="text-xs italic text-parchment-500 mt-1 line-clamp-2" title={character.appearance}>{character.appearance}</p>}
      {missing && <p className="text-xs text-gold-500 mt-2">Le falta elegir {missing}: dan ventaja o desventaja en las tiradas. Están en «Personalizar».</p>}
      <div className="flex gap-1 mt-2 text-xs">
        <button onClick={() => setEditing(true)} className="btn-secondary px-2 py-1">Personalizar</button>
        <button onClick={remove} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Eliminar</button>
      </div>
      {error && <p role="alert" className="text-ember-400 text-xs mt-2">{error}</p>}
      {editing && <CharacterEditModal character={character} token={token} onClose={() => setEditing(false)} onSaved={onChanged} />}
    </div>
  );
}

const STATUS_NAMES: Record<string, string> = {
  LOBBY: 'En sala de espera',
  EXPLORATION: 'En partida',
  COMBAT: 'En combate',
  PAUSED: 'En pausa',
  FINISHED: 'Terminada',
};

/** Las que siguen en marcha, a la vista; las terminadas, plegadas debajo */
function CampaignList({ campaigns, card }: { campaigns: any[]; card: (campaign: any) => ReactNode }) {
  const current = campaigns.filter((c) => c.status !== 'FINISHED');
  const finished = campaigns.filter((c) => c.status === 'FINISHED');
  return (
    <div className="space-y-3">
      {current.length > 0 && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{current.map(card)}</div>}
      {finished.length > 0 && <Fold title="Terminadas" count={finished.length}><div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{finished.map(card)}</div></Fold>}
    </div>
  );
}

/** Una campaña en la que se juega: volver a entrar sin tener que recordar el código */
function PlayedCampaignCard({ campaign, token, onEnter, onLeft }: any) {
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    if (!confirm(`¿Abandonar "${campaign.name}"? Conservas tu personaje, pero para volver tendrás que unirte otra vez.`)) return;
    setError(null);
    try {
      await api.leaveCampaign(campaign.id, token);
      onLeft();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="panel p-4 border-gold-600">
      <CampaignImage url={campaign.imageUrl} className="w-full h-32 mb-3" />
      <p className="text-parchment-100 font-display text-lg break-words">{campaign.name}</p>
      <p className="font-mono text-xs text-gold-500 mb-1">{campaign.code}</p>
      <p className="text-xs font-mono text-parchment-500 mb-3">
        {campaign.character ? `${campaign.character.name} (Nv.${campaign.character.level})` : 'Sin personaje'} · {STATUS_NAMES[campaign.status] ?? campaign.status} · Máster: {campaign.master?.displayName}
      </p>
      <div className="flex gap-2 text-xs">
        <button onClick={onEnter} className="btn-primary px-3 py-1">Entrar</button>
        <button onClick={leave} className="px-3 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Abandonar</button>
      </div>
      {error && <p role="alert" className="text-ember-400 text-xs mt-2">{error}</p>}
    </div>
  );
}

function CampaignCard({ campaign, token, onChanged, onEdit, onEnter }: any) {
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const toggleOpen = () => run(() => (campaign.isOpen ? api.closeCampaign(campaign.id, token) : api.openCampaign(campaign.id, token)));

  function remove() {
    if (!confirm(`¿Eliminar la campaña "${campaign.name}"?${campaign.sharedWorld ? ' Lo que hizo su grupo sigue contándose en el mundo público.' : ''} Esta acción no se puede deshacer.`)) return;
    run(() => api.deleteCampaign(campaign.id, token));
  }

  return (
    <div className="panel p-4">
      <CampaignImage url={campaign.imageUrl} className="w-full h-32 mb-3" />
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
        {campaign._count?.members ?? 0}/{campaign.maxPlayers ?? '∞'} jugadores · {STATUS_NAMES[campaign.status] ?? campaign.status} · {campaign.sharedWorld ? 'Mundo público' : 'Mundo privado'} · {campaign.visibility === 'PUBLIC' ? 'Sale en «Unirse»' : 'Solo con código'}
      </p>
      <div className="flex gap-2 text-xs flex-wrap">
        <button onClick={onEnter} className="btn-primary px-3 py-1">Entrar</button>
        <button onClick={onEdit} className="btn-secondary px-3 py-1">Editar</button>
        <button onClick={toggleOpen} className="btn-secondary px-3 py-1">{campaign.isOpen ? 'Cerrar' : 'Abrir'}</button>
        <button onClick={remove} className="px-3 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Eliminar</button>
      </div>
      {error && <p role="alert" className="text-ember-400 text-xs mt-2">{error}</p>}
    </div>
  );
}

const SAVE_DELAY_MS = 700;

const WORLDS = [
  { shared: true, title: 'Mundo público', text: 'Lo compartís con todas las demás partidas. Lo importante que hagáis lo oirán en ellas, con vuestros personajes, y lo que hagan ellas cambia también vuestro mundo.' },
  { shared: false, title: 'Mundo privado', text: 'Un mundo de cero, solo para vosotros. Nada sale ni entra.' },
];

/** Al crear, se guarda con el botón. Al editar (`initial`), cada campo se guarda solo al dejar de escribir; la contraseña, al salir de ella. */
function CampaignFormModal({ token, initial, onClose, onSaved }: any) {
  // Lo último que se sabe guardado, para enviar solo lo que cambia
  const saved = useRef<Record<string, unknown>>({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    imageUrl: initial?.imageUrl ?? '',
    maxPlayers: initial?.maxPlayers ?? 6,
    visibility: initial?.visibility ?? 'PUBLIC',
    sharedWorld: initial?.sharedWorld ?? null, // al crear hay que elegirlo
    branchId: initial?.branchId ?? 'main',
    password: '',
  });
  const [form, setForm] = useState<Record<string, any>>(saved.current);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(0);
  const { name, description, imageUrl, password, maxPlayers, visibility, sharedWorld, branchId } = form;
  const [tree, setTree] = useState<WorldTree | null>(null);
  useEffect(() => {
    if (sharedWorld) api.getBranches(token).then(setTree, () => setError('No se han podido cargar las ramas del mundo público. Si guardas así, jugáis en la principal.'));
  }, [sharedWorld, token]);
  const set = (key: string, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError(null);
  };

  // Lo que se guarda es siempre lo último escrito, aunque la petición anterior siga en camino
  const latest = useRef(form);
  latest.current = form;
  function unsavedFields() {
    const { name, maxPlayers, ...rest } = latest.current;
    const wanted: Record<string, unknown> = { ...rest, name: name.trim(), maxPlayers: Number(maxPlayers) };
    return Object.entries(wanted).filter(([key, value]) => saved.current[key] !== value);
  }
  const unsaved = initial ? unsavedFields().map(([key]) => key) : [];
  useUnsavedWarning(unsaved.length > 0);

  const queue = useRef(Promise.resolve(true));
  /** Guarda lo pendiente, de uno en uno. `false` si algo no se ha podido guardar: el motivo queda a la vista */
  function saveNow(includePassword = false): Promise<boolean> {
    queue.current = queue.current.then(async () => {
      let ok = true;
      for (const [key, value] of unsavedFields()) {
        if (key === 'password' && !includePassword) continue;
        try {
          await api.updateCampaign(initial.id, { [key]: value }, token);
          saved.current[key] = value;
          setSavedAt(Date.now());
          onSaved();
        } catch (err: any) {
          ok = false;
          setError(err.message);
        }
      }
      return ok;
    });
    return queue.current;
  }
  const saveOnBlur = () => { if (initial) saveNow(); };

  useEffect(() => {
    if (!initial || unsavedFields().every(([key]) => key === 'password')) return;
    const timer = setTimeout(() => saveNow(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [form]);

  /** Con algo sin guardar no se cierra a la primera: se dice el motivo, y a la segunda se descarta */
  async function close() {
    if (!initial || error || (await saveNow(true))) onClose();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
      if (initial) e.target.blur(); // al salir del campo se guarda
      else create();
    } else if (e.key === 'Escape') {
      close();
    }
  }

  const once = useOnce();
  const create = () => once(async () => {
    setError(null);
    if (sharedWorld === null) return setError('Elige en qué mundo se juega.');
    try {
      const data: any = { name, description, imageUrl, maxPlayers: Number(maxPlayers), visibility, sharedWorld, ...(sharedWorld ? { branchId } : {}) };
      if (password) data.password = password;
      const result: any = await api.createCampaign(data, token);
      // Si el usuario fue promocionado a MASTER, actualizar token automáticamente
      if (result.roleUpgraded && result.newToken) {
        console.log('[AUTO-UPGRADE] Usuario promocionado a MASTER, actualizando token...');
        localStorage.setItem('rpg_token', result.newToken);
        // Recargar para aplicar el nuevo token, en la pestaña donde está la campaña recién creada
        window.location.href = '/lobby?tab=mis-campañas';
        return;
      }
      onSaved();
    } catch (err: any) {
      setError(err.message);
    }
  });

  const saveStatus = error ? 'Hay un cambio sin guardar'
    : unsaved.length === 0 ? (savedAt ? '✓ Cambios guardados' : 'Los cambios se guardan solos')
    : unsaved.every((key) => key === 'password') ? 'La contraseña se guarda al salir del campo'
    : 'Guardando…';

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-lg max-h-full overflow-y-auto p-8 space-y-4" onKeyDown={handleKeyDown}>
        <h2 className="text-xl text-gold-500">{initial ? 'Editar campaña' : 'Nueva campaña'}</h2>
        <input placeholder="Nombre" value={name} onChange={(e) => set('name', e.target.value)} onBlur={saveOnBlur} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        <textarea placeholder="Descripción" value={description} onChange={(e) => set('description', e.target.value)} onBlur={saveOnBlur} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 h-20" />
        <input placeholder="URL de imagen (opcional)" value={imageUrl} onChange={(e) => set('imageUrl', e.target.value)} onBlur={saveOnBlur} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center gap-2 text-sm text-parchment-500">
            Máx. jugadores
            <input type="number" min={1} max={20} value={maxPlayers} onChange={(e) => set('maxPlayers', e.target.value)} onBlur={saveOnBlur} className="flex-1 min-w-0 bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-base text-parchment-100" />
          </label>
          <select aria-label="Quién puede unirse" value={visibility} onChange={(e) => set('visibility', e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-3 py-2">
            <option value="PUBLIC">Sale en «Unirse»</option>
            <option value="PRIVATE">Solo con el código</option>
          </select>
        </div>
        <fieldset data-tour="campaign-world">
          <legend className="text-sm text-parchment-500 mb-2">En qué mundo se juega</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {WORLDS.map(({ shared, title, text }) => (
              <button key={title} type="button" aria-pressed={sharedWorld === shared} onClick={() => set('sharedWorld', shared)} className={`flex flex-col text-left p-3 rounded-sm border ${sharedWorld === shared ? 'border-gold-500 bg-stone-800' : 'border-stone-600 hover:border-stone-500'}`}>
                <span className={`block ${sharedWorld === shared ? 'text-gold-500' : 'text-parchment-300'}`}>{title}</span>
                <span className="block text-xs text-parchment-500 mt-1">{text}</span>
              </button>
            ))}
          </div>
          {sharedWorld && tree && (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-parchment-500">
                {tree.branches.length > 1
                  ? 'El mundo público se ha dividido: varias partidas hicieron a la vez cosas que no podían pasar juntas. Lee la historia de cada rama y elige en cuál jugáis.'
                  : 'Jugaréis en este mundo, con lo que ya han hecho en él otras partidas.'}
              </p>
              <BranchTree tree={tree} current={branchId} token={token} onPick={(id) => set('branchId', id)} />
            </div>
          )}
        </fieldset>
        <input type="password" placeholder={initial ? 'Nueva contraseña (vacío = no cambiarla)' : 'Contraseña (opcional)'} value={password} onChange={(e) => set('password', e.target.value)} onBlur={() => { if (initial) saveNow(true); }} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2" />
        {error && <p role="alert" className="text-ember-400 text-sm">{error}</p>}
        {initial ? (
          <div className="flex gap-3 justify-end items-center pt-2">
            <span className="text-xs text-parchment-500">{saveStatus}</span>
            <button onClick={close} className="btn-primary">{error ? 'Cerrar sin guardar' : 'Cerrar'}</button>
          </div>
        ) : (
          <div className="flex gap-2 justify-end pt-2">
            <button onClick={onClose} className="btn-secondary">Cancelar</button>
            <button onClick={create} disabled={sharedWorld === null} className="btn-primary disabled:opacity-40">Guardar</button>
          </div>
        )}
      </div>
    </div>
  );
}

function CreateCharacterModal({ token, onClose, onCreated }: any) {
  useTutorial('crear-personaje');
  const [step, setStep] = useState<'name' | 'race' | 'class' | 'background' | 'origin' | 'look' | 'personality'>('name');
  const [name, setName] = useState('');
  const [raceId, setRaceId] = useState('');
  const [classId, setClassId] = useState('');
  const [backgroundId, setBackgroundId] = useState('');
  const [start, setStart] = useState<StartingState | null>(null);
  const [style, setStyle] = useState(EMPTY_STYLE);
  const origins = useOrigins();
  const faiths = useFaiths();
  const [races, setRaces] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [backgrounds, setBackgrounds] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [skills, setSkills] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [showDetailModal, setShowDetailModal] = useState<any>(null);
  const options = useCustomization();
  const missing = options.length === 0 ? 'los rasgos' : missingTraits(options, style.traitIds);

  useEffect(() => {
    api.getContent('races').then(setRaces as any);
    api.getContent('classes').then(setClasses as any);
    api.getContent('backgrounds').then(setBackgrounds as any);
    api.getContent('skills').then(setSkills as any);
    api.getContent('items').then(setItems as any);
  }, []);

  // El último paso enseña con qué empezará el personaje, antes de confirmar
  useEffect(() => {
    if (step !== 'personality') return;
    let current = true;
    setStart(null);
    setError(null);
    api.previewCharacter({ raceId, classId, backgroundId }, token)
      .then((result) => current && setStart(result))
      .catch((err: any) => current && setError(err.message));
    return () => { current = false; };
  }, [step, raceId, classId, backgroundId, token]);

  const close = () => canDiscard(!!name.trim() || !!raceId) && onClose();
  const once = useOnce();
  const create = () => once(async () => {
    setError(null);
    if (!name || !raceId || !classId || !backgroundId) {
      setError('Completa todos los campos obligatorios.');
      return;
    }
    try {
      await api.createCharacter({ name, raceId, classId, backgroundId, ...style }, token);
      onCreated();
    } catch (err: any) {
      setError(err.message);
    }
  });

  const selectedRace = races.find((r) => r.id === raceId);
  const selectedClass = classes.find((c) => c.id === classId);
  const selectedBackground = backgrounds.find((b) => b.id === backgroundId);

  /** Lo que un trasfondo cambia en el equipo de la clase elegida */
  function backgroundGear(background: any): string[] {
    const fromClass = (selectedClass?.startingItems ?? []).map((i: any) => i.itemId);
    return [
      ...(background.items ?? []).map((i: any) => `+ ${localizeName(items, i.itemId)}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`),
      ...(background.replaceItems ?? [])
        .filter((r: any) => fromClass.includes(r.itemId))
        .map((r: any) => `${localizeName(items, r.with)} en vez de ${localizeName(items, r.itemId)}`),
      ...(background.gold ? [`+ ${background.gold} de oro`] : []),
    ];
  }

  function formatStatMods(mods: Record<string, number>) {
    return Object.entries(mods)
      .filter(([_, val]) => val !== 0)
      .map(([key, val]) => `${STAT_LABELS[key] ?? key.toUpperCase()} ${val > 0 ? '+' : ''}${val}`)
      .join(', ');
  }

  return (
    // `my-auto` centra sin dejar el principio fuera de alcance cuando no cabe en la pantalla
    <div className="fixed inset-0 !mt-0 bg-black/70 flex items-start justify-center p-4 z-50 overflow-y-auto">
      <div className="panel w-full max-w-4xl p-6 my-auto space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl text-gold-500 mr-auto">Crear Personaje</h2>
          <TutorialButton id="crear-personaje" />
          <button onClick={close} className="text-parchment-500 hover:text-parchment-300 text-3xl leading-none">×</button>
        </div>

        {/* Progress indicator */}
        <div className="flex flex-wrap gap-2 text-xs font-mono text-parchment-700 pb-4 border-b border-stone-700">
          <span className={step === 'name' ? 'text-gold-500' : name ? 'text-arcane-500' : ''}>1. Nombre</span>
          <span>→</span>
          <span className={step === 'race' ? 'text-gold-500' : raceId ? 'text-arcane-500' : ''}>2. Raza</span>
          <span>→</span>
          <span className={step === 'class' ? 'text-gold-500' : classId ? 'text-arcane-500' : ''}>3. Clase</span>
          <span>→</span>
          <span className={step === 'background' ? 'text-gold-500' : backgroundId ? 'text-arcane-500' : ''}>4. Trasfondo</span>
          <span>→</span>
          <span className={step === 'origin' ? 'text-gold-500' : style.originId || style.faithId ? 'text-arcane-500' : ''}>5. Origen y fe</span>
          <span>→</span>
          <span className={step === 'look' ? 'text-gold-500' : step === 'personality' ? 'text-arcane-500' : ''}>6. Aspecto</span>
          <span>→</span>
          <span className={step === 'personality' ? 'text-gold-500' : ''}>7. Personalidad</span>
        </div>

        {step === 'name' && (
          <div className="space-y-4">
            <p className="text-sm text-parchment-500">¿Cómo se llama tu héroe?</p>
            <input
              placeholder="Nombre del personaje"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-stone-800 border border-stone-600 rounded-sm px-4 py-3 text-lg"
              autoFocus
              onKeyPress={(e) => e.key === 'Enter' && name && setStep('race')}
            />
            <button onClick={() => name && setStep('race')} disabled={!name} className="btn-primary w-full disabled:opacity-40">
              Siguiente: Elige Raza
            </button>
          </div>
        )}

        {step === 'race' && (
          <div className="space-y-4">
            <p className="text-sm text-parchment-500">Selecciona la raza de tu personaje (toca una tarjeta para elegirla):</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-h-96 overflow-y-auto">
              {races.map((race) => (
                <div
                  key={race.id}
                  onClick={() => setRaceId(race.id)}
                  className={`panel p-4 cursor-pointer transition-all hover:border-gold-500 ${raceId === race.id ? 'border-gold-500 bg-gold-900/10' : 'border-stone-700'}`}
                >
                  <h4 className="text-lg text-gold-500 mb-1">{race.name}</h4>
                  <p className="text-xs text-parchment-500 mb-2 line-clamp-2">{race.description}</p>
                  {race.flavor && <p className="text-xs italic text-parchment-700 mb-2 line-clamp-1">&quot;{race.flavor}&quot;</p>}
                  <p className="text-xs font-mono text-arcane-400">{formatStatMods(race.statModifiers)}</p>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowDetailModal({ type: 'race', data: race });
                    }}
                    className="text-xs text-gold-600 hover:text-gold-400 mt-2 underline"
                  >
                    Ver detalles
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setStep('name')} className="btn-secondary flex-1">← Volver</button>
              <button onClick={() => raceId && setStep('class')} disabled={!raceId} className="btn-primary flex-1 disabled:opacity-40">
                Siguiente: Elige Clase
              </button>
            </div>
          </div>
        )}

        {step === 'class' && (
          <div className="space-y-4">
            <p className="text-sm text-parchment-500">Selecciona la clase de tu personaje:</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-h-96 overflow-y-auto">
              {classes.map((klass) => (
                <div
                  key={klass.id}
                  onClick={() => setClassId(klass.id)}
                  className={`panel p-4 cursor-pointer transition-all hover:border-gold-500 ${classId === klass.id ? 'border-gold-500 bg-gold-900/10' : 'border-stone-700'}`}
                >
                  <h4 className="text-lg text-gold-500 mb-1">{klass.name}</h4>
                  <p className="text-xs text-parchment-500 mb-2 line-clamp-2">{klass.description}</p>
                  {klass.flavor && <p className="text-xs italic text-parchment-700 mb-2 line-clamp-1">&quot;{klass.flavor}&quot;</p>}
                  <p className="text-xs font-mono text-arcane-400">HP: {klass.baseHp}+{klass.hpPerLevel}/nv</p>
                  <p className="text-xs font-mono text-arcane-400">{klass.resourceName}: {klass.resourceBaseAtLevel1}+{klass.resourcePerLevel}/nv</p>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowDetailModal({ type: 'class', data: klass });
                    }}
                    className="text-xs text-gold-600 hover:text-gold-400 mt-2 underline"
                  >
                    Ver detalles
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setStep('race')} className="btn-secondary flex-1">← Volver</button>
              <button onClick={() => classId && setStep('background')} disabled={!classId} className="btn-primary flex-1 disabled:opacity-40">
                Siguiente: Elige Trasfondo
              </button>
            </div>
          </div>
        )}

        {step === 'background' && (
          <div className="space-y-4">
            <p className="text-sm text-parchment-500">¿Qué hacía {name} antes de la aventura? El trasfondo suma atributos, cambia el equipo inicial de {selectedClass?.name} y decide en qué tiradas vas con ventaja (▲) o con desventaja (▼):</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 max-h-[45vh] sm:max-h-96 overflow-y-auto">
              {backgrounds.map((background) => (
                <button
                  key={background.id}
                  type="button"
                  aria-pressed={backgroundId === background.id}
                  onClick={() => setBackgroundId(background.id)}
                  className={`panel p-4 text-left flex flex-col items-start transition-all hover:border-gold-500 ${backgroundId === background.id ? 'border-gold-500 bg-gold-900/10' : 'border-stone-700'}`}
                >
                  <span className="text-lg text-gold-500 mb-1 font-display">{background.name}</span>
                  <span className="text-xs text-parchment-500 mb-2">{background.description}</span>
                  <span className="text-xs font-mono text-arcane-400 mb-1">{formatStatMods(background.statModifiers ?? {})}</span>
                  <EdgeList source={background} />
                  {backgroundGear(background).map((line) => <span key={line} className="text-xs text-parchment-300">{line}</span>)}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setStep('class')} className="btn-secondary flex-1">← Volver</button>
              <button onClick={() => backgroundId && setStep('origin')} disabled={!backgroundId} className="btn-primary flex-1 disabled:opacity-40">
                Siguiente: Origen y fe
              </button>
            </div>
          </div>
        )}

        {step === 'origin' && (
          <div className="space-y-4">
            <p className="text-sm text-parchment-500">¿De dónde viene {name} y en qué cree? Es solo historia: no da ventajas, puedes dejarlo sin decidir y cambiarlo después.</p>
            <OriginFields raceId={raceId} style={style} onChange={setStyle} />
            <div className="flex gap-2">
              <button onClick={() => setStep('background')} className="btn-secondary flex-1">← Volver</button>
              <button onClick={() => setStep('look')} className="btn-primary flex-1">Siguiente: Aspecto</button>
            </div>
          </div>
        )}

        {step === 'look' && (
          <div className="space-y-4">
            <p className="text-sm text-parchment-500">¿Qué aspecto tiene {name}? Todo es opcional y podrás cambiarlo cuando quieras.</p>
            <LookFields character={{ name, classId, raceId, level: 1 }} style={style} onChange={setStyle} />
            <div className="flex gap-2">
              <button onClick={() => setStep('origin')} className="btn-secondary flex-1">← Volver</button>
              <button onClick={() => setStep('personality')} className="btn-primary flex-1">Siguiente: Personalidad</button>
            </div>
          </div>
        )}

        {step === 'personality' && (
          <div className="space-y-4">
            <p className="text-sm text-parchment-500">¿Cómo es {name}? Elige una virtud, un defecto y una manía. La historia es opcional.</p>
            <PersonalityFields style={style} onChange={setStyle} />
            <div className="panel p-4 bg-stone-900 border-gold-600">
              <h3 className="text-lg text-gold-500 mb-2">Resumen</h3>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <span className="text-parchment-500">Nombre:</span>
                <span className="text-parchment-300">{name}</span>
                <span className="text-parchment-500">Raza:</span>
                <span className="text-parchment-300">{selectedRace?.name}</span>
                <span className="text-parchment-500">Clase:</span>
                <span className="text-parchment-300">{selectedClass?.name}</span>
                <span className="text-parchment-500">Trasfondo:</span>
                <span className="text-parchment-300">{selectedBackground?.name}</span>
                <span className="text-parchment-500">Origen:</span>
                <span className="text-parchment-300">{origins.find((o) => o.id === style.originId)?.name ?? 'Sin decidir'}</span>
                <span className="text-parchment-500">Fe:</span>
                <span className="text-parchment-300">{faiths.find((f) => f.id === style.faithId)?.name ?? 'Sin decidir'}</span>
              </div>
              {start && (
                <div className="border-t border-stone-700 mt-3 pt-3 space-y-3">
                  <EdgeSummary character={{ backgroundId, traitIds: style.traitIds }} />
                  <StartingSummary start={start} resourceName={selectedClass?.resourceName ?? 'Recurso'} items={items} />
                </div>
              )}
            </div>
            {error && <p className="text-ember-400 text-sm">{error}</p>}
            <div className="flex gap-2">
              <button onClick={() => setStep('look')} className="btn-secondary flex-1">← Volver</button>
              <button onClick={create} disabled={!!missing} className="btn-primary flex-1 disabled:opacity-40">{missing ? `Falta elegir ${missing}` : '✓ Crear Personaje'}</button>
            </div>
          </div>
        )}

        {/* Detail Modal */}
        {showDetailModal && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50" onClick={() => setShowDetailModal(null)}>
            <div className="panel w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex justify-between items-start">
                <h3 className="text-xl text-gold-500 font-bold">{showDetailModal.data.name}</h3>
                <button onClick={() => setShowDetailModal(null)} className="text-parchment-500 hover:text-parchment-300 text-2xl leading-none">×</button>
              </div>
              {showDetailModal.data.flavor && <p className="text-sm italic text-parchment-700">&quot;{showDetailModal.data.flavor}&quot;</p>}
              <p className="text-sm text-parchment-300">{showDetailModal.data.description}</p>
              {showDetailModal.type === 'race' && (
                <div className="border-t border-stone-700 pt-3 space-y-2">
                  <p className="text-xs text-parchment-500">Modificadores raciales:</p>
                  <p className="text-sm font-mono text-arcane-400">{formatStatMods(showDetailModal.data.statModifiers)}</p>
                </div>
              )}
              {showDetailModal.type === 'class' && (
                <div className="border-t border-stone-700 pt-3 space-y-2">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <span className="text-parchment-500">Vida base:</span>
                    <span className="text-gold-400 font-mono">{showDetailModal.data.baseHp} + {showDetailModal.data.hpPerLevel}/nivel</span>
                    <span className="text-parchment-500">Recurso:</span>
                    <span className="text-gold-400 font-mono">{showDetailModal.data.resourceName} ({showDetailModal.data.resourceBaseAtLevel1} + {showDetailModal.data.resourcePerLevel}/nivel)</span>
                    <span className="text-parchment-500">Stat principal:</span>
                    <span className="text-gold-400 font-mono">{STAT_LABELS[showDetailModal.data.mainStat] ?? showDetailModal.data.mainStat}</span>
                    <span className="text-parchment-500">Bonus precisión:</span>
                    <span className="text-gold-400 font-mono">+{showDetailModal.data.accuracyBonus}</span>
                    <span className="text-parchment-500">Armadura pesada:</span>
                    <span className="text-gold-400 font-mono">{showDetailModal.data.heavyArmor ? 'sin pegas' : 'le estorba'}</span>
                    {showDetailModal.data.movementBonus > 0 && (
                      <>
                        <span className="text-parchment-500">Movimiento:</span>
                        <span className="text-gold-400 font-mono">+{showDetailModal.data.movementBonus} {showDetailModal.data.movementBonus === 1 ? 'casilla' : 'casillas'}</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-parchment-500 mt-2">Modificadores de clase:</p>
                  <p className="text-sm font-mono text-arcane-400">{formatStatMods(showDetailModal.data.statModifiers)}</p>
                  <p className="text-xs text-parchment-500 mt-2">Equipo inicial:</p>
                  <p className="text-sm text-parchment-300">
                    {[
                      ...(showDetailModal.data.startingItems ?? []).map((i: any) => `${localizeName(items, i.itemId)}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`),
                      `${showDetailModal.data.startingGold ?? 0} de oro`,
                    ].join(', ')}
                  </p>
                  <p className="text-xs text-parchment-500 mt-2">Habilidades:</p>
                  <ul className="text-sm text-parchment-300 space-y-1">
                    {[['Al empezar', showDetailModal.data.startingSkills ?? []] as const,
                      ...Object.entries(showDetailModal.data.skillTiers ?? {}).map(([tier, ids]) => [`Nivel ${tier}`, ids as string[]] as const),
                    ].map(([label, ids]) => (
                      <li key={label}><span className="text-parchment-500">{label}:</span> {ids.map((id: string) => localizeName(skills, id)).join(', ')}</li>
                    ))}
                  </ul>
                </div>
              )}
              <button onClick={() => setShowDetailModal(null)} className="btn-secondary w-full">Cerrar</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
