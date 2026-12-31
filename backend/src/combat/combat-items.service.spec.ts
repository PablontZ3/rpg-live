import { CombatItemsService } from './combat-items.service';

const potion = { id: 'p', itemId: 'potion', quantity: 1 };
const lumbre = { id: 'lumbre', name: 'Lumbre', currentHp: 20, inventory: [potion] };

/** Lumbre, en su turno, con un compañero (o un NPC) y un enemigo en el mapa. Todos tienen 50 de vida máxima */
function setup(ally: object) {
  const at = (p: object) => ({ posX: 0, posY: 0, team: null, maxHp: 50, usedSecondaryAction: false, characterId: null, enemyId: null, npcId: null, ...p });
  const participants = [
    at({ id: 'p1', characterId: 'lumbre', character: lumbre }),
    at({ id: 'p2', posX: 1, ...ally }),
    at({ id: 'p3', posX: 0, posY: 1, enemyId: 'ogro', enemy: { currentHp: 10, isAlly: false } }),
  ];
  const zarza = (participants[1] as any).character;
  const prisma = {
    combat: { findFirst: async () => ({ id: 'c' }) },
    combatParticipant: { updateMany: jest.fn(async () => ({ count: 1 })) },
    inventoryItem: { deleteMany: jest.fn(async () => ({ count: 1 })) },
    npcInstance: { update: jest.fn(async () => ({ campaignId: 'k' })) },
  };
  const characters = {
    findById: async (id: string) => (id === 'lumbre' ? lumbre : zarza),
    getMaxHp: async () => 50,
    setVitals: jest.fn(),
  };
  const content = {
    findAll: () => [],
    findById: () => ({ id: 'potion', name: 'Poción', usable: { effect: 'heal', value: 30, target: 'ally' } }),
  };
  const lifecycle = { getCombatState: async () => ({ id: 'c', campaignId: 'k', turnIndex: 0, participants }), checkAndFinishCombat: async () => null };
  const service = new CombatItemsService(prisma as any, content as any, characters as any, {} as any, lifecycle as any, { emitAsync: jest.fn() } as any, {} as any);
  return { service, prisma, characters };
}

const zarza = (currentHp: number) => ({ characterId: 'zarza', character: { id: 'zarza', name: 'Zarza', currentHp } });
const berta = { npcId: 'berta', npc: { id: 'berta', name: 'Berta', currentHp: 40 } };

describe('dar una poción a un compañero en combate', () => {
  it('cura al compañero de al lado, sin pasar de su máximo, y gasta la acción y la poción', async () => {
    const { service, prisma, characters } = setup(zarza(35));
    expect((await service.useItem('lumbre', 'p', 'zarza')).message).toBe('Lumbre usa Poción: Zarza recupera 15 de vida.');
    expect(characters.setVitals).toHaveBeenCalledWith('zarza', { currentHp: 50 });
    expect(prisma.combatParticipant.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.inventoryItem.deleteMany).toHaveBeenCalledTimes(1);
  });

  it('cura a un NPC', async () => {
    const { service, prisma } = setup(berta);
    await service.useItem('lumbre', 'p', 'berta');
    expect(prisma.npcInstance.update).toHaveBeenCalledWith({ where: { id: 'berta' }, data: { currentHp: 50 } });
  });

  it('sin elegir a nadie, es para uno mismo', async () => {
    const { service, characters } = setup(zarza(35));
    await service.useItem('lumbre', 'p');
    expect(characters.setVitals).toHaveBeenCalledWith('lumbre', { currentHp: 50 });
  });

  it.each([
    ['está lejos', { ...zarza(35), posX: 5 }, 'zarza', /Ponte al lado de Zarza/],
    ['ha caído', zarza(0), 'zarza', /Zarza ha caído/],
    ['no está herido', zarza(50), 'zarza', /Zarza ya tiene la vida al máximo/],
    ['es un enemigo', zarza(35), 'ogro', /Elige a un compañero/],
  ])('se rechaza sin gastar nada si %s', async (_, ally, target, reason) => {
    const { service, prisma } = setup(ally);
    await expect(service.useItem('lumbre', 'p', target)).rejects.toThrow(reason);
    expect(prisma.combatParticipant.updateMany).not.toHaveBeenCalled();
    expect(prisma.inventoryItem.deleteMany).not.toHaveBeenCalled();
  });
});
