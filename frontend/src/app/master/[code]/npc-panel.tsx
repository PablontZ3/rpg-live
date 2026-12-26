'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { CombatParticipant, CombatState, NpcInstance } from '@/lib/types';

const INPUT = 'bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm';

interface NpcPanelProps {
  campaignId: string;
  npcs: NpcInstance[];
  combatState: CombatState | null;
  token: string;
  onChanged: () => void;
}

/** Los NPC de la campaña: el máster los crea, los edita y luego los elige al montar un encuentro. */
export function NpcPanel({ campaignId, npcs, combatState, token, onChanged }: NpcPanelProps) {
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(npc: NpcInstance) {
    if (!confirm(`¿Eliminar a ${npc.name}? Esta acción no se puede deshacer.`)) return;
    setError(null);
    try {
      await api.removeNpc(campaignId, npc.id, token);
      onChanged();
    } catch (err: any) {
      setError(err.message);
    }
  }

  function form(npc?: NpcInstance) {
    return (
      <NpcForm
        campaignId={campaignId}
        npc={npc}
        token={token}
        onClose={() => setEditingId(null)}
        onSaved={() => { setEditingId(null); onChanged(); }}
      />
    );
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-ember-400 text-sm">{error}</p>}
      <ul className="space-y-2 text-sm">
        {npcs.map((npc) => {
          if (editingId === npc.id) return <li key={npc.id}>{form(npc)}</li>;
          // En combate la vida cambia en cada golpe y llega por el estado del combate
          const fighting = combatState?.participants.find((p) => p.npc?.id === npc.id)?.npc;
          const hp = fighting?.currentHp ?? npc.currentHp;
          return (
            <li key={npc.id} className="flex items-center justify-between gap-3 border border-stone-700 rounded-sm p-2">
              <div className="min-w-0">
                <p className="text-parchment-100 break-words">
                  {npc.name}{' '}
                  <span className={`text-xs font-mono ${hp === 0 ? 'text-ember-400' : 'text-parchment-500'}`}>
                    {hp === null ? 'no combate' : hp === 0 ? 'caído' : `${hp} HP`}
                    {hp !== null && (npc.controlledByMaster ? ' · lo llevas tú' : ' · automático')}
                    {fighting && ' · en combate'}
                  </span>
                </p>
                {npc.description && <p className="text-xs text-parchment-700 whitespace-pre-line break-words">{npc.description}</p>}
              </div>
              <div className="flex gap-2 text-xs shrink-0">
                <button onClick={() => setEditingId(npc.id)} className="btn-secondary px-2 py-1">Editar</button>
                <button onClick={() => remove(npc)} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Eliminar</button>
              </div>
            </li>
          );
        })}
        {npcs.length === 0 && editingId !== 'new' && <li className="text-stone-600">Todavía no hay ningún NPC en esta campaña.</li>}
      </ul>
      {editingId === 'new' ? form() : <button onClick={() => setEditingId('new')} className="btn-primary text-sm">Crear NPC</button>}
    </div>
  );
}

function NpcForm({ campaignId, npc, token, onClose, onSaved }: { campaignId: string; npc?: NpcInstance; token: string; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(npc?.name ?? '');
  const [description, setDescription] = useState(npc?.description ?? '');
  const [fights, setFights] = useState(npc ? npc.currentHp !== null : false);
  const [hp, setHp] = useState(String(npc?.currentHp ?? 20));
  const [controlledByMaster, setControlledByMaster] = useState(npc?.controlledByMaster ?? true);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const data = {
      name: name.trim(),
      description: description.trim(),
      controlledByMaster,
      currentHp: fights ? parseInt(hp, 10) || 0 : null,
    };
    try {
      if (npc) await api.updateNpc(campaignId, npc.id, data, token);
      else await api.createNpc(campaignId, data, token);
      onSaved();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <form onSubmit={save} className="border border-stone-700 rounded-sm p-3 space-y-2">
      <input autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del NPC" className={`w-full ${INPUT}`} />
      <textarea maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descripción (opcional)" className={`w-full h-16 ${INPUT}`} />
      <label className="flex items-center gap-2 text-sm text-parchment-500">
        <input type="checkbox" checked={fights} onChange={(e) => setFights(e.target.checked)} />
        Puede combatir junto al grupo
      </label>
      {fights && (
        <div className="flex gap-3 flex-wrap items-center text-sm text-parchment-500">
          <label className="flex items-center gap-2">
            Vida
            <input type="number" min={0} max={9999} value={hp} onChange={(e) => setHp(e.target.value)} className={`w-24 ${INPUT}`} />
          </label>
          <label className="flex items-center gap-2">
            Sus turnos
            <select value={controlledByMaster ? 'master' : 'auto'} onChange={(e) => setControlledByMaster(e.target.value === 'master')} className={INPUT}>
              <option value="master">Los juegas tú</option>
              <option value="auto">Se juegan solos</option>
            </select>
          </label>
        </div>
      )}
      {error && <p className="text-ember-400 text-sm">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" className="btn-primary text-sm">Guardar NPC</button>
        <button type="button" onClick={onClose} className="btn-secondary text-sm">Cancelar</button>
      </div>
    </form>
  );
}

interface NpcTurnControlsProps {
  combatState: CombatState;
  participant: CombatParticipant;
  error: string | null;
  onAttack: (targetParticipantId: string) => void;
  onEndTurn: () => void;
}

/** Turno de un NPC que lleva el máster: atacar desde aquí y moverse haciendo clic en el mapa. */
export function NpcTurnControls({ combatState, participant, error, onAttack, onEndTurn }: NpcTurnControlsProps) {
  const targets = combatState.participants.filter((p) => p.enemy && p.enemy.currentHp > 0);
  return (
    <div className="border border-gold-500 rounded-sm p-3 space-y-2">
      <p className="text-gold-500">Turno de {participant.npc?.name}: lo juegas tú</p>
      <p className="text-xs text-parchment-500">
        {participant.usedMainAction ? 'Ya ha atacado.' : 'Elige a quién ataca; se acerca solo si puede llegar.'} Movimiento: {participant.movementLeft}. Para moverlo, abre el mapa y haz clic en una casilla.
      </p>
      {error && <p className="text-ember-400 text-xs">{error}</p>}
      <div className="flex gap-2 flex-wrap">
        {targets.map((t) => (
          <button key={t.id} disabled={participant.usedMainAction} onClick={() => onAttack(t.id)} className="btn-secondary text-xs disabled:opacity-40">
            Atacar a {t.enemy?.displayName} ({t.enemy?.currentHp} HP)
          </button>
        ))}
        <button onClick={onEndTurn} className="btn-primary text-xs">Terminar turno</button>
      </div>
    </div>
  );
}
