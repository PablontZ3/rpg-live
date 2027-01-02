/** Lo que puede tardar el segundo toque de un doble clic */
const DOUBLE_CLICK_MS = 400;

/**
 * Deja repetir una acción cuando acaba, pero nunca antes de lo que dura un
 * doble clic: si el servidor contesta enseguida, el segundo toque la haría otra vez.
 */
export function afterDoubleClick(startedAt: number, release: () => void) {
  const left = DOUBLE_CLICK_MS - (Date.now() - startedAt);
  if (left > 0) setTimeout(release, left);
  else release();
}
