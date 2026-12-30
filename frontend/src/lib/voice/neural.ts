import { SAMPLE_RATE } from './files';
import type { WorkerReply, WorkerRequest } from './neural.worker';

export type NeuralEvent = Exclude<WorkerReply, { type: 'spoken' }>;

/** La voz descargable, vista desde la página: prepara las frases en `neural.worker.ts` y las hace sonar */
export class NeuralVoice {
  private readonly worker: Worker;
  private readonly waiting = new Map<number, (samples: Float32Array | null) => void>();
  private lastId = 0;

  constructor(onEvent: (event: NeuralEvent) => void) {
    this.worker = new Worker(new URL('./neural.worker.ts', import.meta.url));
    this.worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type !== 'spoken') return onEvent(data);
      this.waiting.get(data.id)?.(data.samples);
      this.waiting.delete(data.id);
    };
    this.worker.onerror = (event) => onEvent({ type: 'failed', message: event.message || 'No ha podido arrancar.' });
    this.post({ type: 'start' });
  }

  private post(request: WorkerRequest) {
    this.worker.postMessage(request);
  }

  prepare(text: string, voice: number, speed: number): Promise<Float32Array | null> {
    const id = ++this.lastId;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.post({ type: 'speak', id, text, voice, speed });
    });
  }

  stop() {
    this.worker.terminate();
    for (const resolve of this.waiting.values()) resolve(null);
    this.waiting.clear();
  }
}

/** `pitch` acelera o frena el sonido, y con él el tono; quien prepara la frase ya cuenta con eso en su velocidad */
export function play(audio: AudioContext, samples: Float32Array, pitch: number, volume: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted || samples.length === 0) return resolve();
    const buffer = audio.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.getChannelData(0).set(samples);
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    source.buffer = buffer;
    source.playbackRate.value = pitch;
    gain.gain.value = volume;
    source.connect(gain).connect(audio.destination);
    const stop = () => source.stop();
    source.onended = () => { signal.removeEventListener('abort', stop); resolve(); };
    signal.addEventListener('abort', stop);
    source.start();
  });
}
