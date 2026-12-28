/** A qué ritmo se enseñan los turnos que llegan juntos. Cada uno elige el suyo y no frena a los demás */
export const PACES = [
  { id: 'calm', label: 'Tranquilo', factor: 1.6 },
  { id: 'normal', label: 'Normal', factor: 1 },
  { id: 'fast', label: 'Rápido', factor: 0.5 },
  { id: 'instant', label: 'Todo de golpe', factor: 0 },
] as const;
export type Pace = (typeof PACES)[number]['id'];

const PACE_KEY = 'rpg_combat_pace';
export const savedPace = (): Pace => PACES.find((p) => p.id === localStorage.getItem(PACE_KEY))?.id ?? 'normal';
export const savePace = (pace: Pace) => localStorage.setItem(PACE_KEY, pace);
const paceFactor = () => PACES.find((p) => p.id === savedPace())!.factor;

/** Lo que duran como mucho, a ritmo normal, los turnos que llegan juntos: con muchos enemigos cada uno va más deprisa */
const LONGEST_REPLAY_MS = 15_000;
const SHORTEST_HOLD_MS = 700;
export function fitHolds(holds: number[]): number[] {
  const total = holds.reduce((sum, ms) => sum + ms, 0);
  if (total <= LONGEST_REPLAY_MS) return holds;
  return holds.map((ms) => Math.max(Math.min(ms, SHORTEST_HOLD_MS), (ms * LONGEST_REPLAY_MS) / total));
}

/** Con más pasos que estos esperando se va más deprisa: si no, quien mira se quedaría rondas por detrás */
const LONG_QUEUE = 12;

/**
 * Pone en fila lo que hay que enseñar y deja cada cosa a la vista su tiempo.
 * Sin nada en marcha, lo que llega se enseña en el acto.
 */
export class Playback {
  private queue: { run: () => void; hold: number }[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  add(run: () => void, holdMs = 0) {
    this.queue.push({ run, hold: holdMs });
    if (!this.timer) this.next();
  }

  /** Enseña ya todo lo que queda */
  skip = () => {
    this.stop();
    for (const { run } of this.queue.splice(0)) run();
  };

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private next = () => {
    this.timer = null;
    while (this.queue.length > 0) {
      const { run, hold } = this.queue.shift()!;
      run();
      // Con la pestaña oculta no hay nadie mirando: que el aviso de turno llegue a tiempo
      const ms = document.hidden ? 0 : hold * paceFactor() * (this.queue.length > LONG_QUEUE ? 0.4 : 1);
      if (ms > 0) {
        this.timer = setTimeout(this.next, ms);
        return;
      }
    }
  };
}
