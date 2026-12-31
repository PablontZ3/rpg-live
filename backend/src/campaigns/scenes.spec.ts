import { audienceIds, companionIds, isInAudience, isSplit, sceneIdsOf } from './scenes';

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

  it('lo que está en una escena no le llega a la otra, y al reunirse les llega a todos', () => {
    expect(isInAudience(split, 'ana', 'main')).toBe(true);
    expect(isInAudience(split, 'leo', 'main')).toBe(false);
    expect(isInAudience(split, 'leo', 'apart')).toBe(true);
    expect(isInAudience(split, 'leo', null)).toBe(true);
    expect(isInAudience([member('ana'), member('leo')], 'leo', 'main')).toBe(true);
  });

  it('un jugador habla con quienes están con él', () => {
    expect(companionIds(split, 'leo')).toEqual(['bea', 'leo']);
    expect(companionIds([member('ana'), member('bea')], 'ana')).toEqual([]);
  });

  it('lo que se pide a unos lo ven los de su escena, o todos si hay de las dos', () => {
    expect(sceneIdsOf(split, ['leo'])).toEqual(['bea', 'leo']);
    expect(sceneIdsOf(split, ['ana', 'leo'])).toEqual([]);
    expect(sceneIdsOf([member('ana'), member('bea')], ['ana'])).toEqual([]);
  });
});
