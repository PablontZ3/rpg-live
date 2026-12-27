'use client';

import { useHelp } from '@/hooks/useHelp';
import { TutorialId, tutorial } from '@/lib/tutorials';

const STYLE = 'text-xs text-parchment-700 hover:text-gold-500 hover:border-gold-500 transition-colors px-3 py-1 border border-stone-700 rounded-sm whitespace-nowrap';

/** Repetir el tutorial de la pantalla en la que se está */
export function TutorialButton({ id }: { id: TutorialId }) {
  const openTutorial = useHelp((s) => s.openTutorial);
  return <button type="button" onClick={() => openTutorial(id)} title={`Tutorial: ${tutorial(id).name}`} className={STYLE}>Tutorial</button>;
}

/** Los dos botones de ayuda de una cabecera. La guía se abre por el capítulo de esa pantalla */
export function HelpButtons({ id }: { id: TutorialId }) {
  const openGuide = useHelp((s) => s.openGuide);
  return (
    <div data-tour="help" className="flex gap-2 shrink-0">
      <TutorialButton id={id} />
      <button type="button" onClick={() => openGuide(tutorial(id).chapter)} className={STYLE}>Guía</button>
    </div>
  );
}

/** En combate el tutorial no se abre solo: se ofrece aquí, sin tapar nada */
export function TutorialOffer({ id, className = '' }: { id: TutorialId; className?: string }) {
  const { userId, seen, off, openTutorial, finishTutorial } = useHelp();
  if (!userId || off || seen.includes(id)) return null;
  return (
    <div role="status" className={`border border-gold-500 rounded-sm px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${className}`}>
      <p className="text-sm text-parchment-300">¿Primera vez aquí? Mira cómo va: {tutorial(id).name.toLowerCase()}.</p>
      <div className="flex gap-2 text-xs">
        <button type="button" onClick={() => openTutorial(id)} className="btn-primary px-3 py-1">Ver tutorial</button>
        <button type="button" onClick={() => finishTutorial(id)} className="btn-secondary px-3 py-1">Ahora no</button>
      </div>
    </div>
  );
}
