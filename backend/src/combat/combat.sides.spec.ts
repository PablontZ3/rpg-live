import { canStrike, combatOutcome, isFoe, isPartySide } from './combat.sides';

const character = (currentHp: number) => ({ character: { currentHp } });
const enemy = (currentHp: number) => ({ enemy: { currentHp } });
const npc = (currentHp: number) => ({ npc: { currentHp } });

describe('combat.sides', () => {
  it('los personajes y los NPC son del grupo; los enemigos no', () => {
    expect(isPartySide(character(10))).toBe(true);
    expect(isPartySide(npc(10))).toBe(true);
    expect(isPartySide(enemy(10))).toBe(false);
  });

  describe('a quién se puede atacar', () => {
    const fighter = (participantId: string, isParty: boolean, turnsAgainstAllies = false) => ({ participantId, isParty, traits: { turnsAgainstAllies } });
    const hero = fighter('hero', true);
    const ally = fighter('ally', true);
    const goblin = fighter('goblin', false);

    it('a un enemigo y a un aliado, pero no a uno mismo', () => {
      expect(canStrike(hero, goblin)).toBe(true);
      expect(canStrike(hero, ally)).toBe(true);
      expect(canStrike(hero, hero)).toBe(false);
    });

    it('un aliado no pasa a ser enemigo: las áreas no lo alcanzan', () => {
      expect(isFoe(hero, ally)).toBe(false);
      expect(isFoe(hero, goblin)).toBe(true);
    });

    it('un encantado solo ataca a los suyos', () => {
      const charmed = fighter('charmed', false, true);
      expect(canStrike(charmed, goblin)).toBe(true);
      expect(canStrike(charmed, hero)).toBe(false);
    });
  });

  it('un NPC en pie no impide la victoria', () => {
    expect(combatOutcome([character(5), npc(8), enemy(0)])).toBe('victory');
  });

  it('un NPC caído no da la victoria ni la derrota', () => {
    expect(combatOutcome([character(5), npc(0), enemy(3)])).toBeNull();
  });

  it('si caen todos los personajes es derrota, aunque quede un NPC', () => {
    expect(combatOutcome([character(0), npc(8), enemy(3)])).toBe('defeat');
  });
});
