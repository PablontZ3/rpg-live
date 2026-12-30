import { Tone, hashOf } from './tones';

export interface Spoken {
  text: string;
  /** Sin tono, lo dice el narrador */
  tone?: Tone;
  /** Quién habla: los que comparten tono no tienen por qué compartir voz */
  name?: string;
}

export interface SpeechOptions {
  rate: number;
  volume: number;
}

/** Nombres de las voces en español de Windows, Edge, macOS e iOS: el navegador no dice si son de hombre o de mujer */
const FEMALE = /helena|laura|elvira|m[oó]nica|paulina|dalia|sabina|marisol|paloma|abril|ximena|elena|sof[ií]a|camila|catalina|salom[eé]|isabela|ang[eé]lica|francisca|google espa/i;
const MALE = /pablo|[aá]lvaro|jorge|diego|juan|ra[uú]l|carlos|tom[aá]s|gonzalo|alonso|mateo|enrique|andr[eé]s|mart[ií]n|rodrigo|lorenzo/i;
/** Las de adorno que traen los Mac y los iPhone: suenan peor que la normal */
const TOYS = /eddy|flo\b|grandma|grandpa|abuel|reed|rocko|sandy|shelley/i;

function quality({ name, lang }: SpeechSynthesisVoice): number {
  return (/natural|online/i.test(name) ? 8 : 0) + (/premium|enhanced|mejorada/i.test(name) ? 6 : 0) + (/google/i.test(name) ? 3 : 0)
    + (/^es[-_]ES/i.test(lang) ? 2 : 0) - (TOYS.test(name) ? 10 : 0);
}

export const hasDeviceVoice = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Las voces en español de este dispositivo, la mejor primero */
export function deviceVoices(): SpeechSynthesisVoice[] {
  if (!hasDeviceVoice()) return [];
  return speechSynthesis.getVoices().filter((v) => /^es([-_]|$)/i.test(v.lang)).sort((a, b) => quality(b) - quality(a));
}

export const narratorVoice = (voices: SpeechSynthesisVoice[], uri: string | null) => voices.find((v) => v.voiceURI === uri) ?? voices[0];

/** Para un personaje: una de su género que no sea la del narrador, si la hay. Las peores solo se usan si no queda otra */
function castVoice(voices: SpeechSynthesisVoice[], narrator: SpeechSynthesisVoice | undefined, tone: Tone, name: string): SpeechSynthesisVoice | undefined {
  const mine = voices.filter((v) => (tone.gender === 'female' ? FEMALE : MALE).test(v.name));
  const others = mine.filter((v) => v !== narrator);
  const pool = others.length > 0 ? others : mine;
  const best = pool.filter((v) => quality(v) >= quality(pool[0]) - 2);
  return best[hashOf(name) % best.length] ?? narrator;
}

// Chrome descarta la frase, y con ella su aviso de que ha acabado, si nadie la guarda
let current: SpeechSynthesisUtterance | null = null;

/** Lee una frase y espera a que acabe. Nunca falla: si el navegador no la lee, se sigue con la siguiente */
export function speakOnDevice({ text, tone, name = '' }: Spoken, narratorUri: string | null, { rate, volume }: SpeechOptions, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const voices = deviceVoices();
    const narrator = narratorVoice(voices, narratorUri);
    const voice = tone ? castVoice(voices, narrator, tone, name) : narrator;
    const utterance = new SpeechSynthesisUtterance(text);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang.replace('_', '-') ?? 'es-ES';
    utterance.rate = rate * (tone?.rate ?? 1);
    utterance.pitch = tone?.pitch ?? 1;
    utterance.volume = volume;
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      current = null;
      resolve();
    };
    const stop = () => { speechSynthesis.cancel(); done(); };
    // A veces el navegador no avisa de que ha acabado: pasado de sobra lo que tarda, se da por leída
    const timer = setTimeout(stop, 6000 + (text.length * 150) / utterance.rate);
    utterance.onend = done;
    utterance.onerror = done;
    signal.addEventListener('abort', stop);
    current = utterance;
    speechSynthesis.speak(utterance);
  });
}
