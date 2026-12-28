import { callbackUrl, enabledProviders, PROVIDERS, safeReturn, webUrl } from './oauth.providers';

describe('plataformas para entrar', () => {
  it('solo salen las que tienen las dos claves', () => {
    expect(enabledProviders({})).toEqual([]);
    expect(enabledProviders({ GOOGLE_CLIENT_ID: 'a', DISCORD_CLIENT_ID: 'b', DISCORD_CLIENT_SECRET: 'c', TWITCH_CLIENT_ID: 'd', TWITCH_CLIENT_SECRET: ' ' })).toEqual([{ id: 'discord', name: 'Discord' }]);
  });

  it('un correo sin verificar no cuenta', () => {
    expect(PROVIDERS.google.toProfile({ sub: '1', email: 'a@x.com', email_verified: false, name: 'Ana' }).email).toBeNull();
    expect(PROVIDERS.discord.toProfile({ id: '1', email: 'a@x.com', username: 'ana' }).email).toBeNull();
    expect(PROVIDERS.discord.toProfile({ id: '1', email: 'a@x.com', verified: true, username: 'ana', global_name: 'Ana' })).toEqual({ providerId: '1', email: 'a@x.com', displayName: 'Ana' });
    expect(() => PROVIDERS.twitch.toProfile({})).toThrow();
  });

  it('usa la dirección pública, y en Render la que da Render', () => {
    expect(callbackUrl('google', { RENDER_EXTERNAL_URL: 'https://x.onrender.com' })).toBe('https://x.onrender.com/api/auth/oauth/google/callback');
    expect(webUrl({ RENDER_EXTERNAL_URL: 'https://x.onrender.com', SERVE_WEB: 'true' })).toBe('https://x.onrender.com');
    expect(webUrl({ FRONTEND_URL: '*, http://web.local/' })).toBe('http://web.local');
    expect(webUrl({})).toBe('http://localhost:3000');
  });

  it('solo se vuelve a pantallas de la web', () => {
    expect(safeReturn('/player/DRAGON-7248')).toBe('/player/DRAGON-7248');
    for (const path of ['https://malo.com', '//malo.com', '/player/../x', '/\\malo.com', undefined]) expect(safeReturn(path)).toBe('/lobby');
  });
});
