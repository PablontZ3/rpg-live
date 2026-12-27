/** Avisa a la página de que el servidor ya no acepta esta sesión (caduca a los 7 días) */
const EXPIRED_EVENT = 'rpg-session-expired';

export function reportExpiredSession(token: string) {
  window.dispatchEvent(new CustomEvent(EXPIRED_EVENT, { detail: token }));
}

export function onExpiredSession(listener: (token: string) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<string>).detail);
  window.addEventListener(EXPIRED_EVENT, handler);
  return () => window.removeEventListener(EXPIRED_EVENT, handler);
}
