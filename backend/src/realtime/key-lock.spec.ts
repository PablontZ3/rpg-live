import { KeyLock } from './key-lock';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('KeyLock', () => {
  it('no pierde cambios cuando varias acciones leen y escriben lo mismo a la vez', async () => {
    const lock = new KeyLock();
    let hp = 10;
    await Promise.all(
      Array.from({ length: 10 }, () =>
        lock.run(['a'], async () => {
          const read = hp;
          await wait(1);
          hp = read - 1;
        }),
      ),
    );
    expect(hp).toBe(0);
  });

  it('respeta el orden de llegada y sigue tras un fallo', async () => {
    const lock = new KeyLock();
    const order: number[] = [];
    const failing = lock.run(['a'], async () => {
      await wait(3);
      order.push(1);
      throw new Error('fallo');
    });
    const next = lock.run(['a'], async () => order.push(2));
    await expect(failing).rejects.toThrow('fallo');
    await next;
    expect(order).toEqual([1, 2]);
  });

  it('deja avanzar a la vez a quienes no comparten clave', async () => {
    const lock = new KeyLock();
    const order: string[] = [];
    await Promise.all([
      lock.run(['a'], async () => { await wait(10); order.push('a'); }),
      lock.run(['b'], async () => { order.push('b'); }),
    ]);
    expect(order).toEqual(['b', 'a']);
  });

  it('no se bloquea con claves cruzadas o repetidas', async () => {
    const lock = new KeyLock();
    const done: string[] = [];
    await Promise.all([
      lock.run(['a', 'b'], async () => { await wait(2); done.push('ab'); }),
      lock.run(['b', 'a'], async () => { done.push('ba'); }),
      lock.run(['a', 'a'], async () => { done.push('aa'); }),
    ]);
    expect(done).toEqual(['ab', 'ba', 'aa']);
  });
});
