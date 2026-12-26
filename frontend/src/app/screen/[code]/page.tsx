'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useCampaignSocket } from '@/hooks/useCampaignSocket';
import { StatBar } from '@/components/shared/StatBar';
import { ScreenView } from '@/lib/types';

/**
 * Pantalla General (/screen/[code])
 * ---------------------------------------------------------------------------
 * @deprecated Esta ruta está DEPRECATED desde agosto 2026.
 * Usa /player/[code] o /master/[code] con sus vistas de mapa integradas.
 * Mantenida solo por compatibilidad con sesiones antiguas.
 *
 * Sin controles: se une con un token de "espectador" de solo lectura (ver
 * AuthService.issueSpectatorToken en el backend). Basta el código de sala, salvo
 * si la campaña tiene contraseña: entonces hace falta la sesión de un participante.
 *
 * Tres modos de vista según el estado de la campaña, porque "mapa de combate
 * vacío + nadie en él" no le sirve a nadie fuera de un combate real:
 *  - LOBBY: código de sala en grande + quién está listo (la sala de espera
 *    es la pantalla, no hace falta mirar el móvil del máster).
 *  - COMBAT: mapa + vida en vivo + turno actual resaltado + última tirada.
 *  - EXPLORATION/PAUSED: ubicación + vida de cada jugador + últimos eventos
 *    narrativos, sin mapa (no hay nada que mostrar en él fuera de combate).
 */
export default function ScreenPage({ params }: { params: { code: string } }) {
  const code = params.code.toUpperCase();
  const [view, setView] = useState<ScreenView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [spectatorToken, setSpectatorToken] = useState<string | null>(null);

  function refresh() {
    api.getScreenView(code, userToken()).then((v: any) => { setView(v); setError(null); }).catch((err: any) => setError(err.message));
  }

  useEffect(() => {
    refresh();
    api.getSpectatorToken(code, userToken()).then((r: any) => setSpectatorToken(r.token)).catch(() => {});
    // Solo de respaldo por si el socket tarda en conectar o se cae un momento
    const interval = setInterval(refresh, 8000);
    return () => clearInterval(interval);
  }, [code]);

  const { combatState, events, presence, characterHp, campaignChangedAt, gameStarted } = useCampaignSocket({
    token: spectatorToken,
    campaignCode: code,
  });

  // Refresca la vista completa ante cualquier cambio relevante: preparados,
  // inicio de partida, objetos/oro/XP dados por el máster, etc.
  useEffect(() => {
    if (spectatorToken) refresh();
  }, [presence, campaignChangedAt, gameStarted, spectatorToken]);

  if (!view) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-parchment-500 font-display text-xl">{error ?? `Buscando la sala ${code}…`}</p>
      </main>
    );
  }

  if (view.status === 'LOBBY') {
    return <LobbyScreen code={code} view={view} />;
  }

  if (view.status === 'COMBAT' || combatState) {
    return <CombatScreen code={code} view={view} combatState={combatState} characterHp={characterHp} events={events} />;
  }

  return <ExplorationScreen code={code} view={view} characterHp={characterHp} events={events} />;
}

const userToken = () => localStorage.getItem('rpg_token') ?? undefined;

function Header({ view, code, right }: { view: ScreenView; code: string; right?: React.ReactNode }) {
  return (
    <header className="flex items-center justify-between panel px-6 py-4">
      <div>
        <h1 className="text-4xl text-gold-500">{view.name}</h1>
        <p className="text-parchment-500 font-mono text-sm mt-1">
          Sala {code} · {statusLabel(view.status)}{view.location ? ` · ${view.location}` : ''}
        </p>
      </div>
      {right}
    </header>
  );
}

function statusLabel(status: ScreenView['status']) {
  const map: Record<ScreenView['status'], string> = {
    LOBBY: 'En espera',
    EXPLORATION: 'Explorando',
    COMBAT: 'En combate',
    PAUSED: 'Pausado',
    FINISHED: 'Finalizada',
  };
  return map[status];
}

