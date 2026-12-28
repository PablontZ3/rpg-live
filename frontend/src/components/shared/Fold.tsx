import { ReactNode } from 'react';

interface FoldProps {
  title: string;
  /** Cuántos hay dentro, para saberlo sin abrirlo */
  count?: number;
  /** De entrada. Lo que abra o cierre quien mira se respeta mientras esto no cambie */
  open?: boolean;
  className?: string;
  children: ReactNode;
}

/** Sección plegable, para que una lista larga no ocupe la pantalla entera */
export function Fold({ title, count, open = false, className = '', children }: FoldProps) {
  return (
    <details open={open} className={`group border border-stone-700 rounded-sm ${className}`}>
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden flex items-center justify-between gap-3 px-3 py-2 text-sm text-parchment-300 hover:bg-stone-800">
        <span>{title}{count !== undefined && <span className="text-parchment-700"> ({count})</span>}</span>
        <span aria-hidden className="text-parchment-700 transition-transform group-open:rotate-90">▶</span>
      </summary>
      <div className="p-2 border-t border-stone-700">{children}</div>
    </details>
  );
}
