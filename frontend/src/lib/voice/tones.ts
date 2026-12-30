/** Una voz de content/voices.json: cómo suena quien habla */
export interface Tone {
  id: string;
  name: string;
  gender: 'female' | 'male';
  pitch: number;
  rate: number;
  neural: number[]; // cuáles valen de la voz descargable
}

/** Lo que va delante del nombre y no dice si es él o ella */
const TITLES = /^(el|la|los|las|un|una|don|doña|sir|lady|señor|señora)\s+/i;

/** El mismo nombre da siempre el mismo número: así cada uno conserva su voz */
export function hashOf(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash;
}

/** La voz que le ha puesto el máster o, si no, la de hombre o mujer que sugiere el nombre */
export function toneFor(tones: Tone[], voiceId: string | null | undefined, name: string): Tone | undefined {
  const chosen = tones.find((t) => t.id === voiceId);
  if (chosen) return chosen;
  const feminine = /^(la|una|doña|lady|señora)\s/i.test(name) || /a$/i.test(name.replace(TITLES, '').split(/[\s,]/)[0]);
  return tones.find((t) => t.gender === (feminine ? 'female' : 'male'));
}
