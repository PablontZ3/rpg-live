'use client';

import { create } from 'zustand';
import { Spoken, hasDeviceVoice, speakOnDevice } from '@/lib/voice/device';
import { CACHE, FILES } from '@/lib/voice/files';
import { NeuralVoice, play } from '@/lib/voice/neural';
import { pieces } from '@/lib/voice/text';
import { hashOf } from '@/lib/voice/tones';

/** Lo que cada uno elige, guardado en su navegador */
interface Settings {
  on: boolean;
  engine: 'device' | 'neural';
  /** La voz del aparato que hace de narrador (`voiceURI`); sin nada, la mejor que haya */
  deviceVoice: string | null;
  /** La de la voz descargable (`NEURAL_NAMES`) */
  neuralVoice: number;
  rate: number;
  volume: number;
}

type Download = 'none' | 'downloading' | 'loading' | 'ready' | 'failed';

interface VoiceState extends Settings {
  speaking: boolean;
  download: Download;
  /** De 0 a 1 */
  progress: number;
  problem: string | null;
  /** Este aparato tarda más en preparar la voz que en decirla */
  slow: boolean;
  /** Lee lo guardado y, si toca, prepara la voz descargada */
  load: () => void;
  change: (settings: Partial<Settings>) => void;
  toggle: () => void;
  /** Lo añade a lo que se está leyendo */
  say: (spoken: Spoken) => void;
  /** Lo lee ya, aunque la voz esté apagada: para probar cómo suena */
  sample: (spoken: Spoken) => void;
  hush: () => void;
  install: () => void;
  uninstall: () => Promise<void>;
}

const SETTINGS_KEY = 'rpg_voice';
/** Está mientras la voz descargada arranca. Si sigue ahí al volver, es que el navegador se cerró por falta de memoria */
const STARTING_KEY = 'rpg_voice_starting';
const DEFAULTS: Settings = { on: false, engine: 'device', deviceVoice: null, neuralVoice: 6, rate: 1, volume: 1 };
/** Con más frases por leer, las más antiguas ya no vienen a cuento */
const MAX_WAITING = 40;

/** El navegador solo guarda la voz y comprueba su huella en una página segura (https o este mismo equipo) */
export const canInstall = () => typeof window !== 'undefined' && window.isSecureContext && 'caches' in window && typeof Worker !== 'undefined';

let neural: NeuralVoice | null = null;
let audio: AudioContext | null = null;
let waiting: Spoken[] = [];
let reading: AbortController | null = null;

