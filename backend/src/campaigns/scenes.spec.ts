import { audienceIds, companionIds, isSplit } from './scenes';

const member = (userId: string, scene: string | null = null) => ({ userId, scene });

describe('grupo separado', () => {
  const split = [member('ana'), member('bea', 'La cripta'), member('leo', 'La cripta')];

  it('solo está separado si alguien está en la otra escena', () => {
    expect(isSplit([member('ana')])).toBe(false);
    expect(isSplit(split)).toBe(true);
  });

  it('el máster habla a todos o a una escena', () => {
    expect(audienceIds(split, undefined)).toEqual([]);
    expect(audienceIds(split, 'main')).toEqual(['ana']);
    expect(audienceIds(split, 'apart')).toEqual(['bea', 'leo']);
  });

  it('no se habla a una escena que no existe', () => {
    expect(() => audienceIds([member('ana')], 'main')).toThrow('junto');
    expect(() => audienceIds([member('bea', 'La cripta')], 'main')).toThrow('No hay nadie');
  });

  it('un jugador habla con quienes están con él', () => {
    expect(companionIds(split, 'leo')).toEqual(['bea', 'leo']);
    expect(companionIds([member('ana'), member('bea')], 'ana')).toEqual([]);
  });
});
