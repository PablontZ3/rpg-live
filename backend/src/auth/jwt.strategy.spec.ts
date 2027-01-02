import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  process.env.JWT_SECRET ??= 'secreto-de-prueba';
  const strategy = (user: { role: string } | null) => new JwtStrategy({ user: { findUnique: async () => user } } as any);
  const token = { sub: 'u1', role: 'PLAYER' as const, displayName: 'Dora' };

  it('usa el papel de la base: quien empezó a dirigir en otro dispositivo sigue con el token de jugador', async () => {
    await expect(strategy({ role: 'MASTER' }).validate(token)).resolves.toEqual({ ...token, role: 'MASTER' });
  });

  it('rechaza el token de una cuenta borrada', async () => {
    await expect(strategy(null).validate(token)).rejects.toThrow('Tu cuenta ya no existe');
  });
});
