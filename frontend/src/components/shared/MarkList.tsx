import { CharacterMark } from '@/lib/types';

/** Lo que la historia le ha hecho a un personaje, debajo de su nombre. No ocupa nada si no le ha pasado nada */
export function MarkList({ marks = [], characterId, className = '' }: { marks?: CharacterMark[]; characterId: string; className?: string }) {
  const own = marks.filter((m) => m.characterId === characterId);
  if (own.length === 0) return null;
  return (
    <ul aria-label="Marcas de la historia" className={`flex flex-wrap gap-1 text-xs ${className}`}>
      {own.map((m) => <li key={m.id} className="border border-gold-600 text-gold-400 rounded-sm px-1.5 py-0.5 break-words min-w-0">{m.text}</li>)}
    </ul>
  );
}
