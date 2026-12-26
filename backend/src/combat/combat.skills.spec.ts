import { readFileSync } from 'fs';
import { join } from 'path';
import { applySkillRank, dealsDamage, lifeStealRatio, statusOnHit, supportEffect } from './combat.skills';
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
    expect(applySkillRank(byId('power_strike'), 5)).toMatchObject({ bonusDamageDie: '3d6', damageMultiplier: 1.4 });
    expect(byId('power_strike').bonusDamageDie).toBe('1d6');
  });

  it('usa el mayor rango definido que no supere el aprendido', () => {
    const skill = { cost: 9, rankBonuses: { '1': { cost: 9 }, '3': { cost: 5 }, '7': { cost: 1 } } };
    expect(applySkillRank(skill, 6).cost).toBe(5);
  });
});

describe('efectos', () => {
  it('las curaciones no son daño', () => {
    expect(dealsDamage(byId('heal'))).toBe(false);
    expect(supportEffect(byId('heal'))).toEqual({ kind: 'heal' });
    expect(supportEffect(byId('lay_on_hands'))).toEqual({ kind: 'heal', maxHpRatio: 0.8 });
    expect(supportEffect(byId('divine_intervention'))?.kind).toBe('revive');
    expect(supportEffect(byId('wild_shape_bear'))).toBeNull();
  });

  it('los estados que aplica existen en status_effects.json', () => {
    const ids = load('status_effects.json').map((s: any) => s.id);
    for (const skill of skills) {
      const status = statusOnHit(skill) ?? supportEffect(skill)?.status;
      if (status) expect(ids).toContain(status.statusId);
    }
    expect(statusOnHit(byId('palm_strike'))).toEqual({ statusId: 'stunned', duration: 1 });
    expect(statusOnHit(byId('plague_cloud'))).toEqual({ statusId: 'poisoned', duration: 4 });
    expect(lifeStealRatio(byId('soul_siphon'))).toBe(0.5);
  });
});
