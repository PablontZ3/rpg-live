'use client';

import { useMemo, useState } from 'react';
import { Fold } from '@/components/shared/Fold';
import { SearchBox } from '@/components/shared/SearchBox';
import { LoadingText } from '@/components/shared/Working';
import { useAction } from '@/hooks/useAction';
import { useCatalog } from '@/hooks/useCatalog';
import { useWorld } from '@/hooks/usePlaces';
import { api } from '@/lib/api';
import { canDiscard } from '@/lib/discard';
import { matches } from '@/lib/search';
import { Adventure, Character, Chronicle, ChronicleEntry, SubjectKind, Whereabouts } from '@/lib/types';
import { OwnPlace, PLACE_KINDS, whereText } from '@/lib/world';

interface ChroniclePanelProps {
  campaignId: string;
  isShared: boolean;
  /** Los que han puesto los másteres: también les pueden pasar cosas */
  places: OwnPlace[];
  chronicle: Chronicle | null;
  error: string | null;
  position: Whereabouts | null;
  characters: Character[];
  quests: { id: string; title: string; completed: boolean }[];
  finished: boolean;
  token: string;
  onChanged: () => void;
}

interface Subject { id?: string; name: string; kind: SubjectKind; detail?: string }
interface Outcome { id: string; name: string; kinds: SubjectKind[]; ends?: boolean; restores?: boolean }
interface Figure { id: string; name: string; kind: SubjectKind; territory: string }
interface Draft { subject: Subject | null; outcomeId: string; text: string; placeId: string; characterIds: string[]; quest?: { id: string; title: string } }

const KINDS: { kind: SubjectKind; name: string }[] = [
  { kind: 'person', name: 'Una persona' }, { kind: 'group', name: 'Un grupo' }, { kind: 'place', name: 'Un lugar' }, { kind: 'thing', name: 'Una cosa' },
];
const isCity = (kind: string) => kind === 'capital' || kind === 'city';
const PLACE_GROUPS = [{ label: 'Ciudades', has: isCity }, { label: 'Pueblos y otros sitios', has: (kind: string) => !isCity(kind) }];
const FOUND = 8;
const MAX_DEED = 400;
const field = 'w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm';
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const waitText = (hours: number) => (hours <= 1 ? 'Os llega en menos de una hora' : hours < 48 ? `Os llega en unas ${hours} horas` : `Os llega en unos ${Math.round(hours / 24)} días`);

