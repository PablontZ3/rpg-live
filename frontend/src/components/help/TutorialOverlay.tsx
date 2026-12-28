'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useHelp } from '@/hooks/useHelp';
import { TutorialId, tutorial } from '@/lib/tutorials';

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** Aire entre lo señalado, la tarjeta y el borde de la pantalla */
const GAP = 12;
const PADDING = 6;
/** Para el primer paso, que se coloca antes de poder medirla */
const USUAL_CARD_HEIGHT = 260;

/** Lo que se señala, si se ve: un elemento oculto o que aún no existe no cuenta */
function findTarget(name?: string): HTMLElement | null {
  const element = name ? document.querySelector<HTMLElement>(`[data-tour="${name}"]`) : null;
  return element && element.getClientRects().length > 0 ? element : null;
}

/** Donde cabe la tarjeta: debajo, encima o, si lo señalado es muy alto, pegada abajo */
function cardTop(box: Box | null, cardHeight: number): number {
  const screen = window.innerHeight;
  if (!box) return Math.max(GAP, (screen - cardHeight) / 2);
  const below = box.top + box.height + GAP;
  if (below + cardHeight + GAP <= screen) return below;
  const above = box.top - GAP - cardHeight;
  if (above >= GAP) return above;
  return Math.max(GAP, screen - cardHeight - GAP);
}

/** Un tutorial paso a paso. Es un `<dialog>`: queda por encima de las demás ventanas y encierra el foco */
export function TutorialOverlay({ id }: { id: TutorialId }) {
  const { finishTutorial, openGuide, off, myTurn } = useHelp();
  const { name, chapter, steps } = tutorial(id);
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<{ box: Box | null; top: number; left: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const step = steps[index];
  const isLast = index === steps.length - 1;
  const finish = (stop?: boolean) => finishTutorial(id, stop);

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  useEffect(() => {
    useHelp.setState({ pointed: step.target ?? null });
    return () => useHelp.setState({ pointed: null });
  }, [step]);
  const placed = layout !== null; // hasta entonces la tarjeta está oculta y no puede recibir el foco
  useEffect(() => next.current?.focus({ preventScroll: true }), [index, placed]);

  useLayoutEffect(() => {
    const bringIntoView = (element: HTMLElement) => {
      // Centrado, si queda sitio para la tarjeta por encima o por debajo; si no, arriba del todo, con la tarjeta debajo
      const beside = (card.current?.offsetHeight || USUAL_CARD_HEIGHT) + 2 * GAP + PADDING;
      const tall = element.getBoundingClientRect().height + 2 * beside > window.innerHeight;
      element.style.scrollMarginTop = `${GAP + PADDING}px`;
      element.scrollIntoView({ block: tall ? 'start' : 'center' });
      element.style.scrollMarginTop = '';
    };
    let shown = false;

    // La página sigue viva detrás (llegan datos, gira el móvil): se mide en cada fotograma y solo se pinta si cambia
    let frame = 0;
    let previous = '';
    const measure = () => {
      const element = findTarget(step.target);
      if (element && !shown) {
        shown = true; // puede llegar tarde, si la pantalla aún estaba cargando
        bringIntoView(element);
      }
      const rect = element?.getBoundingClientRect();
      const box = rect ? { top: rect.top - PADDING, left: rect.left - PADDING, width: rect.width + 2 * PADDING, height: rect.height + 2 * PADDING } : null;
      const width = card.current?.offsetWidth ?? 0;
      const wanted = box ? box.left + box.width / 2 - width / 2 : (window.innerWidth - width) / 2;
      const now = {
        box,
        top: cardTop(box, card.current?.offsetHeight ?? 0),
        left: Math.max(GAP, Math.min(wanted, window.innerWidth - width - GAP)),
      };
      if (JSON.stringify(now) !== previous) {
        previous = JSON.stringify(now);
        setLayout(now);
      }
      frame = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(frame);
  }, [step]);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowRight' && !isLast) setIndex(index + 1);
    if (e.key === 'ArrowLeft' && index > 0) setIndex(index - 1);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="tutorial-title"
      aria-describedby="tutorial-text"
      onCancel={(e) => { e.preventDefault(); finish(); }}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 m-0 p-0 w-full h-full max-w-none max-h-none overflow-hidden bg-transparent text-parchment-100 backdrop:bg-transparent"
    >
      {layout?.box
        ? <div aria-hidden className="absolute rounded-sm border-2 border-gold-500 shadow-[0_0_0_200vmax_rgba(0,0,0,0.75)] pointer-events-none" style={layout.box} />
        : <div aria-hidden className="absolute inset-0 bg-black/75" />}
      <div
        ref={card}
        className="absolute panel !bg-stone-900 border-gold-600 w-[min(24rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-4 space-y-3"
        style={{ top: layout?.top ?? 0, left: layout?.left ?? 0, visibility: layout ? 'visible' : 'hidden' }}
      >
        {myTurn && <p role="alert" className="text-sm bg-ember-500 rounded-sm px-3 py-1">¡Es tu turno!</p>}
        <div aria-live="polite" className="space-y-2">
          <p className="text-xs text-parchment-700">{name} · {index + 1} de {steps.length}</p>
          <h2 id="tutorial-title" className="text-lg text-gold-500">{step.title}</h2>
          <p id="tutorial-text" className="text-sm text-parchment-300 leading-relaxed">{step.text}</p>
        </div>
        <div className="flex items-center gap-2">
          {!isLast && <button type="button" onClick={() => finish()} className="text-sm text-parchment-500 hover:text-parchment-300 underline mr-auto">Saltar</button>}
          {isLast && <button type="button" onClick={() => { finish(); openGuide(chapter); }} className="text-sm text-parchment-500 hover:text-gold-500 underline mr-auto">Más en la guía</button>}
          {index > 0 && <button type="button" onClick={() => setIndex(index - 1)} className="btn-secondary px-3 py-1.5 text-sm">Atrás</button>}
          <button ref={next} type="button" onClick={() => (isLast ? finish() : setIndex(index + 1))} className="btn-primary px-3 py-1.5 text-sm">{isLast ? 'Entendido' : 'Siguiente'}</button>
        </div>
        {!off && <button type="button" onClick={() => finish(true)} className="block text-xs text-parchment-700 hover:text-parchment-500">No mostrar más tutoriales</button>}
      </div>
    </dialog>
  );
}
