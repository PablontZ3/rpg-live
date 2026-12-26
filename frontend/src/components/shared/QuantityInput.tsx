'use client';

import { useState } from 'react';

/** Cantidad escrita por el usuario. Si no vale, `error` lo dice y hay que impedir la acción: nunca se cambia por otra */
export function useQuantity(max = 99, initial = 1) {
  const [text, setText] = useState(String(initial));
  const value = Number(text);
  const isValid = text.trim() !== '' && Number.isInteger(value) && value >= 1 && value <= max;
  const error = isValid ? null : `Escribe un número entre 1 y ${max}.`;
  const input = (label: string, width = 'w-14') => (
    <span className="inline-flex flex-wrap items-center gap-1">
      <input
        type="number"
        aria-label={label}
        aria-invalid={!isValid}
        min={1}
        max={max}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className={`${width} bg-stone-800 border rounded-sm px-2 py-1 text-center ${isValid ? 'border-stone-600' : 'border-ember-500'}`}
      />
      {error && <span role="alert" className="text-xs text-ember-400">{error}</span>}
    </span>
  );
  return { quantity: isValid ? value : 1, error, input, reset: () => setText(String(initial)) };
}
