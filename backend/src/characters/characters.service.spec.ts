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
