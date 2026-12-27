'use client';

import { useState } from 'react';

/** Enseña el código de recuperación, que el servidor no vuelve a dar */
export function RecoveryCode({ code, onSaved }: { code: string; onSaved: () => void }) {
  const [copied, setCopied] = useState(false);
  // Fuera de https o localhost el navegador no deja copiar: entonces se apunta a mano
  const canCopy = typeof navigator !== 'undefined' && !!navigator.clipboard;

  return (
    <div className="space-y-3">
      <p className="text-parchment-300">Guarda tu código de recuperación</p>
      <p aria-label="Código de recuperación" className="font-mono text-gold-500 text-center select-all border border-gold-500 rounded-sm px-2 py-3">{code}</p>
      <p className="text-sm text-parchment-500">Es la única forma de recuperar tu cuenta si olvidas la contraseña. No lo volverás a ver, así que apúntalo o hazle una captura.</p>
      {canCopy && (
        <button type="button" onClick={() => navigator.clipboard.writeText(code).then(() => setCopied(true), () => setCopied(false))} className="btn-secondary w-full">
          {copied ? 'Copiado' : 'Copiar código'}
        </button>
      )}
      <button type="button" onClick={onSaved} className="btn-primary w-full">Ya lo he guardado</button>
    </div>
  );
}
