import { NarrativeService } from './narrative.service';

describe('NarrativeService', () => {
  const create = jest.fn(({ data }) => data);
  const gameEvent: any = { create, findUniqueOrThrow: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) };
  const service = new NarrativeService({ gameEvent } as any);
  const decision = (options: any[]) => ({ campaignId: 'c', type: 'DECISION' as const, text: 'Una puerta', options });

  it('guarda las opciones con su recompensa', () => {
    const { options }: any = service.raiseEvent(decision([{ label: ' Abrir ', itemId: 'torch', goldReward: 5, xpReward: 0 }, 'Huir']));
    expect(options).toEqual([{ label: 'Abrir', itemId: 'torch', goldReward: 5 }, { label: 'Huir' }]);
  });

  it('rechaza una decisión sin dos opciones distintas o sin texto', () => {
    expect(() => service.raiseEvent(decision([{ label: 'Abrir' }]))).toThrow('al menos dos');
    expect(() => service.raiseEvent(decision([{ label: 'Abrir' }, { label: 'Abrir' }]))).toThrow('al menos dos');
    expect(() => service.raiseEvent(decision([{ label: 'Abrir' }, { label: ' ' }]))).toThrow('en blanco');
    expect(() => service.raiseEvent({ ...decision([]), type: 'NARRATION', text: '  ' })).toThrow('en blanco');
  });

  it('solo se resuelve con una de sus opciones; las antiguas sin opciones, con cualquier texto', async () => {
    gameEvent.findUniqueOrThrow.mockResolvedValue({ options: [{ label: 'Abrir' }, 'Huir'] });
    await expect(service.resolveEvent('e', 'Quemarla')).rejects.toThrow('no estaba');
    await expect(service.resolveEvent('e', 'Abrir')).resolves.toBeDefined();
    await expect(service.resolveEvent('e', 'Huir')).resolves.toBeDefined();
    gameEvent.findUniqueOrThrow.mockResolvedValue({ options: null });
    await expect(service.resolveEvent('e', 'Cerrada sin elegir')).resolves.toBeDefined();
  });
});
