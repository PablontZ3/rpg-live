'use client';

import { useCallback, useEffect, useState } from 'react';
import { canInstall, isInstalled, useVoice } from '@/hooks/useVoice';
import { deviceVoices, narratorVoice } from '@/lib/voice/device';
import { NEURAL_NAMES } from '@/lib/voice/files';

const STYLE = 'text-xs text-parchment-700 hover:text-gold-500 hover:border-gold-500 transition-colors px-3 py-1 border border-stone-700 rounded-sm whitespace-nowrap';
const SELECT = 'w-full bg-stone-800 border border-stone-600 rounded-sm px-2 py-2 text-sm';
/** Lo que baja de verdad, comprimido; guardado ocupa unos 160 */
const MEGABYTES = 140;
const SAMPLE = 'La puerta cede con un crujido, y un aire helado os apaga la antorcha.';

/** Que se lea en voz alta lo que cuenta el máster: encenderlo y elegir cómo suena, cada uno en su dispositivo */
export function VoiceButton() {
  const { on, showSettings } = useVoice();
  return (
    <>
      <button type="button" data-tour="voice" onClick={() => showSettings(true)} title="Escuchar lo que cuenta el máster" className={STYLE}>
        {on ? '🔊 Voz activada' : '🔈 Voz'}
      </button>
      <VoiceControls className={STYLE} />
      <VoiceSettings />
    </>
  );
}

/** Mientras se lee: parar un momento, pasar al mensaje siguiente o callar del todo */
export function VoiceControls({ className }: { className: string }) {
  const { speaking, paused, pause, resume, skip, hush } = useVoice();
  if (!speaking && !paused) return null;
  return (
    <>
      {paused
        ? <button type="button" onClick={resume} className={className}>▶ Seguir</button>
        : <button type="button" onClick={pause} className={className}>⏸ Pausar</button>}
      {!paused && <button type="button" onClick={skip} className={className}>⏭ Saltar</button>}
      <button type="button" onClick={hush} className={className}>⏹ Callar</button>
    </>
  );
}

function VoiceSettings() {
  const { settingsOpen, showSettings } = useVoice();
  const close = useCallback(() => showSettings(false), [showSettings]);
  return settingsOpen ? <VoiceDialog onClose={close} /> : null;
}

/** Las voces del dispositivo llegan un momento después de pedirlas */
function useDeviceVoices() {
  const [voices, setVoices] = useState(deviceVoices);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const update = () => setVoices(deviceVoices());
    update();
    speechSynthesis.addEventListener?.('voiceschanged', update);
    return () => speechSynthesis.removeEventListener?.('voiceschanged', update);
  }, []);
  return voices;
}

