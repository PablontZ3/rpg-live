'use client';

import { useEffect, useMemo, useState } from 'react';
import { Fold } from '@/components/shared/Fold';
import { PlaceSites } from '@/components/shared/PlaceSites';
import { SearchBox } from '@/components/shared/SearchBox';
import { WorldMap } from '@/components/shared/WorldMap';
import { useAction } from '@/hooks/useAction';
import { useWorld } from '@/hooks/usePlaces';
import { api } from '@/lib/api';
import { canDiscard } from '@/lib/discard';
import { matches } from '@/lib/search';
import { AbilityCheck, Character, CheckRequest, GameEvent, Journey, OpenJourney, Whereabouts, WorldPosition } from '@/lib/types';
import { LEVELS, OwnPlace, PLACE_KINDS, Point, pointAfter, whereText } from '@/lib/world';
import { OpenJourneyBox } from './journey-box';
import { PlaceDraft, PlaceForm } from './place-form';

interface WorldPanelProps {
  campaignId: string;
  position: Whereabouts | null;
  date: string;
  openShopId: string | null;
  journey: OpenJourney | null;
  characters: Character[];
  events: GameEvent[];
  checks: AbilityCheck[];
  /** Por qué ahora no se puede mover al grupo, o null */
  blocked: string | null;
  /** Los que han puesto los másteres y ve esta campaña */
  places: OwnPlace[];
  isShared: boolean;
  finished: boolean;
  token: string;
  onNarrate: (text: string) => boolean;
  onRequestCheck: (check: CheckRequest) => boolean;
  onEnemiesPlaced: (enemyInstanceIds: string[]) => void;
  onChanged: () => void;
}

const FOUND = 6;
const ENCOUNTERS_KEY = 'rpg_travel_encounters';
const choice = (on: boolean) => `px-3 py-2 rounded-sm border text-sm disabled:opacity-40 ${on ? 'border-gold-500 bg-stone-800 text-gold-500' : 'border-stone-600 text-parchment-300 hover:border-stone-500'}`;

