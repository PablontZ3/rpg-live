import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma.service';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { normalizeEmail } from './credentials';
import { callbackUrl, credentialsOf, ExternalProfile, PROVIDERS, safeReturn } from './oauth.providers';

const EXPIRED = 'Ha pasado demasiado tiempo o has empezado en otra pestaña. Vuelve a intentarlo.';
const PLATFORM_TIMEOUT_MS = 10_000;

/** Lo que recuerda la cookie mientras se está en la otra plataforma */
interface Trip {
  step: 'trip';
  provider: string;
  state: string;
  verifier: string;
  returnTo: string;
  linkTo?: string; // userId al que añadirla
}

/** Y al volver, hasta que la web pregunta cómo ha ido */
type Outcome = { returnTo: string } & (
  | { step: 'enter'; userId: string }
  | { step: 'new'; provider: string; profile: ExternalProfile }
  | { step: 'linked'; provider: string }
  | { step: 'error'; message: string }
);

/**
 * Entrar con otra plataforma (OAuth 2, código de autorización).
 *
 * Nada se guarda en memoria: el estado va firmado en una cookie que la web no
 * puede leer, así que un reinicio a mitad no lo pierde y solo termina la entrada
 * el navegador que la empezó.
 *
 * Que coincida el correo NO une dos cuentas: aquí nadie verifica los correos, así
 * que cualquiera pudo registrarse antes con el de otra persona. Para unirlas hay
 * que saber la contraseña, o añadir la plataforma desde dentro de la cuenta.
 */