// ---------------------------------------------------------------------------
// Modo LOBBY: el código de sala es lo importante, en grande, más quién está listo.
// ---------------------------------------------------------------------------
function LobbyScreen({ code, view }: { code: string; view: ScreenView }) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-8 p-8">
      <div className="text-center">
        <p className="text-parchment-700 uppercase tracking-[0.3em] text-sm mb-2">Únete a la partida</p>
        <h1 className="text-7xl font-display text-gold-500 tracking-widest">{code}</h1>
        <p className="text-parchment-500 mt-3">{view.name}</p>
      </div>

      <div className="panel px-8 py-6 w-full max-w-md">
        <h2 className="text-parchment-300 text-sm uppercase tracking-widest mb-4 text-center">Jugadores en la sala de espera</h2>
        <ul className="space-y-3">
          {view.players.map((p) => (
            <li key={p.name} className="flex items-center justify-between">
              <span className="text-parchment-100">{p.displayName}</span>
              <span className={`text-xs font-mono px-2 py-1 rounded-sm ${p.isReady ? 'bg-arcane-600/30 text-arcane-400' : 'bg-stone-800 text-parchment-700'}`}>
                {p.isReady ? 'Preparado' : 'Esperando'}
              </span>
            </li>
          ))}
          {view.players.length === 0 && <li className="text-parchment-700 text-center text-sm">Todavía no se ha unido nadie</li>}
        </ul>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Modo COMBAT: mapa, vida en vivo, turno resaltado, última tirada.
