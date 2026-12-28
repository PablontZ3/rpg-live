import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { OauthService } from './oauth.service';

const google = (sub: string, email = `${sub}@example.com`, verified = true) => ({ sub, email, email_verified: verified, given_name: sub });

/** Base de datos mínima en memoria, con los mismos índices únicos */
async function build() {
  const users: any[] = [{ id: 'ana', email: 'ana@example.com', displayName: 'Ana', role: 'PLAYER', recoveryCodeHash: null, passwordHash: await bcrypt.hash('secreta123', 4) }];
  const logins: any[] = [];
  const addLogin = (data: any) => {
    if (logins.some((l) => l.provider === data.provider && (l.providerId === data.providerId || l.userId === data.userId))) throw { code: 'P2002' };
    logins.push(data);
  };
  const withLogins = (user: any) => user && { ...user, logins: logins.filter((l) => l.userId === user.id) };
  const prisma: any = {
    user: {
      findUnique: async ({ where }: any) => users.find((u) => (where.id ? u.id === where.id : u.email === where.email)) ?? null,
      findUniqueOrThrow: async ({ where }: any) => withLogins(users.find((u) => u.id === where.id)),
      findMany: async () => users.filter((u) => u.email),
      create: async ({ data: { logins: login, ...data } }: any) => {
        const user = { id: `nuevo${users.length}`, role: 'PLAYER', passwordHash: null, ...data };
        addLogin({ userId: user.id, ...login.create });
        users.push(user);
        return user;
      },
    },
    externalLogin: {
      findUnique: async ({ where: { provider_providerId: key } }: any) => {
        const login = logins.find((l) => l.provider === key.provider && l.providerId === key.providerId);
        return login ? { ...login, user: users.find((u) => u.id === login.userId) } : null;
      },
      create: async ({ data }: any) => addLogin(data),
      deleteMany: async ({ where }: any) => logins.splice(0, logins.length, ...logins.filter((l) => l.userId !== where.userId || l.provider !== where.provider)),
    },
    $queryRaw: async () => [],
    $transaction: (work: any) => work(prisma),
  };
  const jwt = new JwtService({ secret: 'sesiones' });
  return { oauth: new OauthService(prisma, new AuthService(prisma, jwt), jwt), jwt, users, logins };
}

describe('entrar con otra plataforma', () => {
  const env = process.env;
  const realFetch = global.fetch;
  beforeEach(() => { process.env = { ...env, JWT_SECRET: 'sesiones', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secreto' }; });
  afterEach(() => { process.env = env; global.fetch = realFetch; });

  /** Va a Google como `who` y vuelve: la cookie con la que sigue la web */
  async function travel(oauth: OauthService, who: object, linkTo?: string) {
    global.fetch = jest.fn(async (url: any) => ({ ok: true, json: async () => (String(url).includes('token') ? { access_token: 't' } : who) })) as any;
    const { url, cookie } = oauth.start('google', '/player/SALA-1', linkTo);
    return oauth.comeBack('google', { code: 'c', state: new URL(url).searchParams.get('state') }, cookie);
  }

  it('la primera vez crea la cuenta; después entra en la misma', async () => {
    const { oauth, users } = await build();
    const cookie = await travel(oauth, google('luis'));
    expect(await oauth.finish(cookie)).toMatchObject({ step: 'new', displayName: 'luis', existing: null, returnTo: '/player/SALA-1' });
    const created = await oauth.create(cookie, 'Luis');
    expect((await oauth.create(cookie, 'Luis')).user.sub).toBe(created.user.sub); // doble toque
    expect(await oauth.finish(await travel(oauth, google('luis')))).toMatchObject({ step: 'enter', user: { sub: created.user.sub } });
    expect(users).toHaveLength(2);
    expect(users[1].email).toBe('luis@example.com');
  });

  it('con el correo de otra cuenta no se entra en ella: pide su contraseña', async () => {
    const { oauth, logins } = await build();
    const cookie = await travel(oauth, google('g1', 'Ana@example.com'));
    expect(await oauth.finish(cookie)).toMatchObject({ step: 'new', existing: { hasPassword: true } });
    await expect(oauth.connect(cookie, { email: 'ana@example.com', password: 'otra' })).rejects.toThrow('Credenciales');
    expect(logins).toHaveLength(0);
    expect((await oauth.connect(cookie, { email: 'ana@example.com', password: 'secreta123' })).user.sub).toBe('ana');
    expect(await oauth.finish(await travel(oauth, google('g1')))).toMatchObject({ step: 'enter', user: { sub: 'ana' } });
  });

  it('sin la contraseña se puede crear otra cuenta, y la primera no cambia', async () => {
    const { oauth, users, logins } = await build();
    await oauth.create(await travel(oauth, google('g1', 'ana@example.com')), 'Ana');
    expect(users[1].email).toBeNull();
    expect(logins).toEqual([expect.objectContaining({ userId: users[1].id })]);
  });

  it('con el correo sin verificar no dice si hay cuenta ni lo guarda', async () => {
    const { oauth, users } = await build();
    const cookie = await travel(oauth, google('g1', 'ana@example.com', false));
    expect(await oauth.finish(cookie)).toMatchObject({ email: null, existing: null });
    await oauth.create(cookie, 'X');
    expect(users[1].email).toBeNull();
  });

  it('se añade a la cuenta abierta, pero no si ya es de otra', async () => {
    const { oauth, logins } = await build();
    await oauth.create(await travel(oauth, google('luis')), 'Luis');
    expect(await oauth.finish(await travel(oauth, google('luis'), 'ana'))).toMatchObject({ step: 'error', message: expect.stringContaining('otra cuenta') });
    expect(await oauth.finish(await travel(oauth, google('ana2'), 'ana'))).toMatchObject({ step: 'linked' });
    expect(logins).toHaveLength(2);
  });

  it('no deja quitar la única forma de entrar', async () => {
    const { oauth, users, logins } = await build();
    await oauth.create(await travel(oauth, google('luis')), 'Luis');
    await expect(oauth.unlink(users[1].id, 'google')).rejects.toThrow('única forma');
    await travel(oauth, google('ana2'), 'ana');
    await oauth.unlink('ana', 'google'); // Ana tiene contraseña
    expect(logins.map((l) => l.userId)).toEqual([users[1].id]);
  });

  it('rechaza una vuelta que no empezó en este navegador', async () => {
    const { oauth } = await build();
    const { cookie } = oauth.start('google');
    global.fetch = jest.fn();
    for (const result of [await oauth.comeBack('google', { code: 'c', state: 'otro' }, cookie), await oauth.comeBack('google', { code: 'c' }), await oauth.comeBack('discord', { code: 'c' }, cookie)]) {
      expect(await oauth.finish(result)).toMatchObject({ step: 'error' });
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('la cookie no vale como sesión ni la sesión como cookie', async () => {
    const { oauth, jwt } = await build();
    const cookie = await travel(oauth, google('luis'));
    expect(() => jwt.verify(cookie)).toThrow();
    expect(await oauth.finish(jwt.sign({ step: 'enter', userId: 'ana' }))).toMatchObject({ step: 'error' });
  });
});
