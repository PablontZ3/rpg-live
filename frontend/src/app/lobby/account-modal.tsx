'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction } from '@/hooks/useAction';
import { ProviderButtons } from '@/components/shared/ProviderButtons';
import { Account } from '@/lib/types';
import { RecoveryCode } from '@/components/shared/RecoveryCode';

const INPUT = 'w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2';

/** Con qué se entra, cambiar la contraseña y crear el código que permite recuperarla */
export function AccountModal({ account: opened, token, onClose }: { account: Account; token: string; onClose: () => void }) {
  const [account, setAccount] = useState(opened);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [codePassword, setCodePassword] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const reload = () => api.getAccount(token).then(setAccount, () => {}); // lo hecho, hecho está: el aviso ya lo dice
  const passwordChange = useAction(() => { setCurrentPassword(''); setNewPassword(''); reload(); });
  const loginChange = useAction(reload);
  const codeRequest = useAction(() => setCodePassword(''));

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div role="dialog" aria-label="Mi cuenta" className="panel w-full max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-8 space-y-6">
        {code ? <RecoveryCode code={code} onSaved={onClose} /> : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-2xl text-gold-500">Mi cuenta</h2>
                <p className="text-sm text-parchment-500 break-words">{account.displayName}{account.email && ` · ${account.email}`}</p>
              </div>
              <button onClick={onClose} aria-label="Cerrar" className="text-parchment-700 hover:text-parchment-300 text-xl leading-none">×</button>
            </div>

            <div className="space-y-2">
              {account.logins.map(({ id, name }) => (
                <div key={id} className="flex items-center justify-between gap-3">
                  <p className="text-parchment-300">Entras con {name}</p>
                  {(account.hasPassword || account.logins.length > 1) && (
                    <button disabled={loginChange.busy} onClick={() => loginChange.run(() => api.unlinkLogin(id, token))} aria-label={`Quitar ${name}`} className="btn-secondary px-3 py-1 text-sm disabled:opacity-40">Quitar</button>
                  )}
                </div>
              ))}
              {loginChange.notice}
              <ProviderButtons linkWith={token} hidden={account.logins.map(({ id }) => id)} />
            </div>

            {(account.hasPassword || account.email) && <form onSubmit={(e) => { e.preventDefault(); passwordChange.run(() => api.changePassword({ currentPassword: currentPassword || undefined, newPassword }, token)); }} className="space-y-2">
              <p className="text-parchment-300">{account.hasPassword ? 'Cambiar la contraseña' : 'Crear una contraseña'}</p>
              {!account.hasPassword && <p className="text-xs text-parchment-500">Es opcional: sirve para entrar también con tu correo.</p>}
              {account.hasPassword && <input type="password" placeholder="Contraseña actual" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={INPUT} required />}
              <input type="password" placeholder="Contraseña nueva" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={INPUT} minLength={8} required />
              <button disabled={passwordChange.busy} className="btn-primary disabled:opacity-40">{account.hasPassword ? 'Cambiar contraseña' : 'Crear contraseña'}</button>
              {passwordChange.notice}
            </form>}

            {account.hasPassword && <form onSubmit={(e) => { e.preventDefault(); codeRequest.run(async () => setCode((await api.createRecoveryCode(codePassword, token)).recoveryCode)); }} className="space-y-2">
              <p className="text-parchment-300">Código de recuperación</p>
              <p className="text-xs text-parchment-500">
                {account.hasRecoveryCode ? 'Ya tienes uno. Si lo has perdido, crea otro: el anterior dejará de valer.' : 'Todavía no tienes. Sin él, si olvidas la contraseña no podrás recuperar la cuenta.'}
              </p>
              <input type="password" placeholder="Tu contraseña" aria-label="Contraseña para crear el código" autoComplete="current-password" value={codePassword} onChange={(e) => setCodePassword(e.target.value)} className={INPUT} required />
              <button disabled={codeRequest.busy} className="btn-secondary disabled:opacity-40">{account.hasRecoveryCode ? 'Crear otro código' : 'Crear código'}</button>
              {codeRequest.notice}
            </form>}
          </>
        )}
      </div>
    </div>
  );
}
