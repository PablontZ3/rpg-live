import { Ruler } from '@/lib/types';

/** Quién gobierna el territorio en esta partida */
export function RulerLine({ ruler: { territory, name, isNew } }: { ruler: Ruler }) {
  return (
    <p className="text-sm text-parchment-300">
      {name ? <>En {territory} gobierna <strong className="text-gold-500 font-normal">{name}</strong>{isNew && ', desde hace poco'}.</> : `Nadie gobierna ahora en ${territory}, o no se sabe quién.`}
    </p>
  );
}
