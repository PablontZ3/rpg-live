import { NPC_DAMAGE_PATTERN } from './npc.dto';
import { rollWeaponDamage } from '../../combat/combat.formulas';
import { NPC_STATS } from '../../combat/combat.sides';

describe('daño de un NPC', () => {
  it.each(['1d4', '1d8', '2d6+3', '10d100+99'])('acepta %s, y el motor de combate lo entiende', (damage) => {
    expect(damage).toMatch(NPC_DAMAGE_PATTERN);
    expect(rollWeaponDamage(damage, NPC_STATS).notation).toBe(damage);
  });

  it.each(['', '8', 'd8', '1d1', '0d6', '11d6', '1d101', '1d8+FUE', '1d8-1', 'espada'])('rechaza "%s"', (damage) => {
    expect(damage).not.toMatch(NPC_DAMAGE_PATTERN);
  });
});
