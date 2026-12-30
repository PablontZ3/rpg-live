import { PointerEvent } from 'react';

/** Para pintar una casilla al tocarla o, con el ratón, al pasar por ella con el botón pulsado. En el móvil arrastrar mueve la pantalla */
export function paintWith(paint: () => void) {
  const drag = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.buttons === 1) paint();
  };
  return { onClick: paint, onPointerDown: drag, onPointerEnter: drag };
}
