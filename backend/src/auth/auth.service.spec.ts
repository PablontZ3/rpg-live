import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';

async function build(emails: string[]) {
  const passwordHash = await bcrypt.hash('secreta123', 4);
  const users = emails.map((email) => ({ id: email, email, passwordHash, role: 'PLAYER', displayName: email }));
  const prisma = {
    user: {
      findUnique: async ({ where }: any) => users.find((u) => u.email === where.email) ?? null,
      findMany: async () => users, // como ILIKE: puede devolver de más
    },
  };
  return new AuthService(prisma as any, { sign: ({ sub }: any) => sub } as any);
}
const enter = async (emails: string[], email: string) => (await (await build(emails)).login({ email, password: 'secreta123' })).accessToken;

describe('correo al entrar', () => {
  it('no distingue mayúsculas', async () => {
    expect(await enter(['Ana@example.com'], 'ana@EXAMPLE.com')).toBe('Ana@example.com');
  });

  it('entre dos cuentas antiguas que solo difieren en eso, gana la escrita igual', async () => {
    expect(await enter(['ana@example.com', 'Ana@example.com'], 'Ana@example.com')).toBe('Ana@example.com');
  });

  it('no confunde un correo parecido', async () => {
    await expect(enter(['anaxperez@example.com'], 'ana_perez@example.com')).rejects.toThrow('Credenciales inválidas');
  });
});