/** Lo que cambia en el mundo: apuntar lo que hace el grupo y contar lo que hacen los demás */
export function ChroniclePanel({ campaignId, isShared, places, chronicle, error, position, characters, quests, finished, token, onChanged }: ChroniclePanelProps) {
  const adventures = useCatalog<Adventure>('adventures');
  const outcomes = useCatalog<Outcome>('outcomes');
  const { run, busy, notice } = useAction(onChanged);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [query, setQuery] = useState('');

  if (error) return <p role="alert" className="text-sm text-ember-400">{error}</p>;
  if (!chronicle?.master) return <LoadingText text="Abriendo la crónica…" className="text-sm" />;
  const { own, master: { world, news } } = chronicle;
  const outcomeName = (id: string) => outcomes.find((o) => o.id === id)?.name ?? '';

  // Las misiones acabadas que aún no están: las de una aventura traen ya escrito qué apuntar
  const waiting = quests.filter((q) => q.completed && !own.some((d) => d.questId === q.id)).slice(-4);
  const blank: Draft = { subject: null, outcomeId: '', text: '', placeId: '', characterIds: characters.map((c) => c.id) };
  function openFor(quest: { id: string; title: string }) {
    const deed = adventures.flatMap((a) => a.scenes).find((s) => s.quest?.deed && s.quest.title === quest.title)?.quest?.deed;
    setDraft({ ...blank, quest, ...(deed ? { subject: { id: deed.subjectId, name: '', kind: 'person' }, outcomeId: deed.outcome, text: deed.text } : {}) });
  }

  const shown = world.filter((e) => matches(query, e.subjectName, e.text, e.where ?? ''));

  return (
    <div className="space-y-4">
      <p className="text-sm text-parchment-500">
        {isShared
          ? 'Apunta solo lo que cambie el mundo, como la caída de un rey. Lo encontrarán las demás partidas públicas, y aquí te llega lo que hacen ellas.'
          : 'Apunta lo que cambie vuestro mundo. Es privado: no sale de esta partida ni entra nada de otras.'}
      </p>
      {notice}

      <fieldset disabled={finished} className="min-w-0 space-y-4">
        {news.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm text-gold-500">Noticias que han llegado</h3>
            <ul className="space-y-2">
              {news.map((entry) => (
                <li key={entry.id} className="border border-stone-600 rounded-sm p-3 space-y-2">
                  <p className="text-sm text-parchment-100">{entry.news}</p>
                  <KnownHere names={entry.knownHere} />
                  <button type="button" disabled={busy || finished} onClick={() => run(() => api.tellDeed(campaignId, entry.id, token))} className="btn-secondary text-sm disabled:opacity-40">Contar a los jugadores</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {draft ? (
          <DeedForm
            draft={draft}
            onDraft={setDraft}
            outcomes={outcomes}
            world={world}
            places={places}
            position={position}
            characters={characters}
            busy={busy}
            onCancel={() => canDiscard(!!draft.text.trim() && !draft.quest) && setDraft(null)}
            onSave={(deed) => run(async () => {
              const result = await api.recordDeed(campaignId, deed, token);
              setDraft(null);
              return result;
            })}
          />
        ) : (
          <div className="space-y-2">
            {waiting.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-parchment-500">Misiones acabadas:</span>
                {waiting.map((q) => <button key={q.id} type="button" disabled={finished} onClick={() => openFor(q)} className="btn-secondary text-sm disabled:opacity-40">Apuntar «{q.title}»</button>)}
              </div>
            )}
            <button type="button" disabled={finished} onClick={() => setDraft(blank)} className="btn-primary text-sm disabled:opacity-40">Apuntar una hazaña</button>
          </div>
        )}

        {own.length > 0 && (
          <Fold title="Vuestras hazañas" count={own.length}>
            <ul className="space-y-3">
              {own.map((deed) => (
                <li key={deed.id} className="flex items-start gap-3 text-sm">
                  <div className="mr-auto">
                    <p className="text-parchment-100">{deed.text}</p>
                    <p className="text-xs text-parchment-500">{[`${capital(deed.subjectName)}: ${outcomeName(deed.outcomeId).toLowerCase()}`, deed.where, deed.heroes.join(', ')].filter(Boolean).join(' · ')}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy || finished}
                    onClick={() => confirm('¿Retirar esta hazaña de la crónica? Úsalo si la apuntaste por error. Lo que otras partidas ya hayan contado, allí se queda.') && run(() => api.withdrawDeed(campaignId, deed.id, token))}
                    className="text-xs text-parchment-700 hover:text-ember-400 disabled:opacity-40"
                  >Retirar</button>
                </li>
              ))}
            </ul>
          </Fold>
        )}
      </fieldset>

      {isShared && (
        <Fold title="Cómo está el mundo" count={world.length}>
          <div className="space-y-3">
            {world.length === 0 && <p className="text-sm text-parchment-500">Nadie ha cambiado nada todavía.</p>}
            {world.length > FOUND && <SearchBox label="Buscar en la crónica" value={query} onChange={setQuery} />}
            <ul className="space-y-3 max-h-96 overflow-y-auto">
              {shown.map((entry) => (
                <li key={entry.id} className="text-sm">
                  <p className="text-gold-500">{capital(entry.subjectName)} <span className="text-parchment-500">{outcomeName(entry.outcomeId).toLowerCase()}</span></p>
                  <p className="text-parchment-300">{entry.text}</p>
                  <p className="text-xs text-parchment-500">
                    {[entry.where, entry.heroes.join(', '), entry.isOwn ? 'lo hicisteis vosotros' : entry.isTold ? 'ya se lo has contado' : entry.hoursLeft > 0 ? waitText(entry.hoursLeft) : null].filter(Boolean).join(' · ')}
                  </p>
                  <KnownHere names={entry.knownHere} />
                </li>
              ))}
            </ul>
            {world.length > 0 && shown.length === 0 && <p className="text-sm text-parchment-500">Nada con ese nombre.</p>}
          </div>
        </Fold>
      )}
    </div>
  );
}

/** Para que el máster sepa que en su mesa hay alguien que se va a reconocer */
function KnownHere({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return <p className="text-xs text-arcane-400">Solo para ti: quien juega con {names.join(' y ')} está en esta partida.</p>;
}

interface DeedFormProps {
  draft: Draft;
  onDraft: (draft: Draft) => void;
  outcomes: Outcome[];
  world: ChronicleEntry[];
  places: OwnPlace[];
  position: Whereabouts | null;
  characters: Character[];
  busy: boolean;
  onCancel: () => void;
  onSave: (deed: Parameters<typeof api.recordDeed>[1]) => void;
}

function DeedForm({ draft, onDraft, outcomes, world: chronicled, places, position, characters, busy, onCancel, onSave }: DeedFormProps) {
  const figures = useCatalog<Figure>('figures');
  const map = useWorld(places);
  const [query, setQuery] = useState('');
  const set = (change: Partial<Draft>) => onDraft({ ...draft, ...change });

  const subjects = useMemo<Subject[]>(() => {
    if (!map) return [];
    const territory = new Map(map.territories.map((t) => [t.id, t.name]));
    return [
      ...figures.map((f) => ({ id: `figure:${f.id}`, name: f.name, kind: f.kind, detail: territory.get(f.territory) })),
      ...chronicled.filter((e) => e.subjectId.startsWith('own:')).map((e) => ({ id: e.subjectId, name: e.subjectName, kind: e.subjectKind, detail: e.where ?? 'ya está en la crónica' })),
      ...map.places.map((p) => ({ id: `place:${p.id}`, name: p.name, kind: 'place' as const, detail: `${PLACE_KINDS[p.kind]} de ${territory.get(p.territory)}` })),
      ...map.territories.map((t) => ({ id: `territory:${t.id}`, name: t.name, kind: 'place' as const, detail: 'territorio' })),
    ];
  }, [map, figures, chronicled]);

  // Lo que trae una aventura es solo un id: el nombre sale de aquí
  const subject = draft.subject?.id ? subjects.find((s) => s.id === draft.subject!.id) ?? null : draft.subject;
  const found = query.trim() ? subjects.filter((s) => matches(query, s.name, s.detail)).slice(0, FOUND) : [];
  const last = subject?.id ? chronicled.find((e) => e.subjectId === subject.id) : undefined;
  const isOver = outcomes.find((o) => o.id === last?.outcomeId)?.ends;
  const possible = subject ? outcomes.filter((o) => o.kinds.includes(subject.kind) && (!isOver || o.restores)) : [];
  const outcomeId = possible.some((o) => o.id === draft.outcomeId) ? draft.outcomeId : '';
  const isReady = subject && outcomeId && draft.text.trim().length >= 10;

  return (
    <div className="border border-gold-600 rounded-sm p-3 space-y-4">
      <p className="text-gold-500">{draft.quest ? `Apuntar «${draft.quest.title}»` : 'Apuntar una hazaña'}</p>

      <div className="space-y-2">
        <p className="text-sm text-parchment-500">A quién o a qué le ha pasado</p>
        {subject ? (
          <p className="flex items-center gap-3 text-parchment-100">
            {capital(subject.name)}
            <button type="button" onClick={() => set({ subject: null, outcomeId: '' })} className="text-xs text-parchment-500 hover:text-parchment-300">Cambiar</button>
          </p>
        ) : (
          <>
            <SearchBox label="Un rey, una ciudad… o alguien vuestro" value={query} onChange={setQuery} />
            {query.trim() && (
              <div className="space-y-2">
                <ul className="flex flex-wrap gap-2">
                  {found.map((s) => (
                    <li key={s.id}>
                      <button type="button" onClick={() => { set({ subject: s }); setQuery(''); }} className="text-left px-3 py-2 rounded-sm border border-stone-600 text-sm text-parchment-300 hover:border-gold-500">
                        {capital(s.name)}<span className="block text-xs text-parchment-500">{s.detail}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {query.trim().length >= 3 && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-parchment-500">«{query.trim()}» no está en el mapa, es:</span>
                    {KINDS.map(({ kind, name }) => <button key={kind} type="button" onClick={() => { set({ subject: { name: query.trim(), kind } }); setQuery(''); }} className="btn-secondary text-sm">{name}</button>)}
                  </div>
                )}
              </div>
            )}
          </>
        )}
        {last && <p className="text-sm text-arcane-400">En este mundo ya se cuenta: {last.text}{isOver && ' Solo puede volver. Si vuestra historia acabó de otra forma, elige a otro.'}</p>}
      </div>

      {subject && (
        <label className="block text-sm text-parchment-500 space-y-2">
          <span>Qué le ha pasado</span>
          <select value={outcomeId} onChange={(e) => set({ outcomeId: e.target.value })} className={`${field} text-parchment-100`}>
            <option value="">Elige…</option>
            {possible.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
      )}

      <label className="block text-sm text-parchment-500 space-y-2">
        <span>Cómo se contará, sin nombrar a los personajes: de lejos se oye como un rumor y no se sabe quién fue</span>
        <textarea value={draft.text} maxLength={MAX_DEED} onChange={(e) => set({ text: e.target.value })} placeholder="El rey cayó en su propio salón del trono, la noche del banquete." className={`${field} h-24 text-parchment-100`} />
      </label>

      <label className="block text-sm text-parchment-500 space-y-2">
        <span>Dónde</span>
        <select value={draft.placeId} onChange={(e) => set({ placeId: e.target.value })} className={`${field} text-parchment-100`}>
          <option value="">{subject?.id && subject.kind === 'place' ? `En ${subject.name}` : position ? `Donde está el grupo: ${whereText(position)}` : 'Donde vive a quien le pasa, si se sabe'}</option>
          {PLACE_GROUPS.map(({ label, has }) => (
            <optgroup key={label} label={label}>
              {(map?.places ?? []).filter((p) => has(p.kind)).sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>

      {characters.length > 0 && (
        <div className="space-y-2" role="group" aria-label="Quién estuvo">
          <p className="text-sm text-parchment-500">Quién estuvo. Lejos, los describirán por su raza, su clase y su aspecto</p>
          <div className="flex flex-wrap gap-2">
            {characters.map(({ id, name }) => {
              const isIn = draft.characterIds.includes(id);
              return (
                <label key={id} className={`text-sm px-2 py-1 rounded-sm border cursor-pointer ${isIn ? 'border-gold-500 bg-stone-800' : 'border-stone-700 text-parchment-500'}`}>
                  <input type="checkbox" checked={isIn} onChange={() => set({ characterIds: isIn ? draft.characterIds.filter((c) => c !== id) : [...draft.characterIds, id] })} className="mr-1" />{name}
                </label>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || !isReady}
          onClick={() => subject && onSave({
            text: draft.text.trim(), outcomeId, placeId: draft.placeId || undefined, characterIds: draft.characterIds, questId: draft.quest?.id,
            ...(subject.id ? { subjectId: subject.id } : { subjectName: subject.name, subjectKind: subject.kind }),
          })}
          className="btn-primary text-sm disabled:opacity-40"
        >Dar por hecho</button>
        <button type="button" onClick={onCancel} className="btn-secondary text-sm">Cancelar</button>
      </div>
    </div>
  );
}
