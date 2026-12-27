'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { localizeName } from '@/lib/stats';

const INPUT = 'bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-sm min-w-0 flex-1';

interface EncounterEnemiesProps {
  campaignId: string;
  enemies: any[];
  enemyTemplates: any[];
  selected: string[];
  onSelect: (ids: string[]) => void;
  token: string;
  onChanged: () => void;
}

/** Enemigos colocados en la campaña: marcarlos para el combate, ponerles nombre, quitarlos y guardar el grupo para otra vez */
export function EncounterEnemies({ campaignId, enemies, enemyTemplates, selected, onSelect, token, onChanged }: EncounterEnemiesProps) {
  const { run, busy, notice } = useAction(onChanged);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const remove = (id: string) => run(async () => {
    await api.removeEnemy(campaignId, id, token);
    onSelect(selected.filter((x) => x !== id));
  });
  const removeAll = () => {
    if (!confirm(`¿Quitar los ${enemies.length} enemigos de la campaña?`)) return;
    run(async () => {
      const result = await api.removeAllEnemies(campaignId, token);
      onSelect([]);
      return result;
    });
  };
  const rename = () => renaming && run(async () => {
    await api.renameEnemy(campaignId, renaming.id, renaming.name, token);
    setRenaming(null);
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-parchment-300">Enemigos ya colocados en la campaña</p>
        {enemies.length > 1 && (
          <div className="flex gap-3 text-xs">
            <button onClick={() => onSelect(selected.length === enemies.length ? [] : enemies.map((e) => e.id))} className="text-gold-500 hover:underline">
              {selected.length === enemies.length ? 'Desmarcar todos' : 'Marcar todos'}
            </button>
            <button onClick={removeAll} disabled={busy} className="text-ember-400 hover:underline disabled:opacity-40">Quitar todos</button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {enemies.map((e) => (
          <div key={e.id} className={`flex items-center justify-between gap-2 px-3 py-2 rounded-sm border ${selected.includes(e.id) ? 'border-ember-500 bg-stone-800' : 'border-stone-700'}`}>
            {renaming?.id === e.id ? (
              <form onSubmit={(ev) => { ev.preventDefault(); rename(); }} className="flex items-center gap-2 w-full">
                <input autoFocus aria-label={`Nombre de ${e.displayName}`} maxLength={60} value={renaming!.name} onChange={(ev) => setRenaming({ id: e.id, name: ev.target.value })} onKeyDown={(ev) => ev.key === 'Escape' && setRenaming(null)} className={INPUT} />
                <button type="submit" disabled={busy || !renaming!.name.trim()} className="text-gold-500 text-xs hover:underline disabled:opacity-40">Guardar</button>
                <button type="button" onClick={() => setRenaming(null)} className="text-parchment-500 text-xs hover:underline">Cancelar</button>
              </form>
            ) : (
              <>
                <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                  <input type="checkbox" checked={selected.includes(e.id)} onChange={() => onSelect(selected.includes(e.id) ? selected.filter((x) => x !== e.id) : [...selected, e.id])} />
                  <span className="text-sm break-words min-w-0">{e.displayName} <span className="text-parchment-700 text-xs">({e.currentHp} HP)</span></span>
                </label>
                <button onClick={() => setRenaming({ id: e.id, name: e.displayName })} className="text-gold-500 hover:underline text-xs">Nombre</button>
                <button onClick={() => remove(e.id)} disabled={busy} className="text-ember-400 hover:underline text-xs disabled:opacity-40">Quitar</button>
              </>
            )}
          </div>
        ))}
        {enemies.length === 0 && <p className="text-parchment-700 text-sm col-span-full">Ningún enemigo colocado todavía. Añade uno del catálogo o coloca un encuentro guardado.</p>}
      </div>
      {notice}
      <SavedEncounters campaignId={campaignId} enemyTemplates={enemyTemplates} selected={selected} onLoaded={(ids) => onSelect([...selected, ...ids])} token={token} onChanged={onChanged} />
    </div>
  );
}

interface SavedEncountersProps {
  campaignId: string;
  enemyTemplates: any[];
  selected: string[];
  onLoaded: (enemyInstanceIds: string[]) => void;
  token: string;
  onChanged: () => void;
}

function SavedEncounters({ campaignId, enemyTemplates, selected, onLoaded, token, onChanged }: SavedEncountersProps) {
  const [saved, setSaved] = useState<any[]>([]);
  const [name, setName] = useState('');
  const load = useCallback(() => { api.getEncounters(token).then((list: any) => setSaved(list)).catch(() => {}); }, [token]);
  const { run, busy, notice } = useAction(load);
  useEffect(load, [load]);

  const replaces = saved.some((s) => s.name === name.trim());
  const save = () => {
    if (replaces && !confirm(`Ya tienes un encuentro llamado «${name.trim()}». ¿Lo sustituyes?`)) return;
    run(async () => {
      const result = await api.saveEncounter({ name, campaignId, enemyInstanceIds: selected }, token);
      setName('');
      return result;
    });
  };
  const place = (id: string) => run(async () => {
    const result: any = await api.loadEncounter(id, campaignId, token);
    onLoaded(result.enemyInstanceIds);
    onChanged();
    return result;
  });

  return (
    <div className="border border-stone-700 rounded-sm p-3 space-y-2">
      <p className="text-sm text-parchment-300">Encuentros guardados</p>
      {saved.map((s) => (
        <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
          <div className="min-w-0">
            <p className="break-words">{s.name}</p>
            <p className="text-xs text-parchment-700 break-words">{summary(s.enemies, enemyTemplates)}</p>
          </div>
          <div className="flex gap-3 text-xs shrink-0">
            <button onClick={() => place(s.id)} disabled={busy} className="text-gold-500 hover:underline disabled:opacity-40">Colocar</button>
            <button onClick={() => confirm(`¿Borrar el encuentro «${s.name}»?`) && run(() => api.deleteEncounter(s.id, token))} disabled={busy} className="text-ember-400 hover:underline disabled:opacity-40">Borrar</button>
          </div>
        </div>
      ))}
      {selected.length > 0 ? (
        <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-wrap gap-2">
          <input aria-label="Nombre del encuentro" placeholder={`Guardar ${selected.length === 1 ? 'el marcado' : `los ${selected.length} marcados`} como…`} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
          <button type="submit" disabled={busy || !name.trim()} className="btn-secondary text-sm disabled:opacity-40">Guardar</button>
        </form>
      ) : (
        <p className="text-xs text-parchment-700">Marca enemigos para guardarlos juntos y usarlos en cualquiera de tus campañas.</p>
      )}
      {notice}
    </div>
  );
}

/** "3 Goblin, Grunk el Tuerto" */
function summary(enemies: { enemyId: string; displayName?: string }[], templates: any[]): string {
  const counts = new Map<string, number>();
  for (const e of enemies) {
    const label = e.displayName ?? localizeName(templates, e.enemyId);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => (count > 1 ? `${count} ${label}` : label)).join(', ');
}
