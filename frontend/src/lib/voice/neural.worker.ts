/// <reference lib="webworker" />
import { CACHE, FILES, FileName, HOSTS, SAMPLE_RATE, TOTAL_BYTES, VoiceFile } from './files';

/**
 * Descarga la voz y la usa, aparte de la página para no congelarla: preparar una
 * frase ocupa el procesador uno o varios segundos.
 */

export type WorkerRequest = { type: 'start' } | { type: 'speak'; id: number; text: string; voice: number; speed: number };
export type WorkerReply =
  | { type: 'progress'; fraction: number }
  | { type: 'loading' }
  | { type: 'ready'; slowness: number } // segundos que tarda en preparar cada segundo de voz
  | { type: 'failed'; message: string }
  | { type: 'spoken'; id: number; samples: Float32Array | null };

const worker = self as unknown as DedicatedWorkerGlobalScope;
const reply = (message: WorkerReply, transfer: Transferable[] = []) => worker.postMessage(message, transfer);

// Medidas del modelo (tts.json, que viene con él)
const CHUNK = 512 * 6;
const CHANNELS = 24 * 6;
const VOICES = 10;
const STYLE = [50, 256];
const RHYTHM = [8, 16];
const STYLES_HEADER = 48;

let received = 0;
/** Muchos avisos por segundo no se ven y despiertan a la página cada vez */
let announced = 0;
function count(bytes: number) {
  received += bytes;
  const fraction = Math.min(1, received / TOTAL_BYTES);
  if (fraction - announced < 0.005 && fraction < 1) return;
  announced = fraction;
  reply({ type: 'progress', fraction });
}

async function download(path: string, weight: (bytes: number) => number): Promise<Uint8Array> {
  let failure: unknown;
  for (const host of HOSTS) {
    let counted = 0;
    try {
      const response = await fetch(host + path);
      if (!response.ok || !response.body) throw new Error(`${host}: ${response.status}`);
      const chunks: Uint8Array[] = [];
      let size = 0;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.length;
        counted += weight(value.length);
        count(weight(value.length));
      }
      const all = new Uint8Array(size);
      let at = 0;
      for (const chunk of chunks) { all.set(chunk, at); at += chunk.length; }
      return all;
    } catch (error) {
      failure = error;
      received -= counted; // se repite desde el otro sitio
    }
  }
  throw failure;
}

/** `export default "…";` con el contenido en base64: se lee como texto, no se ejecuta */
function decodePart(module: Uint8Array): Uint8Array {
  const text = atob(new TextDecoder().decode(module.subarray(module.indexOf(34) + 1, module.lastIndexOf(34))));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

async function fetchFile(file: VoiceFile): Promise<Uint8Array> {
  if (file.path) return download(file.path, (bytes) => bytes);
  const bytes = new Uint8Array(file.size);
  let at = 0;
  for (const path of file.parts!) {
    const part = decodePart(await download(path, (b) => b * 0.75)); // en base64 ocupa un tercio más
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

const keyOf = (file: VoiceFile) => `/voz/${file.sha256}`;

/** Lo baja si no está ya en este dispositivo. Solo se guarda lo que coincide con su huella */
async function ensure(cache: Cache, file: VoiceFile) {
  if (await cache.match(keyOf(file))) return count(file.size);
  const bytes = await fetchFile(file);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)), (b) => b.toString(16).padStart(2, '0')).join('');
  if (hash !== file.sha256) throw new Error('La voz descargada no es la esperada.');
  await cache.put(keyOf(file), new Response(bytes as BodyInit));
}

async function open(cache: Cache, name: FileName): Promise<ArrayBuffer> {
  return (await cache.match(keyOf(FILES.find((f) => f.name === name)!)))!.arrayBuffer();
}

let ort: any;
const sessions: Partial<Record<FileName, any>> = {};
let letters: Int32Array;
let styles: ArrayBuffer;
let steps = 5;

