'use client';

export interface FriendlyFire {
  targetName: string;
  /** "Ataque básico" o el nombre de la habilidad */
  actionName: string;
  attack: () => void;
}

/** Confirmación antes de atacar a alguien del propio bando */
export function FriendlyFireDialog({ pending, onClose }: { pending: FriendlyFire | null; onClose: () => void }) {
  if (!pending) return null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="friendly-fire" className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="panel w-full max-w-sm p-6 space-y-4">
        <h3 id="friendly-fire" className="text-lg text-ember-500">⚠ {pending.targetName} es de tu bando</h3>
        <p className="text-sm text-parchment-300">
          Vas a usar <strong>{pending.actionName}</strong> contra {pending.targetName}. Le harás daño de verdad y puede caer.
        </p>
        <div className="flex gap-2">
          <button autoFocus onClick={onClose} className="flex-1 btn-secondary">Cancelar</button>
          <button
            onClick={() => { pending.attack(); onClose(); }}
            className="flex-1 px-3 py-2 rounded-sm border border-ember-600 text-ember-400 hover:bg-ember-600/20"
          >
            Atacar igualmente
          </button>
        </div>
      </div>
    </div>
  );
}
