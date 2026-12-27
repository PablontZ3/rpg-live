'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useHelp } from '@/hooks/useHelp';
import { useOnce } from '@/hooks/useOnce';
import { Logo } from './Logo';
import { ProviderButtons } from './ProviderButtons';
import { SessionExpiredNotice } from './Notices';
import { RecoveryCode } from './RecoveryCode';

type Mode = 'login' | 'register' | 'recover';

const TABS: [Mode, string][] = [['login', 'Iniciar sesión'], ['register', 'Crear cuenta']];
const SUBMIT: Record<Mode, string> = { login: 'Entrar', register: 'Crear cuenta', recover: 'Cambiar contraseña y entrar' };
const INPUT = 'w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2';

interface AuthGateProps {
  title: string;
  subtitle: string;
  expired: boolean; // se ha llegado aquí porque la sesión ha caducado
  onAuth: (token: string) => void;
}

/** Entrar, crear cuenta o recuperarla. Es la misma pantalla en el lobby y en las salas */
export function AuthGate({ title, subtitle, expired, onAuth }: AuthGateProps) {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [issued, setIssued] = useState<{ token: string; code: string } | null>(null); // código nuevo, antes de entrar
  const [error, setError] = useState<string | null>(null);
  const openGuide = useHelp((s) => s.openGuide);
  const once = useOnce();

  function changeMode(next: Mode) {
    setMode(next);
    setPassword('');
    setError(null);
  }

  const authenticate = () => {
    if (mode === 'login') return api.login({ email, password });
    if (mode === 'register') return api.register({ email, password, displayName });
    return api.recoverPassword({ email, recoveryCode, newPassword: password });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    return once(async () => {
      setError(null);
      try {
        const result = await authenticate();
        localStorage.setItem('rpg_token', result.accessToken);
        if (result.recoveryCode) setIssued({ token: result.accessToken, code: result.recoveryCode });
        else onAuth(result.accessToken);
      } catch (err: any) {
        setError(err.message);
      }
    });
  };

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <form onSubmit={submit} className="panel w-full max-w-sm p-8 space-y-4">
        <div className="flex items-center gap-3">
          <Logo className="h-12 w-12" />
          <h1 className="text-2xl text-gold-500 min-w-0 break-words">{title}</h1>
        </div>
        {issued ? <RecoveryCode code={issued.code} onSaved={() => onAuth(issued.token)} /> : (
          <>
            <p className="text-sm text-parchment-700">{subtitle}</p>
            {expired && <SessionExpiredNotice />}

            {mode !== 'recover' && <ProviderButtons />}

            <div className="flex gap-2 border-b border-stone-700 pb-3">
              {TABS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => changeMode(key)}
                  className={`flex-1 py-2 text-sm font-medium transition-colors ${mode === key ? 'text-gold-500 border-b-2 border-gold-500' : 'text-parchment-700 hover:text-parchment-500'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode === 'recover' && <p className="text-sm text-parchment-500">Escribe el código que guardaste al crear la cuenta y elige otra contraseña. Si no lo tienes, no podemos recuperarla.</p>}
            {mode === 'register' && <input placeholder="Nombre" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={INPUT} required />}
            <input placeholder="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} required />
            {mode === 'recover' && <input placeholder="Código de recuperación" autoComplete="off" value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} className={`${INPUT} font-mono uppercase placeholder:normal-case`} required />}
            <input
              placeholder={mode === 'recover' ? 'Contraseña nueva' : 'Contraseña'}
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={INPUT}
              minLength={8}
              required
            />
            {error && <p role="alert" className="text-ember-400 text-sm">{error}</p>}
            <button className="btn-primary w-full">{SUBMIT[mode]}</button>
            {mode === 'login' && <button type="button" onClick={() => changeMode('recover')} className="w-full text-sm text-parchment-500 hover:text-gold-500 underline">He olvidado mi contraseña</button>}
            <button type="button" onClick={() => openGuide('empezar')} className="w-full text-sm text-parchment-500 hover:text-gold-500 underline">¿Primera vez? Lee la guía</button>
          </>
        )}
      </form>
    </main>
  );
}