function VoiceDialog({ onClose }: { onClose: () => void }) {
  const voice = useVoice();
  const voices = useDeviceVoices();
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    isInstalled().then(setInstalled).catch(() => {});
  }, [voice.download]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const neural = voice.engine === 'neural';
  const busy = voice.download === 'downloading' || voice.download === 'loading';

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="voice-title" className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 whitespace-normal">
      <div className="panel w-full max-w-md max-h-full overflow-y-auto p-5 space-y-4 text-sm text-parchment-300">
        <div className="space-y-1">
          <h3 id="voice-title" className="text-lg text-gold-500">Voz del máster</h3>
          <p>Lee en voz alta lo que cuenta el máster y lo que dicen sus personajes, cada uno con su voz. Lo privado no se lee. Solo suena en este dispositivo.</p>
        </div>

        <button autoFocus type="button" onClick={voice.toggle} aria-pressed={voice.on} className={`w-full ${voice.on ? 'btn-secondary' : 'btn-primary'}`}>
          {voice.on ? 'Apagar la voz' : 'Encender la voz'}
        </button>

        {voice.problem && <p role="alert" className="text-ember-400">{voice.problem}</p>}

        <fieldset className="space-y-3">
          <legend className="text-parchment-500 mb-2">Cuál se usa</legend>
          <label className="flex gap-2 items-start">
            <input type="radio" name="voice-engine" checked={!neural} onChange={() => voice.change({ engine: 'device' })} className="mt-1" />
            <span>La de este dispositivo <span className="block text-xs text-parchment-700">Empieza al momento y no descarga nada. En ordenador, las de Microsoft Edge suenan más naturales que las de Chrome.</span></span>
          </label>
          {!neural && voices.length > 0 && (
            <select aria-label="Voz del narrador" value={narratorVoice(voices, voice.deviceVoice)?.voiceURI} onChange={(e) => voice.change({ deviceVoice: e.target.value })} className={SELECT}>
              {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
            </select>
          )}
          {!neural && voices.length === 0 && <p className="text-xs text-ember-400">Este navegador no dice tener ninguna voz en español. Prueba cómo suena o usa la descargable.</p>}

          {canInstall() ? (
            <label className="flex gap-2 items-start">
              <input type="radio" name="voice-engine" checked={neural} disabled={!installed && !neural} onChange={() => { voice.change({ engine: 'neural' }); voice.install(); }} className="mt-1" />
              <span>La descargable, menos robótica <span className="block text-xs text-parchment-700">Son unos {MEGABYTES} MB, una sola vez: mejor con wifi. Funciona dentro del navegador y necesita un dispositivo con algo de potencia; en muchos móviles irá mejor la suya.</span></span>
            </label>
          ) : <p className="text-xs text-parchment-700">La voz descargable solo funciona en la web publicada, con https.</p>}
          {canInstall() && !installed && !busy && (
            <div className="border border-gold-600 rounded-sm p-3 space-y-2">
              <p className="text-gold-500">¿Quieres una mejora en la voz?</p>
              <button type="button" onClick={voice.install} className="btn-secondary w-full">Descargar la voz ({MEGABYTES} MB)</button>
              <p className="text-xs text-parchment-700">No tienes que instalar nada: se queda en este navegador, y luego la puedes borrar.</p>
            </div>
          )}
          {busy && (
            <div role="status" className="space-y-1">
              <p>{voice.download === 'loading' ? 'Preparando la voz…' : `${installed ? 'Abriendo' : 'Descargando'} la voz… ${Math.floor(voice.progress * 100)} %`}</p>
              <div className="h-2 bg-stone-800 rounded-sm overflow-hidden"><div className="h-full bg-gold-500" style={{ width: `${voice.progress * 100}%` }} /></div>
              <p className="text-xs text-parchment-700">Mientras tanto se usa la del dispositivo. Puedes cerrar esto y seguir jugando.</p>
            </div>
          )}
          {neural && voice.download === 'ready' && voice.slow && <p className="text-xs text-gold-500">Este dispositivo la prepara despacio: habrá pausas entre las frases.</p>}
          {neural && (
            <select aria-label="Voz del narrador" value={voice.neuralVoice} onChange={(e) => voice.change({ neuralVoice: Number(e.target.value) })} className={SELECT}>
              {NEURAL_NAMES.map((name, i) => <option key={name} value={i}>{name}</option>)}
            </select>
          )}
          {installed && !busy && <button type="button" onClick={() => voice.uninstall()} className="text-xs text-parchment-700 hover:text-ember-400 underline">Borrar la voz descargada</button>}
        </fieldset>

        <Slider label="Velocidad" min={0.7} max={1.5} value={voice.rate} onChange={(rate) => voice.change({ rate })} />
        <Slider label="Volumen" min={0.1} max={1} value={voice.volume} onChange={(volume) => voice.change({ volume })} />

        <div className="flex gap-2">
          <button type="button" onClick={() => voice.sample({ text: SAMPLE })} className="flex-1 btn-secondary">Probar</button>
          <button type="button" onClick={onClose} className="flex-1 btn-primary">Listo</button>
        </div>
        <p className="text-xs text-parchment-700">La voz descargable es <a href="https://huggingface.co/Supertone/supertonic-3" target="_blank" rel="noreferrer" className="underline">Supertonic 3</a>, de Supertone (licencia OpenRAIL-M).</p>
      </div>
    </div>
  );
}

function Slider({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (value: number) => void }) {
  return (
    <label className="flex items-center gap-3">
      <span className="w-20 text-parchment-500">{label}</span>
      <input type="range" min={min} max={max} step={0.1} value={value} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 accent-gold-500" />
      <span className="w-10 text-right font-mono text-xs">{Math.round(value * 100)}%</span>
    </label>
  );
}
