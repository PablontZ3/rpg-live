import { useState } from 'react';

/**
 * SkillTooltip
 * ---------------------------------------------------------------------------
 * Envuelve cualquier elemento (normalmente un botón de habilidad) y muestra
 * su descripción completa en una tarjeta flotante al pasar el ratón —
 * elegido sobre el atributo `title` nativo porque las descripciones son
 * varias frases largas y el tooltip del navegador no se lee bien así.
 */
export function SkillTooltip({ description, children }: { description: string; children: React.ReactNode }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative inline-block" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      {children}
      {show && (
        <div className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 panel !bg-stone-900 p-3 text-xs text-parchment-300 leading-relaxed whitespace-pre-line shadow-xl">
          {description}
        </div>
      )}
    </div>
  );
}
