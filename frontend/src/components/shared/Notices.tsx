'use client';

import { useRouter } from 'next/navigation';
import { CampaignStatus } from '@/lib/types';

/** Algo ha fallado: se queda a la vista hasta que se toca */
export function ErrorNotice({ message, onClose }: { message: string | null; onClose: () => void }) {
  if (!message) return null;
  return (
    <button role="alert" onClick={onClose} className="block w-full text-left text-sm text-ember-400 bg-ember-600/10 border border-ember-600 rounded-sm px-3 py-2">
      {message} (toca para cerrar)
    </button>
  );
}

/** Sin conexión, los botones no llegan al servidor: hay que decirlo */
export function ConnectionNotice({ lost }: { lost: boolean }) {
  if (!lost) return null;
  return (
    <p role="alert" className="fixed bottom-0 inset-x-0 z-50 text-center text-sm bg-ember-600 text-parchment-100 px-3 py-2">
      Sin conexión con el servidor. Reintentando… Lo que hagas ahora no se guardará.
    </p>
  );
}

/** `children`: qué se puede hacer en una campaña terminada, para quien la dirige */
export function CampaignStatusNotice({ status, className = '', children }: { status: CampaignStatus; className?: string; children?: React.ReactNode }) {
  if (status !== 'PAUSED' && status !== 'FINISHED') return null;
  return (
    <p role="status" className={`panel p-3 text-center text-gold-500 border-gold-500 ${className}`}>
      {status === 'PAUSED' ? '⏸ La partida está en pausa.' : '🏁 La campaña ha terminado.'}
      {status === 'FINISHED' && children && <span className="block text-sm text-parchment-500 mt-1">{children}</span>}
    </p>
  );
}

/** Pantalla completa cuando no se puede mostrar la sala */
export function RoomUnavailable({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const router = useRouter();
  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div role="alert" className="panel w-full max-w-md p-8 space-y-4 text-center">
        <p className="text-parchment-300">{message}</p>
        <div className="flex gap-2 justify-center flex-wrap">
          <button onClick={() => router.push('/lobby')} className="btn-primary">Volver al lobby</button>
          {onRetry && <button onClick={onRetry} className="btn-secondary">Reintentar</button>}
        </div>
      </div>
    </main>
  );
}

/** En el inicio de sesión, cuando se llega sin haberlo pedido */
export function SessionExpiredNotice() {
  return <p role="alert" className="text-sm text-gold-500 bg-gold-500/10 border border-gold-500 rounded-sm px-3 py-2">Tu sesión ha caducado. Entra otra vez para seguir donde estabas.</p>;
}