/** El mapa del mundo del máster: dónde está el grupo, adónde va y cuánto tarda */
export function WorldPanel({ campaignId, position, date, openShopId, journey: open, characters, events, checks, blocked, places, isShared, finished, token, onNarrate, onRequestCheck, onEnemiesPlaced, onChanged }: WorldPanelProps) {
  const world = useWorld(places);
  const [draft, setDraft] = useState<PlaceDraft | null>(null);
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<Point | null>(null);
  const [onFoot, setOnFoot] = useState(false);
  const [rests, setRests] = useState(true);
  const [encounters, setEncounters] = useState(() => localStorage.getItem(ENCOUNTERS_KEY) !== 'no'); // cada máster, lo que eligió la última vez
  const [seen, setSeen] = useState<{ target: Whereabouts; journey: Journey | null } | null>(null); // lo que hay en `target`
  const [stopAfter, setStopAfter] = useState<number | null>(null); // días; null = hasta el final
  const [battles, setBattles] = useState<WorldPosition[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { run, busy, notice } = useAction(() => { setTarget(null); setQuery(''); onChanged(); });
  const spot = position && `${position.x},${position.y}`;

  useEffect(() => {
    api.getBattles(campaignId, token).then(setBattles).catch(() => {}); // sin las marcas, el mapa sirve igual
  }, [campaignId, token]);

  useEffect(() => {
    setSeen(null);
    setStopAfter(null);
    setError(null);
    if (!target) return;
    let current = true;
    api.lookAt(campaignId, target, onFoot, token).then((found) => current && setSeen(found), (err) => current && setError(err.message));
    return () => { current = false; };
  }, [campaignId, target, onFoot, token, spot]);

  const found = useMemo(() => {
    if (!world || !query.trim()) return [];
    const nameOf = new Map(world.territories.map((t) => [t.id, t.name]));
    return [
      ...world.places.filter((p) => matches(query, p.name)).map((p) => ({ key: p.id, name: p.name, detail: `${PLACE_KINDS[p.kind]} de ${nameOf.get(p.territory)}`, at: { x: p.x, y: p.y } })),
      ...world.territories.filter((t) => matches(query, t.name, t.people)).map((t) => ({ key: `territory-${t.id}`, name: t.name, detail: `territorio, ${t.people.toLowerCase()}`, at: { x: t.label[0], y: t.label[1] } })),
    ].slice(0, FOUND);
  }, [world, query]);

  const journey = seen?.journey && seen.journey.days >= 0.05 ? seen.journey : null;
  const route = useMemo(() => journey && { path: journey.path, stop: stopAfter === null ? undefined : pointAfter(journey, stopAfter) }, [journey, stopAfter]);
  const longest = journey ? Math.ceil(journey.days) : 0;
  const mine = places.filter((p) => p.isOwn);
  const put = seen?.target.placeId ? places.find((p) => p.id === seen.target.placeId) : undefined; // si lo que se mira lo puso un máster
  const isHere = !!seen && !!position && seen.target.x === position.x && seen.target.y === position.y;

  /** Mirar otro punto cierra el lugar a medio escribir */
  function look(at: Point | null) {
    if (draft && !canDiscard(!!draft.name.trim() || !!draft.text.trim())) return;
    setDraft(null);
    setTarget(at);
  }

  function savePlace(shared: boolean) {
    if (!draft || !target) return;
    run(async () => {
      const result = await api.savePlace(campaignId, { ...draft, ...target, shared }, token);
      setDraft(null);
      return result;
    });
  }

  /** Para que lo lean los jugadores. Lo último que se ha contado queda marcado */
  const tell = (text: string) => {
    const isTold = events[0]?.text === text;
    return <button type="button" disabled={!!blocked || isTold} onClick={() => onNarrate(text)} className="btn-secondary px-3 py-1 text-xs disabled:opacity-40">{isTold ? '✓ Contado' : 'Contar a los jugadores'}</button>;
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-parchment-300">
        {position ? <>El grupo está <strong className="text-gold-500 font-normal">{whereText(position)}</strong>.</> : 'El grupo aún no está en el mapa. Busca un lugar o toca un punto, y colócalo.'} <span className="text-parchment-500">Es el {date}.</span>
      </p>
      {position?.about && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-1 min-w-[14rem] text-sm text-parchment-500">{position.about}</p>
          {tell(`${world?.places.find((p) => p.id === position.placeId)?.name ?? position.text}. ${position.about}`)}
        </div>
      )}
      {position?.placeId && (
        <PlaceSites
          key={position.placeId} placeId={position.placeId} title="Qué hay aquí" isMaster
          actions={(site) => (
            <>
              {tell(`${site.name}. ${site.text}`)}
              {site.shop && (site.id === openShopId
                ? <span className="self-center text-xs text-gold-500">Tienda abierta</span>
                : <button type="button" disabled={busy || !!blocked} onClick={() => run(() => api.setShop(campaignId, site.id, token).then(() => ({ message: `${site.name}: tienda abierta.` })))} className="btn-secondary px-3 py-1 text-xs disabled:opacity-40">Abrir su tienda</button>)}
            </>
          )}
        />
      )}
      {blocked && <p className="text-sm text-parchment-500">{blocked}</p>}
      {notice}
      {open && position && (
        <OpenJourneyBox
          campaignId={campaignId} journey={open} position={position} characters={characters} events={events} checks={checks} blocked={!!blocked} token={token}
          onNarrate={onNarrate} onRequestCheck={onRequestCheck} onEnemiesPlaced={onEnemiesPlaced} onChanged={onChanged}
        />
      )}

      <div data-tour="world-search" className="space-y-2">
        <SearchBox label="Buscar una ciudad, un pueblo o un territorio" value={query} onChange={setQuery} />
        {query.trim() && (
          <ul className="flex flex-wrap gap-2">
            {found.map(({ key, name, detail, at }) => (
              <li key={key}>
                <button type="button" onClick={() => { look(at); setQuery(''); }} className="text-left px-3 py-2 rounded-sm border border-stone-600 text-sm text-parchment-300 hover:border-gold-500">
                  {name}<span className="block text-xs text-parchment-700">{detail}</span>
                </button>
              </li>
            ))}
            {found.length === 0 && <li className="text-sm text-parchment-700">No hay ningún lugar con ese nombre.</li>}
          </ul>
        )}
      </div>

      <WorldMap position={position} target={target} route={route} battles={battles} places={places} onPick={look} />

      {error && <p role="alert" className="text-sm text-ember-400">{error}</p>}
      {target && seen && (
        <div data-tour="world-target" className="border border-stone-600 rounded-sm p-3 space-y-3">
          <div className="flex items-start gap-3">
            <div className="mr-auto">
              <p className="text-parchment-100 first-letter:uppercase">{seen.target.text}</p>
              {seen.target.about && <p className="text-sm text-parchment-300">{seen.target.about}</p>}
              {put && !put.isOwn && <p className="text-xs text-parchment-500">Lo ha puesto otra partida de vuestra rama del mundo.</p>}
              {put?.isOwn && <p className="text-xs text-parchment-500">{put.shared ? 'Es vuestro, y lo ven las demás partidas de vuestra rama del mundo.' : 'Es vuestro, y solo se ve en esta partida.'}</p>}
            </div>
            <button type="button" onClick={() => look(null)} aria-label="Quitar la marca" className="text-xl leading-none text-parchment-700 hover:text-parchment-300">×</button>
          </div>
          {seen.target.placeId && !isHere && <PlaceSites key={seen.target.placeId} placeId={seen.target.placeId} title="Qué hay ahí" isMaster />}
          {isHere && <p className="text-sm text-parchment-500">El grupo ya está ahí.</p>}
          {position && !isHere && (
            <>
              <div className="flex gap-2" role="group" aria-label="Cómo viajan">
                <button type="button" aria-pressed={!onFoot} onClick={() => setOnFoot(false)} className={choice(!onFoot)}>A caballo</button>
                <button type="button" aria-pressed={onFoot} onClick={() => setOnFoot(true)} className={choice(onFoot)}>A pie</button>
              </div>
              {journey
                ? <p className="text-parchment-300">Tardan <strong className="text-gold-500 font-normal">{journey.text}</strong>.</p>
                : <p className="text-sm text-parchment-500">No se puede llegar por tierra ni en barco. Si la historia lo pide, colócalos ahí directamente.</p>}
              {longest > 1 && (
                <label className="block text-sm text-parchment-500">
                  {stopAfter === null ? 'Viajan hasta el final. Muévelo para dejarlos a medio camino.' : `Se paran a los ${stopAfter} ${stopAfter === 1 ? 'día' : 'días'} de viaje.`}
                  <input type="range" min={1} max={longest} value={stopAfter ?? longest} onChange={(e) => setStopAfter(Number(e.target.value) >= longest ? null : Number(e.target.value))} className="block w-full mt-2 accent-gold-500" />
                </label>
              )}
              {journey && (
                <div className="space-y-2 text-sm text-parchment-300">
                  <label className="flex items-start gap-2 cursor-pointer"><input type="checkbox" checked={rests} onChange={(e) => setRests(e.target.checked)} className="mt-1 accent-gold-500" />
                    <span>Duermen por el camino<span className="block text-xs text-parchment-500">Si viajan un día o más, llegan con toda la vida.</span></span></label>
                  <label className="flex items-start gap-2 cursor-pointer"><input type="checkbox" checked={encounters} onChange={(e) => { setEncounters(e.target.checked); localStorage.setItem(ENCOUNTERS_KEY, e.target.checked ? 'yes' : 'no'); }} className="mt-1 accent-gold-500" />
                    <span>Con encuentros por el camino<span className="block text-xs text-parchment-500">Si les sale algo al paso, se paran ahí y decides qué ocurre. Como mucho, tres veces por viaje.</span></span></label>
                </div>
              )}
            </>
          )}
          {!isHere && (
            <div className="flex flex-wrap gap-2">
              {journey && <button type="button" disabled={busy || !!blocked} onClick={() => run(() => api.travel(campaignId, { ...target, onFoot, days: stopAfter ?? undefined, rests, encounters }, token))} className="btn-primary text-sm disabled:opacity-40">Viajar</button>}
              <button type="button" disabled={busy || !!blocked} onClick={() => run(() => api.setPosition(campaignId, { ...target, z: 0 }, token))} className={`${position ? 'btn-secondary' : 'btn-primary'} text-sm disabled:opacity-40`}>{position ? 'Colocar ahí sin viajar' : 'Colocar aquí'}</button>
            </div>
          )}
          {journey && <p className="text-xs text-parchment-700">Al viajar, los jugadores lo leen en la narración y pasan los días. Al colocarlos, no.</p>}
          {!draft && !finished && !seen.target.placeId && seen.target.territory && (
            <button type="button" onClick={() => setDraft({ name: '', kind: 'village', text: '' })} className="btn-secondary text-sm">Poner un lugar aquí</button>
          )}
          {!draft && !finished && put?.isOwn && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setDraft({ id: put.id, name: put.name, kind: put.kind, text: put.text ?? '' })} className="btn-secondary text-sm">Cambiar este lugar</button>
              <button type="button" disabled={busy} onClick={() => confirm(`¿Quitar ${put.name} del mapa?${put.shared ? ' También desaparecerá del de las demás partidas.' : ''}`) && run(() => api.removePlace(campaignId, put.id, token))} className="text-sm text-parchment-700 hover:text-ember-400 disabled:opacity-40">Quitarlo</button>
            </div>
          )}
          {draft && <PlaceForm draft={draft} onDraft={setDraft} isShared={isShared} busy={busy} onSave={savePlace} onCancel={() => setDraft(null)} />}
        </div>
      )}

      {mine.length > 0 && (
        <Fold title="Vuestros lugares" count={mine.length}>
          <ul className="flex flex-wrap gap-2">
            {mine.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => look({ x: p.x, y: p.y })} className="text-left px-3 py-2 rounded-sm border border-stone-600 text-sm text-parchment-300 hover:border-gold-500">
                  {p.name}<span className="block text-xs text-parchment-700">{PLACE_KINDS[p.kind]}{p.shared && ', compartido'}</span>
                </button>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      {position && (
        <div data-tour="world-level" className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-700">
          <span className="text-sm text-parchment-500">Están en</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Altura">
            {LEVELS.map(({ z, name }) => (
              <button key={z} type="button" aria-pressed={position.z === z} disabled={busy || !!blocked} onClick={() => position.z !== z && run(() => api.setPosition(campaignId, { x: position.x, y: position.y, z }, token))} className={choice(position.z === z)}>{name}</button>
            ))}
          </div>
          <button type="button" disabled={busy || !!blocked} onClick={() => run(() => api.removePosition(campaignId, token))} className="ml-auto text-xs text-parchment-700 hover:text-parchment-300 disabled:opacity-40">Quitar del mapa</button>
        </div>
      )}
    </div>
  );
}
