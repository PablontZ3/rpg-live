import { canStillSave, describeDeathSave, rollDeathSave, standUpHp } from './combat.death';

const none = { deathSuccesses: 0, deathFailures: 0 };
const die = (n: number) => () => (n - 0.5) / 20;

describe('tirada de salvación', () => {
  it('con 10 o más es un éxito, y con menos, un fallo', () => {
    expect(rollDeathSave(none, die(10))).toEqual({ roll: 10, deathSuccesses: 1, deathFailures: 0, standsUp: false });
    expect(rollDeathSave(none, die(9))).toMatchObject({ deathSuccesses: 0, deathFailures: 1 });
  });

  it('un 20 lo levanta y un 1 cuenta doble', () => {
    expect(rollDeathSave(none, die(20)).standsUp).toBe(true);
    expect(rollDeathSave(none, die(1)).deathFailures).toBe(2);
  });

  it('al tercer éxito se levanta; al tercer fallo deja de tirar', () => {
    expect(rollDeathSave({ deathSuccesses: 2, deathFailures: 2 }, die(15)).standsUp).toBe(true);
    const lost = rollDeathSave({ deathSuccesses: 2, deathFailures: 2 }, die(1));
    expect(lost).toMatchObject({ standsUp: false, deathFailures: 3 });
    expect(canStillSave(lost)).toBe(false);
    expect(describeDeathSave('Ana', lost, 0)).toContain('reanimarlo');
  });

  it('se levanta con algo de vida, por poca que tenga', () => {
    expect(standUpHp(7)).toBe(1);
    expect(standUpHp(150)).toBe(15);
  });
});
