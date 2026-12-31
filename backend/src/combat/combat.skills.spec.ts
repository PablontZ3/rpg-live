import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { applySkillRank, dealsDamage, healsOutsideCombat, skillEffects, skillProblems, skillRequiredLevel, skillTarget } from './combat.skills';
import { combineStatuses, turnMovement } from './combat.status';
import { enemyWeaponDamage, rollDice, rollWeaponDamage } from './combat.formulas';

const load = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../content', file), 'utf-8'));
const skills: any[] = load('skills.json');
const byId = (id: string) => skills.find((s) => s.id === id);
const max = () => 0.999;

describe('rollDice', () => {
  it('admite número de caras y notación', () => {
    expect(rollDice(8, max)).toBe(8);
    expect(rollDice('1d6', max)).toBe(6);
    expect(rollDice('4d8', max)).toBe(32);
    expect(() => rollDice('seis')).toThrow();
  });

  it('entiende todos los dados de skills.json, en cualquier rango', () => {
    for (const skill of skills) {
      for (let rank = 1; rank <= 10; rank++) {
        const ranked = applySkillRank(skill, rank);
        for (const dice of [ranked.bonusDamageDie, ranked.damageDie]) {
          if (dice) expect(rollDice(dice)).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe('daño de enemigos', () => {
  it('nunca supera el de su ficha y puede alcanzarlo', () => {
    const stats = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
    for (const enemy of load('enemies.json')) {
      expect(rollWeaponDamage(enemyWeaponDamage(enemy.damage), stats, max).total).toBe(enemy.damage);
    }
  });
});

describe('applySkillRank', () => {
  it('aplica los valores del rango y no toca la habilidad original', () => {
    expect(applySkillRank(byId('power_strike'), 5)).toMatchObject({ bonusDamageDie: '2d6', damageMultiplier: 1.2 });
    expect(byId('power_strike').bonusDamageDie).toBe('1d6');
  });

  it('usa el mayor rango definido que no supere el aprendido', () => {
    const skill = { cost: 9, rankBonuses: { '1': { cost: 9 }, '3': { cost: 5 }, '7': { cost: 1 } } };
    expect(applySkillRank(skill, 6).cost).toBe(5);
  });
});

describe('contenido', () => {
  const statuses: any[] = load('status_effects.json');
  const enemies: any[] = load('enemies.json');
  const exists = (type: string, id: string) => (type === 'enemies' ? enemies : statuses).some((x) => x.id === id);

  it('ningún id se repite: el segundo taparía al primero', () => {
    for (const file of readdirSync(join(__dirname, '../../content')).filter((f) => f.endsWith('.json'))) {
      const ids: string[] = load(file).map((x: any) => x.id);
      expect({ file, repeated: ids.filter((id, i) => ids.indexOf(id) !== i) }).toEqual({ file, repeated: [] });
    }
  });

  it('ninguna clase recibe una habilidad de monstruo', () => {
    for (const klass of load('classes.json')) {
      for (const id of [...klass.startingSkills, ...(Object.values(klass.skillTiers).flat() as string[])]) {
        expect({ id, owner: byId(id).owner }).toEqual({ id, owner: expect.stringMatching(/^class:/) });
      }
    }
  });

  it('todas las habilidades hacen algo y sus referencias existen', () => {
    expect(skills.flatMap((s) => skillProblems(s, exists).map((p) => `${s.id}: ${p}`))).toEqual([]);
  });

  it('enemigos y clases solo nombran habilidades que existen', () => {
    const classes: any[] = load('classes.json');
    const named = [
      ...enemies.flatMap((e) => e.skills ?? []),
      ...classes.flatMap((c) => [...c.startingSkills, ...Object.values(c.skillTiers).flat()]),
    ];
    expect(named.filter((id) => !byId(id))).toEqual([]);
  });

  it('el árbol de cada clase no repite habilidades', () => {
    const repeated = load('classes.json').map((c: any) => {
      const tree = Object.values(c.skillTiers).flat();
      return [c.id, tree.length, new Set(tree).size];
    }).filter(([, all, distinct]: any) => all !== 12 || distinct !== 12);
    expect(repeated).toEqual([]);
  });

  it('cada rango que se compra mejora algo', () => {
    const useless = skills.filter((s) => s.upgradeable).flatMap((s) =>
      Array.from({ length: s.maxRank - 1 }, (_, i) => i + 1)
        .filter((rank) => JSON.stringify(applySkillRank(s, rank)) === JSON.stringify(applySkillRank(s, rank + 1)))
        .map((rank) => `${s.id} ${rank + 1}`));
    expect(useless).toEqual([]);
  });

  it('todos los enemigos dicen para qué nivel son', () => {
    expect(enemies.filter((e) => !(e.level >= 1 && e.level <= 20)).map((e) => e.id)).toEqual([]);
  });

  it('todos los enemigos tienen alguna habilidad de daño', () => {
    expect(enemies.filter((e) => !e.skills.some((id: string) => dealsDamage(byId(id)))).map((e) => e.id)).toEqual([]);
  });

  it('detecta los errores al escribir una habilidad', () => {
    expect(skillProblems({ id: 'x' }, exists)).toHaveLength(1);
    expect(skillProblems({ target: 'todos', effects: [{ type: 'status', statusId: 'nada' }, { type: 'volar' }] }, exists)).toHaveLength(3);
  });

  it('el rango aprendido cambia también los efectos', () => {
    expect(skillEffects(applySkillRank(byId('heal'), 6))).toEqual([{ type: 'heal', dice: '5d8', multiplier: 1.4, stat: 'wis' }]);
  });

  it('sin `target`, el daño va a un enemigo y lo demás a uno mismo', () => {
    expect(skillTarget({ damageSource: 'weapon' })).toBe('enemy');
    expect(skillTarget({ effects: [] })).toBe('self');
  });
});

describe('estados', () => {
  it('suma bonos y multiplica multiplicadores', () => {
    const traits = combineStatuses([
      { modifiers: { stats: { str: 4 }, accuracy: 2, damageMultiplier: 1.5 } },
      { modifiers: { stats: { str: 1 }, accuracy: -6, damageMultiplier: 2 }, onWeaponHit: { statusId: 'poisoned', duration: 3 } },
    ]);
    expect(traits).toMatchObject({ stats: { str: 5 }, accuracy: -4, damageMultiplier: 3, damageTakenMultiplier: 1 });
    expect(traits.onWeaponHit).toEqual([{ statusId: 'poisoned', duration: 3 }]);
  });

  it('el movimiento nunca es negativo', () => {
    expect(turnMovement(10, combineStatuses([{ modifiers: { movement: -99 } }]))).toBe(0);
    expect(turnMovement(10, combineStatuses([{ modifiers: { movement: 4, stats: { spd: 1 } } }]))).toBe(10);
  });

  it('la armadura que estorba cuenta también con estados', () => {
    expect(turnMovement(10, combineStatuses([{ modifiers: { movement: 2 } }]), -1)).toBe(6);
  });
});

describe('skillRequiredLevel', () => {
  const klass = { startingSkills: ['strike'], skillTiers: { '5': ['strike', 'cleave'], '10': ['cleave', 'whirlwind'] } };

  it('es el primer tramo en que aparece, y 1 para la inicial', () => {
    expect(skillRequiredLevel(klass, 'strike')).toBe(1);
    expect(skillRequiredLevel(klass, 'cleave')).toBe(5);
    expect(skillRequiredLevel(klass, 'whirlwind')).toBe(10);
  });
});

describe('healsOutsideCombat', () => {
  it('curar y reanimar sí; atacar o solo dar estados, no', () => {
    expect(healsOutsideCombat({ target: 'ally', effects: [{ type: 'heal' }] })).toBe(true);
    expect(healsOutsideCombat({ target: 'ally', effects: [{ type: 'revive' }] })).toBe(true);
    expect(healsOutsideCombat({ damageSource: 'stat', effects: [{ type: 'heal', on: 'self' }] })).toBe(false);
    expect(healsOutsideCombat({ target: 'self', effects: [{ type: 'status', statusId: 'shielded' }] })).toBe(false);
  });
});
