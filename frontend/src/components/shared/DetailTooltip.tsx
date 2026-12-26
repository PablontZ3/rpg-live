'use client';

import { useState, ReactNode } from 'react';

interface DetailTooltipProps {
  children: ReactNode;
  title: string;
  description: string;
  flavor?: string;
  details?: Array<{ label: string; value: string | number }>;
  position?: 'top' | 'bottom' | 'left' | 'right';
}

export function DetailTooltip({ children, title, description, flavor, details, position = 'top' }: DetailTooltipProps) {
  const [show, setShow] = useState(false);

  const positionClasses = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  };

  return (
    <div className="relative inline-block" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      {children}
      {show && (
        <div
          className={`absolute z-50 w-72 panel p-4 border-gold-500 bg-stone-900 shadow-xl pointer-events-none ${positionClasses[position]}`}
        >
          <h3 className="text-lg text-gold-500 mb-2 font-bold">{title}</h3>
          {flavor && <p className="text-xs italic text-parchment-700 mb-2">&quot;{flavor}&quot;</p>}
          <p className="text-sm text-parchment-300 mb-3">{description}</p>
          {details && details.length > 0 && (
            <div className="space-y-1 border-t border-stone-700 pt-2">
              {details.map((detail, idx) => (
                <div key={idx} className="flex justify-between text-xs">
                  <span className="text-parchment-500">{detail.label}:</span>
                  <span className="text-gold-400 font-mono">{detail.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Modal version para móvil/táctil
interface DetailModalProps {
  title: string;
  description: string;
  flavor?: string;
  details?: Array<{ label: string; value: string | number }>;
  onClose: () => void;
}

export function DetailModal({ title, description, flavor, details, onClose }: DetailModalProps) {
  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div className="panel w-full max-w-lg p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-start">
          <h3 className="text-xl text-gold-500 font-bold">{title}</h3>
          <button onClick={onClose} className="text-parchment-500 hover:text-parchment-300 text-2xl leading-none">
            ×
          </button>
        </div>
        {flavor && <p className="text-sm italic text-parchment-700">&quot;{flavor}&quot;</p>}
        <p className="text-sm text-parchment-300">{description}</p>
        {details && details.length > 0 && (
          <div className="space-y-2 border-t border-stone-700 pt-3">
            {details.map((detail, idx) => (
              <div key={idx} className="flex justify-between">
                <span className="text-sm text-parchment-500">{detail.label}:</span>
                <span className="text-sm text-gold-400 font-mono">{detail.value}</span>
              </div>
            ))}
          </div>
        )}
        <button onClick={onClose} className="btn-secondary w-full">
          Cerrar
        </button>
      </div>
    </div>
  );
}
