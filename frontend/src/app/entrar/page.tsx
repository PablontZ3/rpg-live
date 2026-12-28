'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { AuthPayload, OauthResult } from '@/lib/types';
import { useOnce } from '@/hooks/useOnce';
import { Logo } from '@/components/shared/Logo';

const INPUT = 'w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2';
const LINK = 'w-full text-sm text-parchment-500 hover:text-gold-500 underline';

type Newcomer = Extract<OauthResult, { step: 'new' }>;

/** Aquí se vuelve de Google, Discord...: entra, crea la cuenta o dice qué ha fallado */
export default function EnterPage() {
  const router = useRouter();
  const [result, setResult] = useState<OauthResult | null>(null);
  const asked = useRef(false); // React lo ejecuta dos veces en desarrollo, y la respuesta solo se da una

  const enter = ({ accessToken }: AuthPayload, returnTo: string) => {
    localStorage.setItem('rpg_token', accessToken);
    router.replace(returnTo);
  };

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    api.finishOauth().then(
      (next) => (next.step === 'enter' ? enter(next, next.returnTo) : setResult(next)),
      (err) => setResult({ step: 'error', message: err.message, returnTo: '/lobby' }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-6">
      <div className="panel w-full max-w-sm p-8 space-y-4">
        <div className="flex items-center gap-3">
          <Logo className="h-12 w-12" />
          <h1 className="text-2xl text-gold-500">RPG Live</h1>
        </div>
        {!result && <p role="status" className="text-parchment-300">Entrando…</p>}
        {result?.step === 'new' && <NewcomerForm newcomer={result} onAuth={(session) => enter(session, result.returnTo)} />}
        {result?.step === 'linked' && <p role="status" className="text-parchment-300">Hecho. Desde ahora también puedes entrar con {result.provider}.</p>}
        {result?.step === 'error' && <p role="alert" className="text-ember-400">{result.message}</p>}
        {(result?.step === 'linked' || result?.step === 'error') && <button onClick={() => router.replace(result.returnTo)} className="btn-primary w-full">Volver</button>}
      </div>
    </main>
  );
}

/** La primera vez con esa plataforma: cuenta nueva, o unirla a la que ya se tiene */
function NewcomerForm({ newcomer, onAuth }: { newcomer: Newcomer; onAuth: (session: AuthPayload) => void }) {
  const { provider, email: verifiedEmail, existing } = newcomer;
  const [mode, setMode] = useState<'create' | 'connect'>(existing ? 'connect' : 'create');
  const [displayName, setDisplayName] = useState(newcomer.displayName);
  const [email, setEmail] = useState(existing ? verifiedEmail ?? '' : '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const once = useOnce();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    return once(async () => {
      setError(null);
      try {
        onAuth(await (mode === 'create' ? api.createOauthAccount(displayName) : api.connectOauthAccount({ email, password })));
      } catch (err: any) {
        setError(err.message);
      }
    });
  };
  const change = (next: 'create' | 'connect') => { setMode(next); setError(null); };

  if (mode === 'create') {
    return (
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-parchment-500">
          {existing ? `Será una cuenta aparte, sin los personajes de la otra. Entrarás en ella con ${provider}. Si solo has olvidado la contraseña, recupérala antes con tu código, en la pantalla de entrada.` : `Es la primera vez que entras con ${provider}. Elige el nombre que verán los demás.`}
        </p>
        <input aria-label="Nombre" placeholder="Nombre" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={INPUT} maxLength={40} required />
        {error && <p role="alert" className="text-ember-400 text-sm">{error}</p>}
        <button className="btn-primary w-full">Crear cuenta</button>
        <button type="button" onClick={() => change('connect')} className={LINK}>Ya tengo una cuenta</button>
      </form>
    );
  }

  // Esa cuenta no tiene contraseña con la que demostrar que es suya
  if (existing && !existing.hasPassword) {
    const other = existing.logins.join(' o ');
    return (
      <div className="space-y-4">
        <p className="text-sm text-parchment-300">Ya tienes una cuenta con {verifiedEmail}, y entras en ella con {other}. Entra así y añade {provider} desde «Mi cuenta».</p>
        <a href="/lobby" className="btn-primary block text-center">Entrar con {other}</a>
        <button type="button" onClick={() => change('create')} className={LINK}>Crear otra cuenta</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-parchment-500">
        {existing ? `Ya hay una cuenta con ${verifiedEmail}.` : 'Escribe el correo y la contraseña de tu cuenta.'} Con su contraseña la unimos a {provider}: conservas tus personajes y no tendrás que volver a escribirla.
      </p>
      <input aria-label="Email" placeholder="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} required />
      <input aria-label="Contraseña" placeholder="Contraseña" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={INPUT} required />
      {error && <p role="alert" className="text-ember-400 text-sm">{error}</p>}
      <button className="btn-primary w-full">Unir y entrar</button>
      <button type="button" onClick={() => change('create')} className={LINK}>{existing ? 'No es mía o no recuerdo la contraseña' : 'No tengo cuenta'}</button>
    </form>
  );
}
