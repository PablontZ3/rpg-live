import { restoreDuelists } from './duel.util';

describe('devolver la vida al acabar un duelo', () => {
  const participants = [{ characterId: 'ana', startHp: 40, startMp: 12 }];
  const run = async (pvp: unknown) => {
    const update = jest.fn();
    const ids = await restoreDuelists({ combat: { findMany: async () => [{ pvp, participants }] }, character: { update } } as any, {});
    return { ids, update };
  };

  it('si no es a muerte, cada uno vuelve a como entró', async () => {
    const { ids, update } = await run({ lethal: false });
    expect(ids).toEqual(['ana']);
    expect(update).toHaveBeenCalledWith({ where: { id: 'ana' }, data: { currentHp: 40, isAlive: true, currentMp: 12 } });
  });

  it('a muerte, o en un combate normal, nadie recupera nada', async () => {
    for (const pvp of [{ lethal: true }, null]) {
      const { ids, update } = await run(pvp);
      expect(ids).toEqual([]);
      expect(update).not.toHaveBeenCalled();
    }
  });
});