@Injectable()
export class OauthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly jwt: JwtService,
  ) {}

  /** Con otra clave que las sesiones: ni esto vale como sesión ni al revés */
  private get secret() {
    return `${process.env.JWT_SECRET}:oauth`;
  }

  private seal(content: Trip | Outcome) {
    return this.jwt.sign({ ...content }, { secret: this.secret, expiresIn: '10m' });
  }

  private open(cookie: string | undefined): Trip | Outcome | null {
    try {
      return this.jwt.verify<Trip | Outcome>(cookie ?? '', { secret: this.secret });
    } catch {
      return null;
    }
  }

  start(provider: string, returnTo?: string, linkTo?: string) {
    const credentials = credentialsOf(provider);
    if (!credentials) throw new NotFoundException('Ahora mismo no se puede entrar con esa plataforma.');

    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const { authorizeUrl, scope, extra } = PROVIDERS[provider];
    const query = new URLSearchParams({
      ...extra,
      response_type: 'code',
      client_id: credentials.clientId,
      redirect_uri: callbackUrl(provider),
      scope,
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    });
    return {
      url: `${authorizeUrl}?${query}`,
      cookie: this.seal({ step: 'trip', provider, state, verifier, returnTo: safeReturn(returnTo), linkTo }),
    };
  }

  /** La vuelta de la plataforma. No lanza errores: se cuentan en la web */
  async comeBack(provider: string, query: { code?: unknown; state?: unknown; error?: unknown }, cookie?: string): Promise<string> {
    const trip = this.open(cookie);
    const fail = (message: string) => this.seal({ step: 'error', message, returnTo: trip?.returnTo ?? '/lobby' });
    if (trip?.step !== 'trip' || trip.provider !== provider || query.state !== trip.state) return fail(EXPIRED);

    const { name } = PROVIDERS[provider];
    if (query.error === 'access_denied') return fail(`Has cancelado la entrada con ${name}.`);
    if (typeof query.code !== 'string') return fail(`${name} no ha dejado entrar. Inténtalo otra vez.`);

    try {
      const profile = await this.askProfile(provider, query.code, trip.verifier);
      return this.seal({ ...(await this.resolve(provider, profile, trip.linkTo)), returnTo: trip.returnTo });
    } catch (error) {
      if (error instanceof ConflictException) return fail(error.message);
      console.error(`Entrar con ${name}:`, error);
      return fail(`No se ha podido entrar con ${name}. Inténtalo otra vez.`);
    }
  }

  private async askProfile(provider: string, code: string, verifier: string): Promise<ExternalProfile> {
    const { tokenUrl, profileUrl, toProfile } = PROVIDERS[provider];
    const credentials = credentialsOf(provider);
    if (!credentials) throw new Error('Faltan las claves');

    const ask = async (url: string, options: RequestInit) => {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS) });
      const body: any = await response.json().catch(() => ({}));
      // Solo el código de error: el resto de la respuesta puede llevar datos de la persona
      if (!response.ok) throw new Error(`${new URL(url).host} responde ${response.status} ${body.error ?? body.message ?? ''}`);
      return body;
    };
    const { access_token } = await ask(tokenUrl, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: credentials.clientId,
        client_secret: credentials.clientSecret,
        redirect_uri: callbackUrl(provider),
        code_verifier: verifier,
      }),
    });
    return toProfile(await ask(profileUrl, { headers: { Authorization: `Bearer ${access_token}` } }));
  }

  private async resolve(provider: string, profile: ExternalProfile, linkTo?: string) {
    const known = await this.findLogin(provider, profile);
    if (linkTo) {
      if (known?.userId !== linkTo) await this.link(linkTo, provider, profile);
      return { step: 'linked' as const, provider };
    }
    return known ? { step: 'enter' as const, userId: known.userId } : { step: 'new' as const, provider, profile };
  }

  private findLogin(provider: string, { providerId }: ExternalProfile) {
    return this.prisma.externalLogin.findUnique({ where: { provider_providerId: { provider, providerId } }, include: { user: true } });
  }

  /** Los índices únicos impiden que una cuenta de fuera entre en dos de aquí, y que una de aquí tenga dos de la misma plataforma */
  private async link(userId: string, provider: string, { providerId }: ExternalProfile) {
    const { name } = PROVIDERS[provider];
    try {
      await this.prisma.externalLogin.create({ data: { userId, provider, providerId } });
    } catch (error) {
      if (error?.code !== 'P2002') throw error;
      const known = await this.prisma.externalLogin.findUnique({ where: { provider_providerId: { provider, providerId } } });
      if (known?.userId === userId) return; // un doble toque
      throw new ConflictException(known ? `Esa cuenta de ${name} ya se usa para entrar en otra cuenta de aquí.` : `Esa cuenta ya entra con otra cuenta de ${name}. Quítala antes en «Mi cuenta».`);
    }
  }

  /** Lo que la web tiene que hacer al volver */
  async finish(cookie?: string) {
    const outcome = this.open(cookie);
    if (!outcome || outcome.step === 'trip') return { step: 'error' as const, message: EXPIRED, returnTo: '/lobby' };
    const { returnTo } = outcome;
    switch (outcome.step) {
      case 'enter': {
        const user = await this.prisma.user.findUnique({ where: { id: outcome.userId } });
        return user ? { step: 'enter' as const, returnTo, ...this.auth.tokenFor(user) } : { step: 'error' as const, message: EXPIRED, returnTo };
      }
      case 'new': {
        const { email, displayName } = outcome.profile;
        return { step: 'new' as const, returnTo, provider: PROVIDERS[outcome.provider].name, displayName: displayName.slice(0, 40), email, existing: await this.existing(email) };
      }
      case 'linked':
        return { step: 'linked' as const, returnTo, provider: PROVIDERS[outcome.provider].name };
      case 'error':
        return { step: 'error' as const, returnTo, message: outcome.message };
    }
  }

  /** Si ya hay una cuenta con ese correo, cómo se entra en ella. Solo se le dice a quien ha demostrado que el correo es suyo */
  private async existing(email: string | null) {
    const user = email && (await this.auth.findByEmail(email));
    if (!user) return null;
    const { hasPassword, logins } = await this.auth.account(user.id);
    return { hasPassword, logins: logins.map(({ name }) => name) };
  }

  private newcomer(cookie?: string) {
    const outcome = this.open(cookie);
    if (outcome?.step !== 'new') throw new BadRequestException(EXPIRED);
    return outcome;
  }

  /** Crea la cuenta. Si su correo ya es de otra, queda sin correo: la otra no se toca */
  async create(cookie: string | undefined, displayName: string) {
    const { provider, profile } = this.newcomer(cookie);
    const email = profile.email && !(await this.auth.findByEmail(profile.email)) ? normalizeEmail(profile.email) : null;
    try {
      const user = await this.prisma.user.create({ data: { email, displayName, logins: { create: { provider, providerId: profile.providerId } } } });
      return this.auth.tokenFor(user);
    } catch (error) {
      if (error?.code !== 'P2002') throw error;
      const known = await this.findLogin(provider, profile);
      if (known) return this.auth.tokenFor(known.user); // un doble toque: ya está creada
      throw new ConflictException('Ese correo se acaba de registrar. Inténtalo otra vez.');
    }
  }

  /** Une la plataforma a una cuenta que ya existe, demostrando con la contraseña que es suya */
  async connect(cookie: string | undefined, dto: LoginDto) {
    const { provider, profile } = this.newcomer(cookie);
    const user = await this.auth.checkCredentials(dto);
    await this.link(user.id, provider, profile);
    return this.auth.tokenFor(user);
  }

  async unlink(userId: string, provider: string) {
    await this.prisma.$transaction(async (tx) => {
      // Dos a la vez podrían quitar las dos últimas formas de entrar
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, include: { logins: true } });
      const others = user.logins.filter((login) => login.provider !== provider);
      if (!user.passwordHash && others.length === 0) throw new BadRequestException('Es tu única forma de entrar. Antes, crea una contraseña o añade otra plataforma.');
      await tx.externalLogin.deleteMany({ where: { userId, provider } });
    });
    return { message: `Ya no se entra con ${PROVIDERS[provider]?.name ?? provider}.` };
  }
}
