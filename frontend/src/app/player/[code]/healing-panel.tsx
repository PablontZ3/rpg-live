'use client';

import { useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { healsOutsideCombat, skillAtRank, skillRequiredLevel } from '@/lib/skills';
import { CampaignMember, Character, NpcInstance } from '@/lib/types';

interface HealingPanelProps {
  campaignId: string;
  character: Character & { learnedSkills?: { skillId: string; rank: number }[] };
  members: CampaignMember[];
  npcs: NpcInstance[];
  characterHp: Record<string, { currentHp: number }>;
  skillTemplates: any[];
  klass: any;
  token: string;
  onChanged: () => void;
}

/** Curar y reanimar con habilidades fuera de combate */
export function HealingPanel({ campaignId, character, members, npcs, characterHp, skillTemplates, klass, token, onChanged }: HealingPanelProps) {
  const { run, busy, notice } = useAction(onChanged);
  const [targetId, setTargetId] = useState('');

  const skills = (character.learnedSkills ?? [])
    .map(({ skillId, rank }) => ({ template: skillTemplates.find((s) => s.id === skillId), rank }))
    .filter(({ template }) => template && character.level >= skillRequiredLevel(klass, template.id))
    .map(({ template, rank }) => skillAtRank(template, rank))
    .filter(healsOutsideCombat);
  if (skills.length === 0) return null;

  // Solo quienes están en la misma escena
  const scene = members.find((m) => m.character?.id === character.id)?.scene ?? null;
  const people = members.filter((m) => m.character && (m.scene ?? null) === scene).map((m) => m.character!);
  const health = (hp: number, maxHp: number) => (hp <= 0 ? 'caído' : `${hp}/${Math.max(maxHp, hp)} HP`);
  const options = [
    ...people.map((c) => ({ id: c.id, label: `${c.id === character.id ? 'A mí' : c.name} · ${health(characterHp[c.id]?.currentHp ?? c.currentHp, c.maxHp ?? 0)}` })),
    ...npcs.filter((npc) => npc.currentHp !== null).map((npc) => ({ id: npc.id, label: `${npc.name} · ${health(npc.currentHp!, npc.maxHp ?? 0)}` })),
  ];
  const target = options.find((o) => o.id === targetId) ?? options.find((o) => o.id === character.id);

  return (
    <section data-tour="healing" aria-label="Curar" className="border border-arcane-600 rounded-sm p-3 space-y-3">
      <p className="text-sm text-parchment-300">Curar ahora, sin combate</p>
      {notice}
      <label className="flex flex-wrap items-center gap-2 text-sm text-parchment-500">
        A quién
        <select value={target?.id ?? ''} onChange={(e) => setTargetId(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-parchment-100 max-w-full">
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        {skills.map((s) => (
          <button key={s.id} title={s.description} disabled={busy || character.currentMp < (s.cost ?? 0)} onClick={() => run(() => api.useSkillOutside(character.id, s.id, campaignId, target?.id, token))} className="btn-secondary text-xs disabled:opacity-40">
            {s.name} ({s.cost ? `${s.cost} ${klass?.resourceName ?? 'Recurso'}` : 'Gratis'}){(s.target ?? 'self') === 'self' && ' · sobre ti'}
          </button>
        ))}
      </div>
    </section>
  );
}
