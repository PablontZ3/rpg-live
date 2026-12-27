'use client';

import { useEffect, useRef, useState } from 'react';
import { useHelp } from './useHelp';

const MUTED_KEY = 'rpg_turn_sound_muted';
/** Dos notas cortas que suben: [frecuencia en Hz, segundo en que empieza] */
const NOTES: [number, number][] = [[660, 0], [880, 0.18]];
const NOTE_SECONDS = 0.25;

function playChime(audio: AudioContext) {
  for (const [frequency, start] of NOTES) {
    const at = audio.currentTime + start;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.2, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + NOTE_SECONDS);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + NOTE_SECONDS);
  }
}

/**
 * Avisa de que te toca aunque estés mirando otra cosa: suena, vibra (en los
 * móviles que lo permiten) y cambia el título de la pestaña mientras dura el
 * turno. Los navegadores no dejan sonar nada hasta que se toca la página una vez.
 */
export function useTurnAlert(myTurn: boolean) {
  const audio = useRef<AudioContext | null>(null);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setMuted(localStorage.getItem(MUTED_KEY) === '1');
    const unlock = () => {
      audio.current ??= new AudioContext();
      if (audio.current.state === 'suspended') void audio.current.resume();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      void audio.current?.close();
      audio.current = null;
    };
  }, []);

  useEffect(() => {
    if (!myTurn) return;
    useHelp.setState({ myTurn: true }); // la guía y los tutoriales tapan la pantalla: lo dicen ellos
    if (localStorage.getItem(MUTED_KEY) !== '1') {
      if (audio.current?.state === 'running') playChime(audio.current);
      navigator.vibrate?.([200, 100, 200]);
    }
    const title = document.title;
    document.title = '⚔ ¡Tu turno!';
    return () => {
      document.title = title;
      useHelp.setState({ myTurn: false });
    };
  }, [myTurn]);

  function toggleMuted() {
    localStorage.setItem(MUTED_KEY, muted ? '0' : '1');
    setMuted(!muted);
  }

  return { muted, toggleMuted };
}
