'use client';

import { useEffect, useState } from 'react';
import { NpcIcon, ParticipantIcon, sideColor } from '@/components/shared/ParticipantIcon';
import { useCatalog } from '@/hooks/useCatalog';
import { useGround } from '@/hooks/useGround';
import { useOnce } from '@/hooks/useOnce';
import { useVoice } from '@/hooks/useVoice';
import { Tone, toneFor } from '@/lib/voice/tones';
import { api } from '@/lib/api';
import { isStanding, participantName, sameSide } from '@/lib/combat';
import { PortraitPicker } from '@/components/shared/PortraitPicker';
import { TargetSelect, sortTargets } from '@/components/shared/TargetSelect';
import { GuardControls } from '@/components/shared/GuardControls';
import { FriendlyFire, FriendlyFireDialog } from '@/components/shared/FriendlyFireDialog';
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
            <li key={npc.id} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-2 border border-stone-700 rounded-sm p-2">
              <NpcIcon npc={npc} className="w-10 h-10 shrink-0 text-parchment-300" />
              <div className="min-w-0 flex-1">
                <p className="text-parchment-100 break-words">
                  {npc.name}{' '}
                  <span className={`text-xs font-mono ${hp === 0 ? 'text-ember-400' : 'text-parchment-500'}`}>
                    {hp === null ? 'no combate' : hp === 0 ? 'caído' : `${hp}/${Math.max(npc.maxHp ?? 0, hp)} HP`}
                    {hp !== null && (npc.controlledByMaster ? ' · lo llevas tú' : ' · automático')}
                    {hp !== null && ` · daño ${npc.weaponDamage ?? '1d4'}${npc.accuracy ? ` · puntería +${npc.accuracy}` : ''}`}
                    {fighting && ' · en combate'}
                  </span>
                </p>
                {npc.description && <p className="text-xs text-parchment-700 whitespace-pre-line break-words">{npc.description}</p>}
              </div>
              <div className="flex gap-2 text-xs shrink-0 max-sm:basis-full max-sm:pl-[3.25rem]">
                <button onClick={() => setEditingId(npc.id)} className="btn-secondary px-2 py-1">Editar</button>
                <button onClick={() => remove(npc)} className="px-2 py-1 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20">Eliminar</button>
              </div>
            </li>
          );
        })}
        {npcs.length === 0 && editingId !== 'new' && <li className="text-parchment-700">Todavía no hay ningún NPC en esta campaña.</li>}
      </ul>
      {editingId === 'new' ? form() : <button onClick={() => setEditingId('new')} className="btn-primary text-sm">Crear NPC</button>}
    </div>
  );
}

