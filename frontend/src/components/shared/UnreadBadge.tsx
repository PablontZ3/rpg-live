/** Puntos sin gastar, en la pestaña donde se gastan */
export function PointsBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="ml-1 inline-block min-w-[1.25rem] px-1 rounded-full border border-gold-500 text-gold-500 text-xs text-center">
      {count}<span className="sr-only"> {count === 1 ? 'punto' : 'puntos'} sin gastar</span>
    </span>
  );
}

/** Cuántos mensajes han llegado mientras se miraba otra pestaña */
export function UnreadBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="ml-1 inline-block min-w-[1.25rem] px-1 rounded-full bg-ember-600 text-parchment-100 text-xs text-center">
      {count > 99 ? '99+' : count}<span className="sr-only"> sin leer</span>
    </span>
  );
}
