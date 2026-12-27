import { useLayoutEffect, useRef } from 'react';

/** Lista que crece por abajo: enseña siempre lo último, salvo que se haya subido a leer lo anterior. `version` cambia con cada entrada */
export function useScrollToLatest<T extends HTMLElement>(version: string) {
  const box = useRef<T>(null);
  const following = useRef(true);

  useLayoutEffect(() => {
    if (box.current && following.current) box.current.scrollTop = box.current.scrollHeight;
  }, [version]);

  const onScroll = () => {
    const { scrollTop, scrollHeight, clientHeight } = box.current!;
    following.current = scrollHeight - scrollTop - clientHeight < 40;
  };
  return { ref: box, onScroll };
}
