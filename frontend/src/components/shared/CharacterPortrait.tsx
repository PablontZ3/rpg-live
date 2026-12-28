import { colorOf, portraitOf, useCustomization } from '@/lib/customization';

interface CharacterPortraitProps {
  character: { name?: string; classId?: string; portraitId?: string | null; colorId?: string | null };
  /** Tamaño y márgenes del recuadro */
  className?: string;
}

/** Retrato de un personaje, en su color. Es decorativo: el nombre va siempre al lado */
export function CharacterPortrait({ character, className = 'w-12 h-12' }: CharacterPortraitProps) {
  const color = colorOf(useCustomization(), character);
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-sm border bg-stone-950 ${className}`} style={{ borderColor: color }}>
      <PortraitIcon character={character} className="w-[84%] h-[84%]" />
    </span>
  );
}

/** Solo el dibujo, sin recuadro. Sin retrato, la inicial del nombre. `color` gana al del personaje */
export function PortraitIcon({ character, className, color }: CharacterPortraitProps & { color?: string }) {
  const options = useCustomization();
  const portrait = portraitOf(options, character);
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={className} fill={color ?? colorOf(options, character)}>
      {portrait
        ? <path d={portrait.path} />
        : <text x="256" y="390" textAnchor="middle" fontSize="380" className="font-display">{character.name?.[0]?.toUpperCase()}</text>}
    </svg>
  );
}
