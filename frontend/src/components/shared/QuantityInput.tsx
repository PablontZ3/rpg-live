'use client';

import { useState } from 'react';

/** Cantidad escrita por el usuario, siempre entre 1 y `max` */
export function useQuantity(max = 99) {
  const [text, setText] = useState('1');
  const limit = Math.min(99, max);
  const quantity = Math.min(limit, Math.max(1, parseInt(text, 10) || 1));
  const input = (label: string) => (
    <input
      type="number"
      aria-label={label}
      min={1}
      max={limit}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => setText(String(quantity))}
      className="w-14 bg-stone-800 border border-stone-600 rounded-sm px-2 py-1 text-center"
    />
  );
  return { quantity, input, reset: () => setText('1') };
}
