import type { Audience } from './scenes';

/** Para quién escribe. Sin nada, para todos */
export interface TypingTo {
  audience?: Audience;
  recipientId?: string;
}

/** Mientras se escribe, se repite cada tanto: el aviso caduca solo en cada pantalla */
const RENEW_MS = 3000;
/** Sin tocar una tecla en este rato, ya no está escribiendo */
const IDLE_MS = 5000;
/** Más que lo que puede tardar en renovarse, con margen para una red lenta */
export const TYPING_EXPIRES_MS = 10_000;

/** Convierte cada tecla del máster en los pocos avisos que hacen falta */
export class TypingSignal {
  private sentTo: string | null = null;
  private sentAt = 0;
  private idle?: ReturnType<typeof setTimeout>;

  constructor(private readonly emit: (payload: { writing: boolean } & TypingTo) => void) {}

  type(to: TypingTo = {}) {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), IDLE_MS);
    const key = `${to.audience ?? 'all'} ${to.recipientId ?? ''}`;
    if (key === this.sentTo && Date.now() - this.sentAt < RENEW_MS) return;
    this.sentTo = key;
    this.sentAt = Date.now();
    this.emit({ writing: true, ...to });
  }

  stop() {
    clearTimeout(this.idle);
    if (this.sentTo === null) return;
    this.sentTo = null;
    this.emit({ writing: false });
  }
}