function NpcForm({ campaignId, npc, token, onClose, onSaved }: { campaignId: string; npc?: NpcInstance; token: string; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(npc?.name ?? '');
  const [description, setDescription] = useState(npc?.description ?? '');
  const [portraitId, setPortraitId] = useState(npc?.portraitId ?? null);
  const [voiceId, setVoiceId] = useState(npc?.voiceId ?? null);
  const tones = useCatalog<Tone>('voices');
  const { load, sample } = useVoice();
  useEffect(load, [load]);
  const [fights, setFights] = useState(npc ? npc.currentHp !== null : false);
  const [hp, setHp] = useState(String(npc?.currentHp ?? 20));
  const [maxHp, setMaxHp] = useState(String(npc?.maxHp ?? npc?.currentHp ?? 20));
  const [controlledByMaster, setControlledByMaster] = useState(npc?.controlledByMaster ?? true);
  const [weaponDamage, setWeaponDamage] = useState(npc?.weaponDamage ?? '');
  const [accuracy, setAccuracy] = useState(String(npc?.accuracy ?? 0));
  const [error, setError] = useState<string | null>(null);

  const alreadyFights = !!npc && npc.currentHp !== null;
  const once = useOnce();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    once(save);
  }

  async function save() {
    setError(null);
    const data = {
      name: name.trim(),
      description: description.trim(),
      portraitId,
      voiceId,
      controlledByMaster,
      // Al crearlo empieza con toda la vida
      currentHp: fights ? parseInt(alreadyFights ? hp : maxHp, 10) || 0 : null,
      maxHp: fights ? parseInt(maxHp, 10) || 0 : null,
      // "d8" y "1D8 + 2" también valen: el servidor guarda "1d8+2"
      weaponDamage: weaponDamage.toLowerCase().replace(/\s+/g, '').replace(/^d/, '1d') || null,
      accuracy: parseInt(accuracy, 10) || 0,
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
    <form onSubmit={submit} className="border border-stone-700 rounded-sm p-3 space-y-2">
      <input autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del NPC" className={`w-full ${INPUT}`} />
      <textarea maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descripción (opcional)" className={`w-full h-16 ${INPUT}`} />
      <PortraitPicker value={portraitId} onChange={setPortraitId} color="#e4d4ab" />
      <div className="flex flex-wrap items-center gap-2 text-sm text-parchment-500">
        <label className="flex items-center gap-2">
          Voz
          <select value={voiceId ?? ''} onChange={(e) => setVoiceId(e.target.value || null)} className={INPUT}>
            <option value="">Según su nombre</option>
            {tones.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => sample({ text: `Soy ${name.trim() || 'un desconocido'}. ¿Qué os trae por aquí?`, name: name.trim(), tone: toneFor(tones, voiceId, name.trim()) })} className="btn-secondary text-xs px-2 py-1">🔊 Escuchar</button>
        <p className="basis-full text-xs text-parchment-700">Así lo oyen los jugadores con la voz encendida cuando escribes con su nombre en el chat. En cada dispositivo suena algo distinto.</p>
      </div>
      <label className="flex items-center gap-2 text-sm text-parchment-500">
        <input type="checkbox" checked={fights} onChange={(e) => setFights(e.target.checked)} />
        Puede combatir junto al grupo
      </label>
      {fights && (
        <div className="flex gap-3 flex-wrap items-center text-sm text-parchment-500">
          {alreadyFights && (
            <label className="flex items-center gap-2">
              Vida
              <input type="number" min={0} max={9999} value={hp} onChange={(e) => setHp(e.target.value)} className={`w-24 ${INPUT}`} />
            </label>
          )}
          <label className="flex items-center gap-2">
            {alreadyFights ? 'Vida máxima' : 'Vida'}
            <input type="number" min={1} max={9999} value={maxHp} onChange={(e) => setMaxHp(e.target.value)} className={`w-24 ${INPUT}`} />
          </label>
          <label className="flex items-center gap-2">
            Sus turnos
            <select value={controlledByMaster ? 'master' : 'auto'} onChange={(e) => setControlledByMaster(e.target.value === 'master')} className={INPUT}>
              <option value="master">Los juegas tú</option>
              <option value="auto">Se juegan solos</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            Daño
            <input value={weaponDamage} onChange={(e) => setWeaponDamage(e.target.value)} placeholder="1d4" className={`w-24 ${INPUT}`} />
          </label>
          <label className="flex items-center gap-2">
            Puntería
            <input type="number" min={0} max={20} value={accuracy} onChange={(e) => setAccuracy(e.target.value)} className={`w-20 ${INPUT}`} />
          </label>
          <p className="basis-full text-xs text-parchment-700">
            El daño se escribe con dados: 1d8 es una espada normal y 2d6+3, un golpe fuerte. Sin nada, ataca desarmado (1d4). La puntería se suma a su d20 para acertar: un goblin tiene 1 y un dragón, 9.
          </p>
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
  onAttack: (targetParticipantId: string) => void;
  onGuard: (allyParticipantId?: string) => void;
  onEndTurn: () => void;
}

/** Turno de un NPC que lleva el máster: atacar desde aquí y moverse haciendo clic en el mapa. */
export function NpcTurnControls({ combatState, participant, onAttack, onGuard, onEndTurn }: NpcTurnControlsProps) {
  const ground = useGround(combatState.terrain);
  const [targetId, setTargetId] = useState('');
  const [friendlyFire, setFriendlyFire] = useState<FriendlyFire | null>(null);
  const targets = sortTargets(participant, combatState.participants).filter(isStanding);
  const target = targets.find((p) => p.id === targetId) ?? targets.find((p) => !sameSide(participant, p));

  function attack(victim: CombatParticipant) {
    const act = () => onAttack(victim.id);
    if (sameSide(participant, victim)) setFriendlyFire({ targetName: participantName(victim), actionName: 'Ataque básico', attack: act });
    else act();
  }

  return (
    <div className="border border-gold-500 rounded-sm p-3 space-y-2">
      <p className="text-gold-500">Turno de {participant.npc?.name}: lo juegas tú</p>
      <p className="text-xs text-parchment-500">
        {participant.usedMainAction ? 'Ya no puede atacar en este turno.' : 'Elige a quién ataca; se acerca solo si puede llegar.'} Movimiento: {participant.movementLeft}. Para moverlo, abre el mapa y haz clic en una casilla.
      </p>
      {targets.length > 0 && <TargetSelect actor={participant} targets={targets} value={target?.id ?? ''} ground={ground} onChange={setTargetId} />}
      <div className="flex gap-2 flex-wrap">
        {target && (
          <button disabled={participant.usedMainAction} onClick={() => attack(target)} className="btn-secondary text-xs disabled:opacity-40">
            <ParticipantIcon participant={target} className={`inline w-4 h-4 mr-1 align-text-bottom ${sideColor(target)}`} />
            Atacar a {participantName(target)}
          </button>
        )}
        <button onClick={onEndTurn} className="btn-primary text-xs">Terminar turno</button>
      </div>
      <GuardControls actor={participant} participants={combatState.participants} onGuard={onGuard} />
      <FriendlyFireDialog pending={friendlyFire} onClose={() => setFriendlyFire(null)} />
    </div>
  );
}
