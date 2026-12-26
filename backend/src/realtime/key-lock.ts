/**
 * Cola por clave: las acciones que comparten alguna clave se ejecutan de una en
 * una, en orden de llegada; las demás, a la vez. Vale porque el servidor es un
 * único proceso (las salas de Socket.IO también viven en su memoria).
 *
 * No es reentrante: dentro de `run` no se puede volver a pedir una clave ya
 * tomada, porque se esperaría a sí misma.
 */
export class KeyLock {
  private readonly tails = new Map<string, Promise<void>>();

  async run<T>(keys: string[], action: () => Promise<T>): Promise<T> {
    // Se apunta a todas las colas a la vez, sin esperas entre medias: así dos
    // acciones con varias claves en común nunca se bloquean entre sí
    const unique = [...new Set(keys)];
    const previous = unique.map((key) => this.tails.get(key));
    let release!: () => void;
    const tail = new Promise<void>((resolve) => (release = resolve));
    for (const key of unique) this.tails.set(key, tail);

    try {
      await Promise.all(previous);
      return await action();
    } finally {
      release();
      for (const key of unique) if (this.tails.get(key) === tail) this.tails.delete(key);
    }
  }
}
