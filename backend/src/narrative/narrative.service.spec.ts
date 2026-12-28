import { NarrativeService } from './narrative.service';

describe('NarrativeService', () => {
  const create = jest.fn(({ data }) => data);
  const gameEvent: any = { create, findUniqueOrThrow: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) };
  gameEvent.update = jest.fn(({ data }) => data);
  const members = [{ userId: 'ana', scene: null }, { userId: 'leo', scene: 'La cripta' }];
  const service = new NarrativeService({ gameEvent, campaignMember: { findMany: async () => members } } as any);
  const decision = (options: any[]) => ({ campaignId: 'c', type: 'DECISION' as const, text: 'Una puerta', options });

  it('guarda las opciones con su recompensa', async () => {
    const { options }: any = await service.raiseEvent(decision([{ label: ' Abrir ', itemId: 'torch', goldReward: 5, xpReward: 0 }, 'Huir']));
    expect(options).toEqual([{ label: 'Abrir', itemId: 'torch', goldReward: 5 }, { label: 'Huir' }]);
  });

  it('rechaza una decisión sin dos opciones distintas o sin texto', async () => {
    await expect(service.raiseEvent(decision([{ label: 'Abrir' }]))).rejects.toThrow('al menos dos');
    await expect(service.raiseEvent(decision([{ label: 'Abrir' }, { label: 'Abrir' }]))).rejects.toThrow('al menos dos');
    await expect(service.raiseEvent(decision([{ label: 'Abrir' }, { label: ' ' }]))).rejects.toThrow('en blanco');
    await expect(service.raiseEvent({ ...decision([]), type: 'NARRATION', text: '  ' })).rejects.toThrow('en blanco');
  });

  it('solo se resuelve con una de sus opciones; las antiguas sin opciones, con cualquier texto', async () => {
    gameEvent.findUniqueOrThrow.mockResolvedValue({ options: [{ label: 'Abrir' }, 'Huir'] });
    await expect(service.resolveEvent('e', 'Quemarla')).rejects.toThrow('no estaba');
    await expect(service.resolveEvent('e', 'Abrir')).resolves.toBeDefined();
    await expect(service.resolveEvent('e', 'Huir')).resolves.toBeDefined();
    gameEvent.findUniqueOrThrow.mockResolvedValue({ options: null });
    await expect(service.resolveEvent('e', 'Cerrada sin elegir')).resolves.toBeDefined();
  });

  it('con el grupo separado, solo llega a la escena elegida', async () => {
    const to = async (audience?: any) => ((await service.raiseEvent({ campaignId: 'c', type: 'NARRATION', text: 'Goteras', audience })) as any).recipientIds;
    expect([await to(), await to('main'), await to('apart')]).toEqual([[], ['ana'], ['leo']]);
  });

  it('cada jugador vota una opción y puede cambiarla hasta que se resuelve', async () => {
    const open = { campaignId: 'c', type: 'DECISION', options: [{ label: 'Abrir' }, 'Huir'], resolution: null, votes: { leo: 'Abrir' }, recipientIds: [] };
    gameEvent.findUniqueOrThrow.mockResolvedValue(open);
    await expect(service.vote('e', 'ana', 'Huir')).resolves.toEqual({ votes: { leo: 'Abrir', ana: 'Huir' } });
    await expect(service.vote('e', 'leo', 'Huir')).resolves.toEqual({ votes: { leo: 'Huir' } });
    await expect(service.vote('e', 'ana', 'Quemarla')).rejects.toThrow('no estaba');
    await expect(service.vote('e', 'otro', 'Huir')).rejects.toThrow('no es para ti');
    gameEvent.findUniqueOrThrow.mockResolvedValue({ ...open, recipientIds: ['leo'] });
    await expect(service.vote('e', 'ana', 'Huir')).rejects.toThrow('no es para ti');
    gameEvent.findUniqueOrThrow.mockResolvedValue({ ...open, resolution: 'Huir' });
    await expect(service.vote('e', 'ana', 'Huir')).rejects.toThrow('ya está resuelta');
  });

  it('el máster añade una opción sin perder los votos, o la retira; ya cerrada, ninguna de las dos', async () => {
    const open = { campaignId: 'c', type: 'DECISION', options: [{ label: 'Abrir' }, 'Huir'], resolution: null, cancelled: false, votes: { leo: 'Abrir' }, recipientIds: [] };
    gameEvent.findUniqueOrThrow.mockResolvedValue(open);
    await expect(service.addOption('e', ' Quemarla ')).resolves.toEqual({ options: [{ label: 'Abrir' }, 'Huir', { label: 'Quemarla' }] });
    await expect(service.addOption('e', 'Huir')).rejects.toThrow('ya está en la decisión');
    await expect(service.cancel('e')).resolves.toEqual({ cancelled: true });
    for (const closed of [{ cancelled: true }, { resolution: 'Huir' }, { type: 'NARRATION' }]) {
      gameEvent.findUniqueOrThrow.mockResolvedValue({ ...open, ...closed });
      await expect(service.addOption('e', 'Quemarla')).rejects.toThrow('ya está resuelta o cancelada');
      await expect(service.cancel('e')).rejects.toThrow('ya está resuelta o cancelada');
      await expect(service.vote('e', 'leo', 'Huir')).rejects.toThrow('ya está resuelta o cancelada');
    }
  });
});
