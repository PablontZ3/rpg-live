import { CharacterBio, CharacterTitle, hasBio } from '@/components/shared/CharacterBio';
import { CharacterPortrait } from '@/components/shared/CharacterPortrait';
import { MarkList } from '@/components/shared/MarkList';
import { StatBar } from '@/components/shared/StatBar';
import { localizeName } from '@/lib/stats';
import { CampaignMember, CharacterMark } from '@/lib/types';

interface PartyPanelProps {
  members: CampaignMember[];
  marks?: CharacterMark[];
  ownCharacterId: string;
  characterHp: Record<string, { currentHp: number }>;
  presence: { id: string }[];
  classTemplates: any[];
}

/** Cómo están los compañeros, también fuera de combate */
export function PartyPanel({ members, marks, ownCharacterId, characterHp, presence, classTemplates }: PartyPanelProps) {
  const companions = members.filter((m) => m.character && m.character.id !== ownCharacterId);
  if (companions.length === 0) return null;

  return (
    <section data-tour="party" aria-label="Tu grupo">
      <h2 className="text-sm text-parchment-500 mb-2">Tu grupo</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {companions.map(({ id, userId, character }) => {
          const { name, level, classId, currentHp, maxHp = 0 } = character!;
          const hp = characterHp[character!.id]?.currentHp ?? currentHp;
          const away = presence.length > 0 && !presence.some((p) => p.id === userId);
          return (
            <li key={id} className="bg-stone-800 border border-stone-700 rounded-sm p-3 min-w-0">
              <div className="flex gap-3 mb-2">
                <CharacterPortrait character={character!} />
                <div className="min-w-0">
                  <p className="text-parchment-100 break-words">
                    {name}
                    {hp <= 0 && <span className="text-xs text-ember-400"> · caído</span>}
                    {away && <span className="text-xs text-parchment-700"> · sin conexión</span>}
                  </p>
                  <CharacterTitle character={character!} className="text-xs" />
                  <p className="text-xs font-mono text-parchment-700">Nv.{level} · {localizeName(classTemplates, classId)}</p>
                  <MarkList marks={marks} characterId={character!.id} className="mt-1" />
                </div>
              </div>
              <StatBar label="Vida" current={hp} max={Math.max(maxHp, hp)} color="ember" />
              {hasBio(character!) && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-parchment-500 mb-2">Conocer a {name}</summary>
                  <CharacterBio character={character!} />
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
