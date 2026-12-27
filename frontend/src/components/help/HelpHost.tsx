'use client';

import { useEffect, useRef } from 'react';
import { useHelp } from '@/hooks/useHelp';
import { GuideBook } from './GuideBook';
import { TutorialOverlay } from './TutorialOverlay';

/** Donde se dibujan los tutoriales y la guía, por encima de cualquier ventana. Va una sola vez, en `layout.tsx` */
export function HelpHost() {
  const { tutorial, guide } = useHelp();
  return (
    <>
      {tutorial && <TutorialOverlay key={tutorial} id={tutorial} />}
      {guide && <GuideDialog chapter={guide} />}
    </>
  );
}

/** Se abre encima de la partida, sin salir de ella: en otra pestaña el móvil cortaría la conexión */
function GuideDialog({ chapter }: { chapter: string }) {
  const { closeGuide, myTurn } = useHelp();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="Guía"
      onClose={closeGuide}
      onMouseDown={(e) => e.target === e.currentTarget && closeGuide()}
      className="panel !bg-stone-900 w-[calc(100%-2rem)] max-w-4xl h-[90dvh] max-h-none p-0 text-parchment-100 backdrop:bg-black/70"
    >
      <div className="flex flex-col h-full">
        <div className="flex items-center justify-between gap-3 p-4 border-b border-stone-700">
          <h2 className="text-2xl text-gold-500">Guía</h2>
          <button type="button" onClick={closeGuide} className="btn-secondary px-3 py-1 text-sm">Cerrar</button>
        </div>
        {myTurn && (
          <div role="alert" className="flex items-center justify-between gap-3 px-4 py-2 bg-ember-500 text-sm">
            <span>¡Es tu turno!</span>
            <button type="button" onClick={closeGuide} className="underline">Volver al combate</button>
          </div>
        )}
        <GuideBook initialChapter={chapter} className="flex-1 min-h-0 p-4" />
      </div>
    </dialog>
  );
}
