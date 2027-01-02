import {
  abilityModifier,
  endure,
  enemyWeaponDamage,
  maxHp,
  maxResource,
  movementFor,
  physicalDefense,
  magicalDefense,
  critChance,
  CRIT_DAMAGE_MULTIPLIER,
  computeDamage,
  rollDie,
  rollInitiative,
  cumulativeXpForLevel,
  levelForXp,
  xpProgress,
  rollAttack,
  rollWeaponDamage,
  weaponAttackStat,
  CoreStats,
  isStaleTurn,
  turnAfterLeaving,
} from './combat.formulas';

describe('Combat Formulas', () => {
  describe('abilityModifier', () => {
    it('should return 0 for scores 10-11', () => {
      expect(abilityModifier(10)).toBe(0);
      expect(abilityModifier(11)).toBe(0);
    });

    it('should return positive modifiers for high scores', () => {
      expect(abilityModifier(12)).toBe(1);
      expect(abilityModifier(14)).toBe(2);
      expect(abilityModifier(18)).toBe(4);
      expect(abilityModifier(20)).toBe(5);
    });

    it('por encima de 20, hacen falta 4 puntos para cada +1', () => {
      expect([22, 23, 24, 28, 40].map(abilityModifier)).toEqual([5, 5, 6, 7, 10]);
    });

    it('should return negative modifiers for low scores', () => {
      expect(abilityModifier(8)).toBe(-1);
      expect(abilityModifier(6)).toBe(-2);
      expect(abilityModifier(3)).toBe(-4); // floor((3-10)/2) = floor(-3.5) = -4
    });
  });

  it('un enemigo reparte su golpe máximo en dos dados', () => {
    expect([1, 3, 4, 14].map(enemyWeaponDamage)).toEqual(['1d1', '1d3', '2d2', '2d7']);
  });

  describe('maxHp', () => {
    it('should calculate HP correctly at level 1', () => {
      // Guerrero: baseHp=12, hpPerLevel=6, conModifier=2
      expect(maxHp(12, 6, 1, 2)).toBe(14); // 12 + 2
    });

    it('should scale HP correctly with levels', () => {
      // Guerrero nivel 5: 12 + 2 (inicial) + 4*(6+2) (4 niveles extra)
      expect(maxHp(12, 6, 5, 2)).toBe(46); // 12 + 2 + 32
    });

    it('should work with negative CON modifier', () => {
      // Mago débil: baseHp=7, hpPerLevel=4, conModifier=-1
      expect(maxHp(7, 4, 1, -1)).toBe(6); // 7 - 1
      expect(maxHp(7, 4, 3, -1)).toBe(12); // 7 - 1 + 2*(4-1) = 6 + 6
    });
  });

  describe('maxResource', () => {
    it('should calculate resource correctly', () => {
      expect(maxResource(50, 8, 1, 4)).toBe(54); // Mago nivel 1: 50 + 4 (INT)
      expect(maxResource(50, 8, 5, 4)).toBe(86); // Nivel 5: 50 + 4 + 4*8, con el modificador una sola vez
    });
  });

  describe('physicalDefense', () => {
    it('should calculate armor class correctly', () => {
      const stats: CoreStats = { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
      // AC = 10 + DEX_mod(14)=+2 + armor
      expect(physicalDefense(stats, 3)).toBe(15); // 10 + 2 + 3
    });

    it('a partir de 5 puntos solo cuenta uno de cada 4', () => {
      const stats: CoreStats = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
      expect([5, 8, 9, 16, 35].map((armor) => physicalDefense(stats, armor))).toEqual([15, 15, 16, 17, 22]);
    });

    it('lo que suma un estado cuenta entero aunque ya haya mucha armadura', () => {
      const stats: CoreStats = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
      expect(physicalDefense(stats, 16, 4)).toBe(21);
      expect(physicalDefense(stats, 0, -2)).toBe(8);
    });
  });

  describe('magicalDefense', () => {
    it('should calculate magical defense correctly', () => {
      const stats: CoreStats = { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10, spd: 10 };
      // Magical AC = 10 + WIS_mod(16)=+3 + equipment
      expect(magicalDefense(stats, 2)).toBe(15); // 10 + 3 + 2
    });
  });

  describe('critChance', () => {
    it('should calculate crit chance correctly', () => {
      const stats: CoreStats = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
      expect(critChance(stats)).toBe(10); // 5% base + 10 * 0.5% = 10%

      const highDex: CoreStats = { str: 10, dex: 20, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
      expect(critChance(highDex)).toBe(15); // 5% + 20 * 0.5% = 15%
    });
  });

  describe('computeDamage', () => {
    it('should calculate normal damage correctly', () => {
      const damage = computeDamage({
        damageRoll: 10,
        mainStat: 4,
        skillMultiplier: 1.5,
        isCritical: false,
      });
      expect(damage).toBe(21); // (10 + 4) * 1.5 = 21
    });

    it('should apply critical multiplier', () => {
      const damage = computeDamage({
        damageRoll: 10,
        mainStat: 4,
        skillMultiplier: 1.5,
        isCritical: true,
      });
      expect(damage).toBe(32); // (10 + 4) * 1.5 * 1.5 = 31.5 → 32
    });

    it('should return at least 1 damage', () => {
      const damage = computeDamage({
        damageRoll: 0,
        mainStat: 0,
        skillMultiplier: 0.1,
        isCritical: false,
      });
      expect(damage).toBe(1);
    });
  });

  describe('rollDie', () => {
    it('should roll within range using fixed RNG', () => {
      const fixedRng = () => 0.5; // Siempre devuelve 0.5
      const result = rollDie(20, fixedRng);
      expect(result).toBe(11); // Math.floor(0.5 * 20) + 1 = 11
    });

    it('should respect min and max values', () => {
      const minRng = () => 0;
      const maxRng = () => 0.999;
      expect(rollDie(20, minRng)).toBe(1);
      expect(rollDie(20, maxRng)).toBe(20);
    });
  });

  describe('rollInitiative', () => {
    it('should add speed to d20 roll', () => {
      const fixedRng = () => 0.5;
      const speed = 15;
      const initiative = rollInitiative(speed, fixedRng);
      expect(initiative).toBe(26); // 15 + 11
    });
  });

  describe('movementFor', () => {
    it('es la mitad de la Velocidad, hacia arriba', () => {
      expect([10, 11, 18, 1].map((speed) => movementFor(speed))).toEqual([5, 6, 9, 1]);
    });
    it('suma lo de la clase y resta lo pesado, sin dejar a nadie clavado', () => {
      expect(movementFor(10, 1)).toBe(6);
      expect(movementFor(2, -1)).toBe(1);
      expect(movementFor(0, 1)).toBe(0);
    });
  });

  describe('cumulativeXpForLevel', () => {
    it('should return 0 for level 1', () => {
      expect(cumulativeXpForLevel(1)).toBe(0);
    });

    it('should calculate XP thresholds correctly', () => {
      expect(cumulativeXpForLevel(2)).toBe(100); // 100 * 1^2
      expect(cumulativeXpForLevel(3)).toBe(400); // 100 * 2^2
      expect(cumulativeXpForLevel(4)).toBe(900); // 100 * 3^2
      expect(cumulativeXpForLevel(5)).toBe(1600); // 100 * 4^2
    });
  });

  describe('levelForXp', () => {
    it('should return correct level for XP amounts', () => {
      expect(levelForXp(0)).toBe(1);
      expect(levelForXp(99)).toBe(1);
      expect(levelForXp(100)).toBe(2);
      expect(levelForXp(399)).toBe(2);
      expect(levelForXp(400)).toBe(3);
      expect(levelForXp(1600)).toBe(5);
    });
  });

  describe('rollAttack', () => {
    it('should calculate attack total correctly', () => {
      const fixedRng = () => 0.5; // d20 = 11
      const result = rollAttack(3, 2, 15, fixedRng);
      expect(result.roll).toBe(11);
      expect(result.attackerModifier).toBe(3);
      expect(result.classBonus).toBe(2);
      expect(result.total).toBe(16); // 11 + 3 + 2
      expect(result.targetArmor).toBe(15);
      expect(result.hit).toBe(true); // 16 >= 15
    });

    it('should detect natural 20', () => {
      const maxRng = () => 0.999;
      const result = rollAttack(0, 0, 25, maxRng);
      expect(result.roll).toBe(20);
      expect(result.isNatural20).toBe(true);
      expect(result.hit).toBe(true); // Natural 20 siempre acierta
    });

    it('should detect natural 1', () => {
      const minRng = () => 0;
      const result = rollAttack(10, 10, 10, minRng);
      expect(result.roll).toBe(1);
      expect(result.isNatural1).toBe(true);
      expect(result.hit).toBe(false); // Natural 1 siempre falla
    });
  });

  describe('rollWeaponDamage', () => {
    it('should parse simple weapon notation', () => {
      const fixedRng = () => 0.5;
      const stats: CoreStats = { str: 18, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
      const result = rollWeaponDamage('2d6+FUE', stats, fixedRng);

      expect(result.notation).toBe('2d6+FUE');
      expect(result.rolls).toEqual([4, 4]); // 2 rolls de d6 con 0.5
      expect(result.statModifier?.key).toBe('str');
      expect(result.statModifier?.value).toBe(4); // Mod de STR 18
      expect(result.total).toBe(12); // 4 + 4 + 4
    });

    it('should handle unarmed strike (no notation)', () => {
      const fixedRng = () => 0.5;
      const stats: CoreStats = { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
      const result = rollWeaponDamage(undefined, stats, fixedRng);

      expect(result.notation).toBe('1d4+FUE');
      expect(result.statModifier?.value).toBe(2); // Mod de STR 14
    });
  });

  describe('weaponAttackStat', () => {
    it('should extract correct stat from weapon notation', () => {
      expect(weaponAttackStat('2d6+FUE')).toBe('str');
      expect(weaponAttackStat('1d8+DES')).toBe('dex');
      expect(weaponAttackStat('1d10+INT')).toBe('int');
      expect(weaponAttackStat(undefined)).toBe('str'); // Default
    });
  });

  describe('xpProgress', () => {
    it('da puntos de atributo y de habilidad por cada nivel ganado', () => {
      expect(xpProgress({ experience: 0, level: 1 }, 900)).toEqual({
        experience: 900, level: 4, levelsGained: 3, statPointsGained: 6, skillPointsGained: 2,
      });
    });

    it('no da nada si no se cruza un nivel', () => {
      expect(xpProgress({ experience: 100, level: 2 }, 50)).toMatchObject({ level: 2, statPointsGained: 0, skillPointsGained: 0 });
    });

    it('quitar y devolver la misma XP deja los puntos como estaban', () => {
      const down = xpProgress({ experience: 900, level: 4 }, -900);
      const up = xpProgress(down, 900);
      expect(down.statPointsGained + up.statPointsGained).toBe(0);
      expect(down.skillPointsGained + up.skillPointsGained).toBe(0);
    });
  });
});

describe('isStaleTurn', () => {
  const current = { participantId: 'ana', round: 2 };
  it('acepta terminar el turno actual, y también sin decir cuál', () => {
    expect(isStaleTurn({ participantId: 'ana', round: 2 }, current)).toBe(false);
    expect(isStaleTurn({}, current)).toBe(false);
  });
  it('descarta un turno que ya pasó, aunque vuelva a tocarle al mismo', () => {
    expect(isStaleTurn({ participantId: 'beto', round: 2 }, current)).toBe(true);
    expect(isStaleTurn({ participantId: 'ana', round: 1 }, current)).toBe(true);
  });
});

describe('endure', () => {
  it('la primera media vida se pierde entera; lo demás cuenta la mitad', () => {
    expect(endure(10, 0, 40)).toBe(10);
    expect(endure(30, 0, 40)).toBe(25);
    expect(endure(10, 20, 40)).toBe(5);
    expect(endure(10, 35, 40)).toBe(5);
  });
  it('un golpe que llega nunca se queda en nada', () => {
    expect(endure(1, 40, 40)).toBe(1);
    expect(endure(0, 40, 40)).toBe(0);
  });
});

describe('turnAfterLeaving', () => {
  const now = { turnIndex: 2, round: 3 };
  it('mantiene el turno de quien lo tiene', () => {
    expect(turnAfterLeaving(now, 0, 5)).toEqual({ turnIndex: 1, round: 3 });
    expect(turnAfterLeaving(now, 4, 5)).toEqual(now);
  });
  it('si se va quien lo tiene, le toca al siguiente, aunque sea ya en otra ronda', () => {
    expect(turnAfterLeaving(now, 2, 5)).toEqual(now);
    expect(turnAfterLeaving(now, 2, 3)).toEqual({ turnIndex: 0, round: 4 });
  });
});