function remembered(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

export const useVoice = create<VoiceState>((set, get) => {
  function save() {
    const { on, engine, deviceVoice, neuralVoice, rate, volume } = get();
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ on, engine, deviceVoice, neuralVoice, rate, volume }));
  }

  function startNeural() {
    if (neural) return;
    set({ download: 'downloading', progress: 0, problem: null, slow: false });
    neural = new NeuralVoice((event) => {
      if (event.type === 'progress') set({ progress: event.fraction });
      if (event.type === 'loading') {
        localStorage.setItem(STARTING_KEY, '1');
        set({ download: 'loading' });
      }
      if (event.type === 'ready') {
        localStorage.removeItem(STARTING_KEY);
        set({ download: 'ready', slow: event.slowness > 1 });
      }
      if (event.type === 'failed') {
        console.error('La voz descargable ha fallado:', event.message);
        localStorage.removeItem(STARTING_KEY);
        neural?.stop();
        neural = null;
        set({ download: 'failed', engine: 'device', problem: 'No se ha podido preparar la voz. Mira que tengas conexión y sitio libre, y prueba otra vez: lo que ya se bajó no se repite.' });
        save();
      }
    });
  }

  /** Deja lista una frase; lo que devuelve la hace sonar. Mientras la voz descargada no esté, lee la del aparato */
  function prepare(spoken: Spoken, signal: AbortSignal): () => Promise<void> {
    const { engine, download, deviceVoice, neuralVoice, rate, volume } = get();
    const onDevice = () => (hasDeviceVoice() ? speakOnDevice(spoken, deviceVoice, { rate, volume }, signal) : Promise.resolve());
    if (engine !== 'neural' || download !== 'ready' || !neural) return onDevice;
    const { tone, name = '', text } = spoken;
    // Un personaje no usa la del narrador si tiene otra
    const options = tone?.neural.filter((n) => n !== neuralVoice) ?? [];
    const voice = !tone ? neuralVoice : options[hashOf(name) % options.length] ?? tone.neural[0];
    const pitch = tone?.pitch ?? 1;
    const samples = neural.prepare(text, voice, (rate * (tone?.rate ?? 1)) / pitch);
    return async () => {
      const ready = await samples;
      if (signal.aborted) return;
      if (ready && audio?.state === 'running') await play(audio, ready, pitch, volume, signal);
      else await onDevice();
    };
  }

  async function read() {
    if (reading) return;
    const controller = new AbortController();
    reading = controller;
    set({ speaking: true });
    let next: (() => Promise<void>) | null = null;
    while (!controller.signal.aborted && (next || waiting.length > 0)) {
      const now = next ?? prepare(waiting.shift()!, controller.signal);
      const following = waiting.shift();
      next = following ? prepare(following, controller.signal) : null; // se prepara mientras suena la anterior
      await now();
    }
    if (reading === controller) {
      reading = null;
      set({ speaking: false });
    }
  }

  function enqueue({ text, ...who }: Spoken) {
    waiting = [...waiting, ...pieces(text).map((piece) => ({ text: piece, ...who }))].slice(-MAX_WAITING);
    if (waiting.length > 0) void read();
  }

  /** Los navegadores no dejan sonar nada hasta que se toca la página: hay que llamarlo desde un toque */
  function unlock() {
    audio ??= new AudioContext();
    if (audio.state !== 'running') void audio.resume();
    if (hasDeviceVoice() && !speechSynthesis.speaking) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  }

  let listening = false;

  return {
    ...DEFAULTS,
    speaking: false,
    download: 'none',
    progress: 0,
    problem: null,
    slow: false,
    load: () => {
      if (listening) return;
      listening = true;
      set(remembered());
      if (hasDeviceVoice()) speechSynthesis.getVoices(); // la primera vez suele venir vacía: así las va cargando
      const first = () => {
        window.removeEventListener('pointerup', first);
        window.removeEventListener('keydown', first);
        if (get().on) unlock();
      };
      window.addEventListener('pointerup', first);
      window.addEventListener('keydown', first);
      window.addEventListener('pagehide', () => get().hush()); // Chrome sigue leyendo aunque se cierre la página
      if (get().engine !== 'neural') return;
      if (localStorage.getItem(STARTING_KEY)) {
        localStorage.removeItem(STARTING_KEY);
        set({ engine: 'device', download: 'failed', problem: 'La última vez, este aparato no pudo con la voz descargada: seguramente le falta memoria. Se usa la suya.' });
        save();
      } else if (get().on) startNeural();
    },
    change: (settings) => {
      set(settings);
      save();
      if (get().engine === 'neural' && get().on) startNeural();
    },
    toggle: () => {
      const on = !get().on;
      if (on) unlock();
      else get().hush();
      get().change({ on });
      if (on) enqueue({ text: 'Voz activada.' });
    },
    say: (spoken) => { if (get().on) enqueue(spoken); },
    sample: (spoken) => {
      unlock();
      get().hush();
      if (get().engine === 'neural') startNeural(); // si estaba apagada, aún no ha arrancado
      enqueue(spoken);
    },
    hush: () => {
      waiting = [];
      reading?.abort();
      reading = null;
      set({ speaking: false });
    },
    install: () => {
      unlock();
      set({ engine: 'neural' });
      save();
      startNeural();
    },
    uninstall: async () => {
      get().hush();
      neural?.stop();
      neural = null;
      set({ engine: 'device', download: 'none', progress: 0, problem: null, slow: false });
      save();
      localStorage.removeItem(STARTING_KEY);
      await caches.delete(CACHE);
    },
  };
});

/** Si la voz ya está bajada en este aparato, aunque no se esté usando */
export async function isInstalled(): Promise<boolean> {
  if (!canInstall()) return false;
  const saved = await (await caches.open(CACHE)).keys();
  return saved.length >= FILES.length;
}
