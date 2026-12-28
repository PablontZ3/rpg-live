/**
 * «El máster está escribiendo…». Flota abajo para verse en todas las pestañas
 * sin mover lo que hay debajo, y no tapa los toques.
 */
export function MasterTyping({ writing, aboveTabs = false }: { writing: boolean; aboveTabs?: boolean }) {
  return (
    <div role="status" className={`fixed inset-x-0 z-20 flex justify-center px-4 pointer-events-none ${aboveTabs ? 'bottom-3 max-sm:bottom-[calc(3.25rem+env(safe-area-inset-bottom))]' : 'bottom-3'}`}>
      {writing && (
        <p className="flex items-center gap-2 rounded-full border border-gold-600 bg-stone-900 px-3 py-1 text-xs text-gold-400 shadow-lg">
          <span aria-hidden="true">✒️</span>
          El máster está escribiendo
          <span aria-hidden="true" className="flex gap-1">
            {[0, 200, 400].map((delay) => <span key={delay} className="h-1 w-1 rounded-full bg-gold-400 animate-pulse" style={{ animationDelay: `${delay}ms` }} />)}
          </span>
        </p>
      )}
    </div>
  );
}