// ---------------------------------------------------------------------------
function CombatScreen({ code, view, combatState, characterHp, events }: any) {
  const currentActorName = combatState?.participants?.[combatState.turnIndex]?.character?.name
    ?? combatState?.participants?.[combatState.turnIndex]?.enemy?.displayName;
  const last = combatState?.lastAction;

  return (
    <main className="min-h-screen p-8 flex flex-col gap-6">
      <Header
        view={view}
        code={code}
        right={
          <div className="text-right font-mono text-parchment-300">
            <p className="text-sm text-parchment-700">Ronda</p>
            <p className="text-3xl text-ember-400">{combatState?.round ?? '—'}</p>
          </div>
        }
      />

      <div className="panel px-6 py-3 flex items-center gap-4 overflow-x-auto">
        <span className="text-xs uppercase tracking-widest text-parchment-700 shrink-0">Orden de turnos</span>
        {(combatState?.participants ?? []).map((p: any, i: number) => {
          const name = p.character?.name ?? p.enemy?.displayName;
          const isCurrent = i === combatState.turnIndex;
          return (
            <span
              key={p.id}
              className={`px-3 py-1 rounded-sm text-sm font-mono shrink-0 ${isCurrent ? 'bg-ember-500 text-parchment-100' : 'bg-stone-800 text-parchment-500'}`}
            >
              {i + 1}. {name}
            </span>
          );
        })}
      </div>

      {last?.attackRoll !== undefined && (
        <div className="panel px-6 py-3 font-mono text-sm text-parchment-300">
          🎲 {last.actor?.kind === 'character' ? 'Un jugador' : 'Un enemigo'} ataca → {last.hit ? (last.isCritical ? '¡CRÍTICO! ' : 'Impacto — ') : 'Fallo'}
          {last.hit && `${last.damage} de daño`}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 flex-1 min-h-0">
        <section className="md:col-span-2 panel p-6">
          <h2 className="text-xl text-parchment-300 mb-4">Mapa de Combate</h2>
          <CombatMap view={view} currentActorName={currentActorName} />
        </section>

        <aside className="flex flex-col gap-4 min-h-0">
          <div className="panel p-4">
            <h3 className="text-parchment-300 mb-3 text-sm uppercase tracking-widest">Jugadores</h3>
            <ul className="space-y-3">
              {view.players.map((p: any) => {
                const hp = characterHp[p.name]?.currentHp; // fallback si no hay id disponible en la vista reducida
                const isCurrent = currentActorName === p.name;
                return (
                  <li key={p.name} className={isCurrent ? 'ring-1 ring-ember-500 rounded-sm p-1 -m-1' : ''}>
                    <div className="flex justify-between text-sm font-mono mb-1">
                      <span className={p.isAlive ? 'text-parchment-100' : 'text-parchment-700 line-through'}>{p.name}</span>
                      <span className="text-parchment-700">Nv.{p.level}</span>
                    </div>
                    <StatBar label="" current={hp ?? p.currentHp} max={p.maxHp} color="ember" />
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="panel p-4">
            <h3 className="text-parchment-300 mb-3 text-sm uppercase tracking-widest">Enemigos</h3>
            <ul className="space-y-3">
              {view.enemiesAlive.map((e: any) => (
                <li key={e.id}>
                  <div className="flex justify-between text-sm font-mono mb-1">
                    <span className={currentActorName === e.displayName ? 'text-ember-400' : 'text-parchment-300'}>{e.displayName}</span>
                    <span className="text-parchment-700">{e.currentHp} HP</span>
                  </div>
                </li>
              ))}
              {view.enemiesAlive.length === 0 && <li className="text-parchment-700 text-sm">Ninguno</li>}
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}

/** Rejilla del mapa de combate: personajes en gold, enemigos en ember, turno actual resaltado */
function CombatMap({ view, currentActorName }: { view: ScreenView; currentActorName?: string }) {
  const cells = Array.from({ length: view.mapWidth * view.mapHeight });
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${view.mapWidth}, minmax(0, 1fr))` }}>
      {cells.map((_, i) => {
        const x = i % view.mapWidth;
        const y = Math.floor(i / view.mapWidth);
        const player = view.players.find((p) => p.posX === x && p.posY === y);
        const enemy = view.enemiesAlive.find((e) => e.posX === x && e.posY === y);
        const isCurrent = (player?.name ?? enemy?.displayName) === currentActorName;
        return (
          <div
            key={i}
            className={`aspect-square rounded-sm bg-stone-800 border flex items-center justify-center text-[10px] font-mono ${isCurrent ? 'border-ember-500' : 'border-stone-700'}`}
          >
            {player && <span className={player.isAlive ? 'text-gold-500' : 'text-parchment-700'} title={player.name}>●</span>}
            {enemy && <span className="text-ember-400" title={enemy.displayName ?? ''}>▲</span>}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modo EXPLORATION/PAUSED: ubicación, vida de cada jugador, últimos eventos.
// ---------------------------------------------------------------------------
function ExplorationScreen({ code, view, characterHp, events }: any) {
  const feed = events.length ? events : view.recentEvents;
  return (
    <main className="min-h-screen p-8 flex flex-col gap-6">
      <Header view={view} code={code} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 flex-1 min-h-0">
        <section className="panel p-6">
          <h2 className="text-xl text-parchment-300 mb-4">Aventureros</h2>
          <ul className="space-y-4">
            {view.players.map((p: any) => (
              <li key={p.name}>
                <div className="flex justify-between text-sm mb-1">
                  <span className={p.isAlive ? 'text-parchment-100' : 'text-parchment-700 line-through'}>{p.name}</span>
                  <span className="text-gold-500 font-mono text-xs">Nv.{p.level}</span>
                </div>
                <StatBar label="Vida" current={p.currentHp} max={p.maxHp} color="ember" />
              </li>
            ))}
            {view.players.length === 0 && <li className="text-parchment-700 text-sm">Sin jugadores todavía</li>}
          </ul>
        </section>

        <section className="md:col-span-2 panel p-6 flex flex-col min-h-0">
          <h2 className="text-xl text-parchment-300 mb-4">La historia hasta ahora</h2>
          <ul className="space-y-3 overflow-y-auto flex-1">
            {feed.slice(0, 12).map((ev: any, i: number) => (
              <li key={ev.id ?? i} className={`border-l-2 pl-3 ${i === 0 ? 'border-gold-500 text-parchment-100' : 'border-stone-700 text-parchment-500'}`}>
                {ev.text}
                {ev.resolution && <span className="block text-xs text-arcane-400 mt-1">→ {ev.resolution}</span>}
              </li>
            ))}
            {feed.length === 0 && <li className="text-parchment-700 text-sm">La aventura todavía no ha empezado.</li>}
          </ul>
        </section>
      </div>
    </main>
  );
}
