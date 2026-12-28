/** Quién es alguien en otra plataforma. `email` solo viene si allí está verificado */
export interface ExternalProfile {
  providerId: string;
  email: string | null;
  displayName: string;
}

export interface OauthProvider {
  name: string;
  authorizeUrl: string;
  tokenUrl: string;
  profileUrl: string;
  scope: string;
  /** Parámetros propios de la plataforma al pedir permiso */
  extra?: Record<string, string>;
  toProfile: (raw: any) => ExternalProfile;
}

const profile = (id: unknown, email: unknown, verified: unknown, name: unknown): ExternalProfile => {
  if (!id) throw new Error('La plataforma no ha dicho quién es');
  return {
    providerId: String(id),
    // Sin verificar, cualquiera podría haber escrito el correo de otra persona
    email: verified === true && typeof email === 'string' && email ? email : null,
    displayName: typeof name === 'string' ? name : '',
  };
};

/**
 * Las plataformas con las que se puede entrar. Cada una necesita
 * `<ID>_CLIENT_ID` y `<ID>_CLIENT_SECRET` en el entorno; sin ellas no aparece.
 * Para añadir otra basta con su entrada aquí y su dibujo en `ProviderButtons`.
 */
export const PROVIDERS: Record<string, OauthProvider> = {
  google: {
    name: 'Google',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    profileUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
    scope: 'openid email profile',
    extra: { prompt: 'select_account' },
    toProfile: (raw) => profile(raw.sub, raw.email, raw.email_verified, raw.given_name || raw.name),
  },
  discord: {
    name: 'Discord',
    authorizeUrl: 'https://discord.com/oauth2/authorize',
    tokenUrl: 'https://discord.com/api/oauth2/token',
    profileUrl: 'https://discord.com/api/users/@me',
    scope: 'identify email',
    extra: { prompt: 'none' }, // no vuelve a pedir un permiso ya dado
    toProfile: (raw) => profile(raw.id, raw.email, raw.verified, raw.global_name || raw.username),
  },
  twitch: {
    name: 'Twitch',
    authorizeUrl: 'https://id.twitch.tv/oauth2/authorize',
    tokenUrl: 'https://id.twitch.tv/oauth2/token',
    profileUrl: 'https://id.twitch.tv/oauth2/userinfo',
    scope: 'openid user:read:email',
    extra: { claims: JSON.stringify({ userinfo: { email: null, email_verified: null, preferred_username: null } }) },
    toProfile: (raw) => profile(raw.sub, raw.email, raw.email_verified, raw.preferred_username),
  },
};

type Env = Record<string, string | undefined>;

export function credentialsOf(id: string, env: Env = process.env) {
  const clientId = env[`${id.toUpperCase()}_CLIENT_ID`]?.trim();
  const clientSecret = env[`${id.toUpperCase()}_CLIENT_SECRET`]?.trim();
  return id in PROVIDERS && clientId && clientSecret ? { clientId, clientSecret } : null;
}

export const enabledProviders = (env: Env = process.env) =>
  Object.entries(PROVIDERS).filter(([id]) => credentialsOf(id, env)).map(([id, { name }]) => ({ id, name }));

/** La dirección pública del servidor. Render da la suya en RENDER_EXTERNAL_URL */
export const publicUrl = (env: Env = process.env) =>
  (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || `http://localhost:${env.PORT || 3001}`).replace(/\/+$/, '');

/** Hay que registrarla tal cual en cada plataforma */
export const callbackUrl = (id: string, env: Env = process.env) => `${publicUrl(env)}/api/auth/oauth/${id}/callback`;

/** Dónde está la web: con SERVE_WEB, en la misma dirección que el servidor */
export function webUrl(env: Env = process.env) {
  if (env.SERVE_WEB === 'true') return publicUrl(env);
  const configured = (env.FRONTEND_URL ?? '').split(',').map((url) => url.trim().replace(/\/+$/, '')).find((url) => url && url !== '*');
  return configured ?? 'http://localhost:3000';
}

/** Solo pantallas de la web: si no, un enlace preparado podría sacar de ella a quien acaba de entrar */
export const safeReturn = (path: unknown) =>
  typeof path === 'string' && /^\/(lobby|(player|master)\/[\w-]+)$/.test(path) ? path : '/lobby';
