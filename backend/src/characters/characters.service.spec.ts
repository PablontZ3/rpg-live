import { readFileSync } from 'fs';
import { join } from 'path';
import { CharactersService } from './characters.service';

const skills = [
  { id: 'fireball', name: 'Bola de Fuego', upgradeable: true, maxRank: 10 },
  { id: 'invoke_xuen', name: 'Invocar a Xuen', upgradeable: false, maxRank: 1 },
];
const content = {
  findById: (type: string, id: string) =>
    type === 'classes' ? { id, skillTiers: { '5': skills.map((s) => s.id) } } : skills.find((s) => s.id === id),
};

const choices = async (learnedSkills: { skillId: string; rank: number }[]) => {
  const service = new CharactersService({} as any, content as any, {} as any, {} as any);
  jest.spyOn(service, 'findById').mockResolvedValue({ classId: 'x', level: 5, skillPoints: 1, learnedSkills } as any);
  const { tiers } = await service.getAvailableSkillChoices('c');
  return Object.fromEntries(tiers[0].options.map((o) => [o.id, o.canUpgrade]));
};

describe('getAvailableSkillChoices', () => {
  it('deja aprender una habilidad única', async () => {
    expect(await choices([])).toEqual({ fireball: true, invoke_xuen: true });
  });

  it('una vez aprendida, la única ya no se puede mejorar', async () => {
    const learned = skills.map((s) => ({ skillId: s.id, rank: 1 }));
    expect(await choices(learned)).toEqual({ fireball: true, invoke_xuen: false });
  });
});

describe('equippedEffects', () => {
  const plate = { id: 'i', itemId: null, equippedSlot: 'armor', definition: { name: 'Placas', equipable: { slot: 'armor', armorBonus: 16, heavy: true } } };
  const wearing = (klass: object, inventory: object[]) => {
    const service = new CharactersService({} as any, { findById: () => klass } as any, {} as any, {} as any);
    return service.equippedEffects({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10, classId: 'x', inventory } as any);
  };

  it('lo pesado frena a quien no sabe llevarlo, y solo puesto', () => {
    expect(wearing({}, [plate])).toMatchObject({ isBurdened: true, movement: 4, armorBonus: 16 });
    expect(wearing({}, [plate, { ...plate, equippedSlot: 'helmet' }])).toMatchObject({ movement: 4 });
    expect(wearing({}, [{ ...plate, equippedSlot: null }])).toMatchObject({ isBurdened: false, movement: 5 });
  });

  it('a una clase de armadura pesada no le quita nada', () => {
    expect(wearing({ heavyArmor: true, movementBonus: 1 }, [plate])).toMatchObject({ isBurdened: false, movement: 6 });
  });
});

describe('contenido', () => {
  const load = (file: string): any[] => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
  it('ninguna clase empieza con algo pesado que no sepa llevar', () => {
    const heavy = new Set(load('items.json').filter((i) => i.equipable?.heavy).map((i) => i.id));
    expect(heavy.size).toBeGreaterThan(0);
    for (const { id, heavyArmor, startingItems } of load('classes.json')) if (!heavyArmor) expect([id, startingItems.filter((i: any) => heavy.has(i.itemId))]).toEqual([id, []]);
  });
});

describe('update', () => {
  it('quien ya tiene trasfondo no lo cambia ni lo borra, que sería cambiar de ventajas', async () => {
    const prisma = { character: { findUniqueOrThrow: async () => ({ id: 'c', level: 1, backgroundId: 'soldier', traitIds: [] }) } };
    const service = new CharactersService(prisma as any, content as any, {} as any, { assertCharacterOwner: async () => undefined } as any);
    await expect(service.update('c', 'ana', { backgroundId: 'sailor' })).rejects.toThrow('El trasfondo no se puede cambiar.');
    await expect(service.update('c', 'ana', { backgroundId: null } as any)).rejects.toThrow('El trasfondo no se puede cambiar.');
  });
});

describe('chooseSkill', () => {
  function build(character: object) {
    const prisma = { character: { update: jest.fn() }, characterSkill: { upsert: jest.fn() }, pointSpend: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() }, $transaction: jest.fn().mockResolvedValue([{}, {}]) };
    const service = new CharactersService(prisma as any, content as any, {} as any, {} as any);
    jest.spyOn(service, 'findById').mockResolvedValue({ classId: 'x', level: 5, skillPoints: 3, learnedSkills: [{ skillId: 'fireball', rank: 2 }], ...character } as any);
    return { service, prisma };
  }

  it('un segundo toque, pedido sobre el rango anterior, no gasta otro punto', async () => {
    const { service, prisma } = build({});
    await expect(service.chooseSkill('c', 5, 'fireball', 1)).rejects.toThrow('No has gastado otro punto');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    await service.chooseSkill('c', 5, 'fireball', 2);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('quien baja de nivel no puede mejorar lo que aprendió más arriba', async () => {
    const { service } = build({ level: 4 });
    await expect(service.chooseSkill('c', 5, 'fireball', 2)).rejects.toThrow('Necesitas nivel 5');
  });
});
