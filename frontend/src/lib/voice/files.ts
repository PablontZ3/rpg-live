/**
 * La voz descargable: Supertonic 3, de Supertone (licencia OpenRAIL-M), en la
 * versión comprimida que publica @3sln/donki-lle, y ONNX Runtime para usarla en el
 * navegador. Se baja de redes públicas de npm, nunca de nuestro servidor, que
 * tiene 5 GB de salida al mes. Cada archivo se comprueba con su huella: si no es
 * exactamente el que se probó, se rechaza.
 */

export const HOSTS = ['https://cdn.jsdelivr.net/npm/', 'https://unpkg.com/'];
export const CACHE = 'rpg-voice-1'; // cambia el número si cambian los archivos

export interface VoiceFile {
  name: string;
  size: number;
  sha256: string;
  /** Trozos en base64 dentro de un módulo; sin ellos, se baja `path` tal cual */
  parts?: string[];
  path?: string;
}

const parts = (pack: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `@3sln/donki-lle-voice-${pack}@0.1.1/c/${String(from + i).padStart(3, '0')}.js`);

export const FILES = [
  { name: 'runtime', size: 77_024, sha256: '51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd', path: 'onnxruntime-web@1.31.1/dist/ort.wasm.bundle.min.mjs' },
  { name: 'wasm', size: 14_848_852, sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d', path: 'onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm' },
  { name: 'duration', size: 3_700_147, sha256: 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db', parts: parts('multi', 0, 0) },
  { name: 'text', size: 36_416_150, sha256: 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff', parts: parts('multi', 1, 4) },
  { name: 'vector', size: 78_400_833, sha256: '20cd86fa5c6effedfda0e7cffe5b0569ca401c440a0c3a1d72bf39286c0db3fd', parts: [...parts('multi', 5, 7), ...parts('multi-2', 0, 5)] },
  { name: 'vocoder', size: 25_991_073, sha256: 'e923d60f53f95eb1ce235f1dc33ec56d9c057823c96fa6f8acf98f32b0da6152', parts: [...parts('multi-2', 6, 7), ...parts('multi-3', 0, 0)] },
  { name: 'letters', size: 262_144, sha256: '8402ca48e5189a8950138580b0fff64db6f072f24ac07cd54ba8b2fbb9883b30', parts: parts('multi-3', 2, 2) },
  { name: 'styles', size: 517_168, sha256: '67d5209b0ee8ce6c74105ffbe12fe6a7628aea3b4ba2fcb308a4a67938a93ce8', parts: parts('multi-3', 3, 3) },
] as const satisfies readonly VoiceFile[];

export type FileName = (typeof FILES)[number]['name'];

export const TOTAL_BYTES = FILES.reduce((sum, file) => sum + file.size, 0);

export const SAMPLE_RATE = 44_100;

/** Las que trae: 0 a 4, de mujer; 5 a 9, de hombre */
export const NEURAL_NAMES = ['Mujer 1', 'Mujer 2', 'Mujer 3', 'Mujer 4', 'Mujer 5', 'Hombre 1', 'Hombre 2', 'Hombre 3', 'Hombre 4', 'Hombre 5'];
