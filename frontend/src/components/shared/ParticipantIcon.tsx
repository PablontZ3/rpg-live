import { PortraitIcon } from './CharacterPortrait';
import { useCatalog } from '@/hooks/useCatalog';
import { CombatParticipant } from '@/lib/types';

/** Dibujo de un enemigo o de una invocación, del color del texto. Lo dice `icon` en enemies.json; si falta, uno común */
export function EnemyIcon({ enemyId, className }: { enemyId: string; className?: string }) {
  const icon = useCatalog('enemies').find((e) => e.id === enemyId)?.icon;
  const icons = useCatalog('icons');
  const { path } = icons.find((i) => i.id === icon) ?? icons.find((i) => i.id === 'default') ?? {};
  return <svg viewBox="0 0 512 512" aria-hidden className={className} fill="currentColor">{path && <path d={path} />}</svg>;
}

/** Retrato de un NPC, del color del texto. Sin elegir ninguno, el que se sugiere para "npc" */
export function NpcIcon({ npc, className }: { npc: { name: string; portraitId?: string | null }; className?: string }) {
  return <PortraitIcon character={{ name: npc.name, portraitId: npc.portraitId, classId: 'npc' }} color="currentColor" className={className} />;
}

/** El dibujo de quien participa en un combate, sea quien sea */
export function ParticipantIcon({ participant: p, className }: { participant?: CombatParticipant | null; className?: string }) {
  if (p?.character) return <PortraitIcon character={p.character} className={className} />;
  if (p?.enemy) return <EnemyIcon enemyId={p.enemy.enemyId} className={className} />;
  return p?.npc ? <NpcIcon npc={p.npc} className={className} /> : null;
}

/** Color del texto según el bando, para las listas; en el mapa lo decide CombatGrid */
export const sideColor = (p: CombatParticipant) => (p.npc ? 'text-parchment-300' : p.enemy && !p.isAlly ? 'text-ember-400' : 'text-arcane-400');
