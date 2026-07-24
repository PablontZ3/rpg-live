'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useCampaignSocket } from '@/hooks/useCampaignSocket';
import { ScreenView } from '@/lib/types';

/**
 * Pantalla General (/screen/[code])
 * ---------------------------------------------------------------------------
 * Sin controles, sin login de usuario: se une con un token de "espectador"
 * de solo lectura (ver AuthService.issueSpectatorToken en el backend). En
 * producción, el máster genera y comparte este token/QR desde su panel;
 * aquí, para simplificar el arranque local, se pide directamente al backend
 * un token de espectador anónimo si no hay uno en la URL (`?t=`).
 */
export default function ScreenPage({ params }: { params: { code: string } }) {
  const code = params.code.toUpperCase();
  const [view, setView] = useState<ScreenView | null>(null);
  const [spectatorToken, setSpectatorToken] = useState<string | null>(null);

  // Carga inicial vía REST (vista reducida, sin datos privados de personaje)
  useEffect(() => {
    api.getScreenView(code).then(setView as any).catch(() => setView(null));
    api.getSpectatorToken(code).then((r: any) => setSpectatorToken(r.token)).catch(() => {});
    const interval = setInterval(() => {
      api.getScreenView(code).then(setView as any).catch(() => {});
    }, 4000); // fallback por polling si el socket aún no ha conectado
    return () => clearInterval(interval);
  }, [code]);

  const { combatState, events, presence } = useCampaignSocket({ token: spectatorToken, campaignCode: code });

  if (!view) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-parchment-500 font-display text-xl">Buscando la sala {code}…</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen p-8 flex flex-col gap-6">
      <header className="flex items-center justify-between panel px-6 py-4">
        <div>
          <h1 className="text-4xl text-gold-500">{view.name}</h1>
          <p className="text-parchment-500 font-mono text-sm mt-1">
            Sala {code} · {statusLabel(view.status)}{view.location ? ` · ${view.location}` : ''}
          </p>
        </div>
        <div className="text-right font-mono text-parchment-300">
          <p className="text-sm text-parchment-700">Turno</p>
          <p className="text-3xl text-ember-400">{view.currentTurn}</p>
        </div>
      </header>

      {view.activeCombat && (
        <div className="panel px-6 py-3 flex items-center gap-4 overflow-x-auto">
          <span className="text-xs uppercase tracking-widest text-parchment-700 shrink-0">
            Ronda {view.activeCombat.round} · Orden de turnos
          </span>
          {view.activeCombat.turnOrder.map((name, i) => (
            <span key={i} className="px-2 py-1 rounded-sm bg-stone-800 text-sm font-mono text-parchment-300 shrink-0">
              {i + 1}. {name}
            </span>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-6 flex-1">
        {/* Mapa de combate */}
        <section className="col-span-2 panel p-6">
          <h2 className="text-xl text-parchment-300 mb-4">Mapa de Combate</h2>
          <CombatMap view={view} />
        </section>

        {/* Panel lateral: jugadores, enemigos, eventos */}
        <aside className="flex flex-col gap-4">
          <div className="panel p-4">
            <h3 className="text-parchment-300 mb-3 text-sm uppercase tracking-widest">Jugadores conectados</h3>
            <ul className="space-y-2">
              {view.players.map((p) => (
                <li key={p.name} className="flex justify-between text-sm font-mono">
                  <span className={p.isAlive ? 'text-parchment-100' : 'text-stone-600 line-through'}>{p.name}</span>
                  <span className="text-gold-500">Nv.{p.level}</span>
                </li>
              ))}
              {view.players.length === 0 && <li className="text-stone-600 text-sm">Sin jugadores todavía</li>}
            </ul>
          </div>

          <div className="panel p-4">
            <h3 className="text-parchment-300 mb-3 text-sm uppercase tracking-widest">Enemigos vivos</h3>
            <ul className="space-y-2">
              {view.enemiesAlive.map((e) => (
                <li key={e.id} className="flex justify-between text-sm font-mono">
                  <span className="text-ember-400">{e.displayName}</span>
                  <span className="text-parchment-500">{e.currentHp} HP</span>
                </li>
              ))}
              {view.enemiesAlive.length === 0 && <li className="text-stone-600 text-sm">Ninguno</li>}
            </ul>
          </div>

          <div className="panel p-4 flex-1 overflow-hidden">
            <h3 className="text-parchment-300 mb-3 text-sm uppercase tracking-widest">Eventos recientes</h3>
            <ul className="space-y-2 text-sm text-parchment-500 max-h-64 overflow-y-auto">
              {(events.length ? events : view.recentEvents).slice(0, 10).map((ev) => (
                <li key={ev.id} className="border-l-2 border-stone-700 pl-2">{ev.text}</li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </main>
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

/** Rejilla simple del mapa de combate: personajes en gold, enemigos en ember */
function CombatMap({ view }: { view: ScreenView }) {
  const cells = Array.from({ length: view.mapWidth * view.mapHeight });
  return (
    <div
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(${view.mapWidth}, minmax(0, 1fr))` }}
    >
      {cells.map((_, i) => {
        const x = i % view.mapWidth;
        const y = Math.floor(i / view.mapWidth);
        const player = view.players.find((p) => p.posX === x && p.posY === y);
        const enemy = view.enemiesAlive.find((e) => e.posX === x && e.posY === y);
        return (
          <div
            key={i}
            className="aspect-square rounded-sm bg-stone-800 border border-stone-700 flex items-center justify-center text-[10px] font-mono"
          >
            {player && <span className="text-gold-500" title={player.name}>●</span>}
            {enemy && <span className="text-ember-400" title={enemy.displayName ?? ''}>▲</span>}
          </div>
        );
      })}
    </div>
  );
}
