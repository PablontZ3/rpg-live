'use client';

import { useState } from 'react';
import { useAction } from '@/hooks/useAction';
import { api } from '@/lib/api';
import { healsOutsideCombat, skillAtRank, skillRequiredLevel } from '@/lib/skills';
import { CampaignMember, Character } from '@/lib/types';

interface HealingPanelProps {
  campaignId: string;
  character: Character & { learnedSkills?: { skillId: string; rank: number }[] };
  members: CampaignMember[];
  characterHp: Record<string, { currentHp: number }>;
  skillTemplates: any[];
  klass: any;
  token: string;
  onChanged: () => void;
}

/** Curar y reanimar con habilidades fuera de combate */
export function HealingPanel({ campaignId, character, members, characterHp, skillTemplates, klass, token, onChanged }: HealingPanelProps) {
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
  const target = people.find((c) => c.id === targetId) ?? people.find((c) => c.id === character.id);
  const health = (c: Character) => {
    const hp = characterHp[c.id]?.currentHp ?? c.currentHp;
    return hp <= 0 ? 'caído' : `${hp}/${Math.max(c.maxHp ?? 0, hp)} HP`;
  };

  return (
    <section data-tour="healing" aria-label="Curar" className="border border-arcane-600 rounded-sm p-3 space-y-3">
      <p className="text-sm text-parchment-300">Curar ahora, sin combate</p>
      {notice}
      <label className="flex flex-wrap items-center gap-2 text-sm text-parchment-500">
        A quién
        <select value={target?.id ?? ''} onChange={(e) => setTargetId(e.target.value)} className="bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-parchment-100 max-w-full">
          {people.map((c) => <option key={c.id} value={c.id}>{c.id === character.id ? 'A mí' : c.name} · {health(c)}</option>)}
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