async function start() {
  // Primero todo a la caché, de uno en uno: si se corta, lo ya bajado no se repite
  const cache = await caches.open(CACHE);
  for (const file of FILES) await ensure(cache, file);
  reply({ type: 'loading' });

  const module = URL.createObjectURL(new Blob([await open(cache, 'runtime')], { type: 'text/javascript' }));
  ort = await import(/* webpackIgnore: true */ module);
  URL.revokeObjectURL(module);
  ort.env.wasm.numThreads = 1; // con más haría falta aislar la página, y dejarían de verse las imágenes de fuera
  ort.env.wasm.wasmBinary = await open(cache, 'wasm');
  for (const name of ['duration', 'text', 'vector', 'vocoder'] as const) sessions[name] = await ort.InferenceSession.create(new Uint8Array(await open(cache, name)));
  letters = new Int32Array(await open(cache, 'letters'));
  styles = await open(cache, 'styles');

  // Cuánto tarda este dispositivo decide cuánto se afina: que la voz no se quede esperando a la frase siguiente
  await synthesize('Hola.', 0, 1); // la primera siempre es más lenta
  const from = performance.now();
  const sample = await synthesize('Las antorchas se apagan una a una.', 0, 1);
  const perStep = (performance.now() - from) / 1000 / (sample.length / SAMPLE_RATE) / (steps + 0.7); // el resto cuesta como 0,7 pasos
  steps = [8, 5].find((n) => perStep * (n + 0.7) < 0.6) ?? 3;
  reply({ type: 'ready', slowness: perStep * (steps + 0.7) });
}

const floats = (data: Float32Array, dims: number[]) => new ort.Tensor('float32', data, dims);
const slice = (offset: number, index: number, [rows, columns]: number[]) =>
  floats(new Float32Array(styles, offset + index * rows * columns * 4, rows * columns), [1, rows, columns]);

function gaussian(length: number): Float32Array {
  return new Float32Array(length).map(() => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()));
}

/** Del texto al sonido: cuánto dura, qué dice y, partiendo de ruido, `steps` pasadas que lo afinan */
async function synthesize(text: string, voice: number, speed: number): Promise<Float32Array> {
  const ids = Array.from(`<es>${text.normalize('NFKD')}</es>`, (c) => letters[c.charCodeAt(0)]).filter((id) => id >= 0);
  const length = ids.length;
  const text_ids = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, length]);
  const text_mask = floats(new Float32Array(length).fill(1), [1, 1, length]);
  const style_ttl = slice(STYLES_HEADER, voice, STYLE);
  const style_dp = slice(STYLES_HEADER + VOICES * STYLE[0] * STYLE[1] * 4, voice, RHYTHM);

  const { duration } = await sessions.duration.run({ text_ids, style_dp, text_mask });
  const seconds = duration.data[0] / speed;
  const { text_emb } = await sessions.text.run({ text_ids, style_ttl, text_mask });

  const frames = Math.max(1, Math.ceil((seconds * SAMPLE_RATE) / CHUNK));
  const latent_mask = floats(new Float32Array(frames).fill(1), [1, 1, frames]);
  let latent = gaussian(CHANNELS * frames);
  for (let step = 0; step < steps; step++) {
    const { denoised_latent } = await sessions.vector.run({
      noisy_latent: floats(latent, [1, CHANNELS, frames]), text_emb, style_ttl, text_mask, latent_mask,
      current_step: floats(Float32Array.of(step), [1]), total_step: floats(Float32Array.of(steps), [1]),
    });
    latent = denoised_latent.data;
  }
  const { wav_tts } = await sessions.vocoder.run({ latent: floats(latent, [1, CHANNELS, frames]) });
  return wav_tts.data.slice(0, Math.floor(seconds * SAMPLE_RATE));
}

// ONNX Runtime no admite dos usos a la vez: se atienden en orden
let queue: Promise<unknown> = Promise.resolve();
worker.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  queue = queue.then(async () => {
    if (data.type === 'start') {
      await start().catch((error) => reply({ type: 'failed', message: String(error?.message ?? error) }));
      return;
    }
    const samples = await synthesize(data.text, data.voice, data.speed).catch((error) => { console.error('No se pudo preparar la voz:', error); return null; });
    reply({ type: 'spoken', id: data.id, samples }, samples ? [samples.buffer as ArrayBuffer] : []);
  });
};
